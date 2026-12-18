"""Recommendation engine, thread-safe TTL filter state, cached catalog scoring, and voluntary feedback."""

from __future__ import annotations

import threading
import time
from collections import OrderedDict
from dataclasses import dataclass

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..engine.constants import EXPR_TO_IDX, EXPRESSIONS, K
from ..engine.context import ContextFilter
from ..engine.metrics import compute_oracle_utilities, ndcg_at_k
from ..engine.recommender import explain_ranking, rank_top_k, update_genre_preference
from ..models import Genre, RecommendationLog, Song, User, UserFeedback, UserPreference
from ..schemas import (
    FeedbackRequest,
    FeedbackResponse,
    RankedSongItem,
    RecommendStepRequest,
    RecommendStepResponse,
)
from ..security import get_current_user
from ..seed import ensure_user_defaults
from .catalog import serialize_song

router = APIRouter(prefix="/api/recommend", tags=["recommend"])

# Bounded, TTL-evicted per-(user_id, session_key) filter state with strict per-session locking
_MAX_FILTER_SESSIONS = 1000
_FILTER_TTL_SECONDS = 3600.0


@dataclass
class _FilterEntry:
    filt: ContextFilter
    step_idx: int
    last_used: float
    lock: threading.Lock


_STATE_REGISTRY_LOCK = threading.Lock()
_FILTER_STATES: OrderedDict[tuple[int, str], _FilterEntry] = OrderedDict()

# In-memory catalog cache (invalidated automatically when tracks are uploaded or deleted)
_CATALOG_LOCK = threading.Lock()
_CATALOG_CACHE: dict | None = None


def invalidate_catalog_cache() -> None:
    global _CATALOG_CACHE
    with _CATALOG_LOCK:
        _CATALOG_CACHE = None


def clear_user_filter_states(user_id: int) -> int:
    """Remove all in-memory filter state entries belonging to a deleted user."""
    removed = 0
    with _STATE_REGISTRY_LOCK:
        to_delete = [k for k in _FILTER_STATES if k[0] == user_id]
        for k in to_delete:
            _FILTER_STATES.pop(k, None)
            removed += 1
    return removed


def _prune_stale_filters_unlocked(now: float) -> None:
    expired = [k for k, entry in _FILTER_STATES.items() if now - entry.last_used > _FILTER_TTL_SECONDS]
    for k in expired:
        _FILTER_STATES.pop(k, None)
    while len(_FILTER_STATES) > _MAX_FILTER_SESSIONS:
        _FILTER_STATES.popitem(last=False)


def _get_filter_entry(user_id: int, session_key: str, policy: str, beta: float, tau: float, horizon: int) -> _FilterEntry:
    key = (user_id, session_key)
    now = time.monotonic()
    with _STATE_REGISTRY_LOCK:
        _prune_stale_filters_unlocked(now)
        entry = _FILTER_STATES.get(key)
        if entry is None:
            entry = _FilterEntry(
                filt=ContextFilter(policy=policy, beta=beta, tau=tau, horizon=horizon),  # type: ignore[arg-type]
                step_idx=0,
                last_used=now,
                lock=threading.Lock(),
            )
            _FILTER_STATES[key] = entry
        else:
            _FILTER_STATES.move_to_end(key)
            entry.last_used = now
        return entry


def _get_catalog_snapshot(db: Session) -> dict:
    global _CATALOG_CACHE
    with _CATALOG_LOCK:
        if _CATALOG_CACHE is not None:
            return _CATALOG_CACHE

    songs = db.scalars(
        select(Song)
        .options(joinedload(Song.artist), joinedload(Song.genre), joinedload(Song.compatibilities))
        .order_by(Song.catalog_index)
    ).unique().all()
    if not songs:
        raise HTTPException(status_code=500, detail="Catalog is empty.")

    genres = db.scalars(select(Genre).order_by(Genre.id)).all()
    g_id_to_idx = {g.id: i for i, g in enumerate(genres)}
    n = len(songs)
    compat_mat = np.zeros((n, K), dtype=np.float64)
    track_genres = np.zeros(n, dtype=np.int64)
    track_tags = np.zeros(n, dtype=np.int64)
    song_genre_ids = np.zeros(n, dtype=np.int64)
    serialized = []

    for i, s in enumerate(songs):
        track_genres[i] = g_id_to_idx.get(s.genre_id, 0)
        track_tags[i] = EXPR_TO_IDX.get(s.primary_expression, 3)
        song_genre_ids[i] = s.genre_id
        c_map = {c.expression: float(c.score) for c in s.compatibilities}
        for k_i, expr in enumerate(EXPRESSIONS):
            compat_mat[i, k_i] = c_map.get(expr, 0.0)
        serialized.append(serialize_song(s))

    snap = {
        "genres": [(g.id, g.name) for g in genres],
        "compat_mat": compat_mat,
        "track_genres": track_genres,
        "track_tags": track_tags,
        "song_genre_ids": song_genre_ids,
        "serialized": serialized,
    }
    with _CATALOG_LOCK:
        _CATALOG_CACHE = snap
    return snap


@router.post("/step", response_model=RecommendStepResponse)
def recommendation_step(
    payload: RecommendStepRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    t0 = time.perf_counter()

    # Load user learned genre preferences (only seed defaults if missing)
    pref_rows = db.scalars(select(UserPreference).where(UserPreference.user_id == user.id)).all()
    snap = _get_catalog_snapshot(db)
    if len(pref_rows) < len(snap["genres"]):
        ensure_user_defaults(db, user)
        pref_rows = db.scalars(select(UserPreference).where(UserPreference.user_id == user.id)).all()

    entry = _get_filter_entry(
        user.id, payload.session_key, payload.policy, payload.beta, payload.tau, payload.horizon
    )

    probs_arr: np.ndarray | None = None
    if payload.available and payload.probs is not None:
        probs_arr = np.array([max(0.0, float(payload.probs.get(e, 0.0))) for e in EXPRESSIONS], dtype=np.float64)
        if probs_arr.sum() <= 0:
            probs_arr = None

    # Hold per-session lock across hyperparameter mutation, override, and step() for strict thread safety
    with entry.lock:
        cf = entry.filt
        cf.policy = payload.policy  # type: ignore[assignment]
        cf.beta = payload.beta
        cf.tau = payload.tau
        cf.horizon = payload.horizon

        if payload.override_preference_only:
            cf.set_manual_override(None, preference_only=True)
        elif payload.override_expression is not None:
            cf.set_manual_override(payload.override_expression, preference_only=False)
        else:
            cf.set_manual_override(None, preference_only=False)

        step_res = cf.step(
            probs_arr,
            available=payload.available and probs_arr is not None,
            abstain_reason=payload.abstain_reason,
        )
        entry.step_idx += 1
        step_idx = entry.step_idx
        entry.last_used = time.monotonic()

    pref_by_gid = {p.genre_id: float(p.learned_value) for p in pref_rows}
    pref_vec = np.array([pref_by_gid.get(gid, 0.50) for gid, _ in snap["genres"]], dtype=np.float64)

    allowed_gids = set(payload.genre_filter_ids) if payload.genre_filter_ids else None
    eligible_mask = (
        np.array([int(gid) in allowed_gids for gid in snap["song_genre_ids"]], dtype=bool)
        if allowed_gids is not None
        else None
    )

    top_idx, _all_scores = rank_top_k(
        step_res.context,
        snap["compat_mat"],
        snap["track_genres"],
        pref_vec,
        k=payload.top_k,
        lam=payload.lam,
        eligible_mask=eligible_mask,
    )

    items: list[RankedSongItem] = []
    for rank_pos, idx in enumerate(top_idx, start=1):
        i = int(idx)
        song_dto = snap["serialized"][i]
        g_idx = int(snap["track_genres"][i])
        exp = explain_ranking(
            song_dto.catalog_index,
            step_res.context,
            snap["compat_mat"][i],
            g_idx,
            float(pref_vec[g_idx]),
            lam=payload.lam,
            is_fallback=step_res.is_fallback,
            is_override=step_res.is_override,
        )
        items.append(RankedSongItem(
            rank=rank_pos,
            song=song_dto,
            score=round(exp.score, 6),
            context_component=round(exp.context_component, 6),
            preference_component=round(exp.preference_component, 6),
            reason=exp.reason,
        ))

    oracle_ndcg: float | None = None
    oracle_match: bool | None = None
    if payload.simulated_target is not None and top_idx.size > 0:
        target_i = EXPR_TO_IDX[payload.simulated_target]
        utils = compute_oracle_utilities(snap["track_tags"], snap["track_genres"], target_i, pref_vec)
        oracle_ndcg = round(ndcg_at_k(top_idx, utils, k=min(5, len(top_idx))), 4)
        oracle_match = bool(int(snap["track_tags"][int(top_idx[0])]) == target_i)

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    raw_dict = (
        {e: round(float(step_res.raw_probs[i]), 5) for i, e in enumerate(EXPRESSIONS)}
        if step_res.raw_probs is not None
        else None
    )
    ctx_dict = {e: round(float(step_res.context[i]), 5) for i, e in enumerate(EXPRESSIONS)}

    log_row = RecommendationLog(
        user_id=user.id,
        session_key=payload.session_key,
        step_index=step_idx,
        policy=payload.policy,
        input_source=payload.input_source,
        accepted=step_res.accepted,
        is_fallback=step_res.is_fallback,
        is_override=step_res.is_override,
        state_age=step_res.age,
        max_confidence=round(step_res.max_confidence, 4) if step_res.max_confidence is not None else None,
        raw_probs_json=raw_dict,
        context_probs_json=ctx_dict,
        recommended_song_ids=[item.song.id for item in items],
        latency_ms=latency_ms,
        reason=step_res.reason,
    )
    db.add(log_row)
    db.commit()

    return RecommendStepResponse(
        session_key=payload.session_key,
        step_index=step_idx,
        policy=payload.policy,
        accepted=step_res.accepted,
        is_fallback=step_res.is_fallback,
        is_override=step_res.is_override,
        state_age=step_res.age,
        horizon=payload.horizon,
        max_confidence=step_res.max_confidence,
        status_label=step_res.status_label,
        reason=step_res.reason,
        raw_probs=raw_dict,
        context_probs=ctx_dict,
        recommendations=items,
        latency_ms=latency_ms,
        oracle_ndcg5=oracle_ndcg,
        oracle_top1_match=oracle_match,
    )


@router.post("/reset")
def reset_session(
    session_key: str = Query(default="default"),
    user: User = Depends(get_current_user),
):
    with _STATE_REGISTRY_LOCK:
        _FILTER_STATES.pop((user.id, session_key), None)
    return {"reset": True, "session_key": session_key}


@router.get("/logs")
def get_logs(
    session_key: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(RecommendationLog)
        .where(RecommendationLog.user_id == user.id)
        .order_by(RecommendationLog.created_at.desc(), RecommendationLog.id.desc())
        .limit(limit)
    )
    if session_key:
        stmt = stmt.where(RecommendationLog.session_key == session_key)
    rows = db.scalars(stmt).all()
    return [
        {
            "id": r.id,
            "session_key": r.session_key,
            "step_index": r.step_index,
            "policy": r.policy,
            "input_source": r.input_source,
            "accepted": r.accepted,
            "is_fallback": r.is_fallback,
            "is_override": r.is_override,
            "state_age": r.state_age,
            "max_confidence": r.max_confidence,
            "raw_probs": r.raw_probs_json,
            "context_probs": r.context_probs_json,
            "recommended_song_ids": r.recommended_song_ids,
            "latency_ms": r.latency_ms,
            "reason": r.reason,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/latest")
def get_latest_recommendation(
    session_key: str = Query(default="live"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Hydrate the user's most recent persisted recommendation log across page refreshes."""
    row = db.scalar(
        select(RecommendationLog)
        .where(RecommendationLog.user_id == user.id, RecommendationLog.session_key == session_key)
        .order_by(RecommendationLog.id.desc())
        .limit(1)
    )
    if row is None:
        return {"has_latest": False, "latest": None}

    song_ids = [int(sid) for sid in (row.recommended_song_ids or [])]
    songs = db.scalars(
        select(Song)
        .options(joinedload(Song.artist), joinedload(Song.genre), joinedload(Song.compatibilities))
        .where(Song.id.in_(song_ids))
    ).unique().all() if song_ids else []
    by_id = {s.id: s for s in songs}
    pref_rows = db.scalars(select(UserPreference).where(UserPreference.user_id == user.id)).all()
    pref_by_gid = {p.genre_id: float(p.learned_value) for p in pref_rows}

    ctx_probs = row.context_probs_json or {e: 1.0 / K for e in EXPRESSIONS}
    ctx_vec = np.array([float(ctx_probs.get(e, 0.0)) for e in EXPRESSIONS], dtype=np.float64)
    lam = float(user.pref_lambda)

    items = []
    for rank_pos, sid in enumerate(song_ids, start=1):
        s = by_id.get(sid)
        if s is None:
            continue
        compat = {c.expression: float(c.score) for c in s.compatibilities}
        compat_vec = np.array([compat.get(e, 0.0) for e in EXPRESSIONS], dtype=np.float64)
        ctx_dot = float(np.dot(ctx_vec, compat_vec))
        g_pref = pref_by_gid.get(s.genre_id, 0.5)
        score = lam * ctx_dot + (1.0 - lam) * g_pref
        items.append({
            "rank": rank_pos,
            "song": serialize_song(s).model_dump(),
            "score": round(score, 6),
            "context_component": round(lam * ctx_dot, 6),
            "preference_component": round((1.0 - lam) * g_pref, 6),
            "reason": f"Alignment {ctx_dot:.2f} (tag: {s.primary_expression}) weighted at λ={lam:.2f}, plus {s.genre.name} preference {g_pref:.2f}.",
        })

    return {
        "has_latest": True,
        "latest": {
            "session_key": row.session_key,
            "step_index": row.step_index,
            "policy": row.policy,
            "accepted": row.accepted,
            "is_fallback": row.is_fallback,
            "is_override": row.is_override,
            "state_age": row.state_age,
            "horizon": user.pref_horizon,
            "max_confidence": row.max_confidence,
            "status_label": (
                "Manual override"
                if row.is_override
                else ("Preference-only fallback" if row.is_fallback else "Accepted / active context")
            ),
            "reason": row.reason,
            "raw_probs": row.raw_probs_json,
            "context_probs": ctx_probs,
            "recommendations": items,
            "latency_ms": row.latency_ms,
            "oracle_ndcg5": None,
            "oracle_top1_match": None,
        },
    }


@router.delete("/logs")
def clear_logs(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.execute(delete(RecommendationLog).where(RecommendationLog.user_id == user.id))
    db.commit()
    return {"cleared": True}


@router.post("/feedback", response_model=FeedbackResponse)
def submit_feedback(
    payload: FeedbackRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Voluntary explicit rating ONLY — updates v[g] via Eq. (3). Skips never invoke this."""
    song = db.get(Song, payload.song_id)
    if song is None:
        raise HTTPException(status_code=404, detail="Song not found")
    pref = db.scalar(
        select(UserPreference).where(
            UserPreference.user_id == user.id,
            UserPreference.genre_id == song.genre_id,
        )
    )
    if pref is None:
        ensure_user_defaults(db, user)
        pref = db.scalar(
            select(UserPreference).where(
                UserPreference.user_id == user.id,
                UserPreference.genre_id == song.genre_id,
            )
        )
    genre = db.get(Genre, song.genre_id)
    assert pref is not None and genre is not None

    eta = payload.eta if payload.eta is not None else user.pref_eta
    prev_val = float(pref.learned_value)
    new_val = update_genre_preference(prev_val, payload.rating, eta=eta)
    pref.learned_value = new_val
    pref.update_count += 1

    fb = UserFeedback(
        user_id=user.id,
        song_id=song.id,
        genre_id=genre.id,
        rating=payload.rating,
        feedback_type=payload.feedback_type,
        prev_pref_value=prev_val,
        new_pref_value=new_val,
        eta=eta,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)

    return FeedbackResponse(
        id=fb.id,
        song_id=song.id,
        genre_id=genre.id,
        genre_name=genre.name,
        rating=payload.rating,
        feedback_type=payload.feedback_type,
        prev_pref_value=round(prev_val, 4),
        new_pref_value=round(new_val, 4),
        eta=eta,
    )
