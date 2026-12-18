"""Idempotent database seeder creating 6 genres, 18 artists, 300 songs, compatibility rows,
benchmark experiment records (from experiments/outputs JSON), and a default demo account."""

from __future__ import annotations

import json
import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import EXPERIMENTS_OUT_DIR
from .engine.constants import EXPRESSIONS, GENRES, K
from .models import (
    Artist,
    ExperimentalResult,
    ExperimentalSession,
    ExpressionCompatibility,
    Genre,
    Playlist,
    Song,
    User,
    UserPreference,
)
from .security import hash_password

GENRE_COLORS = {
    "Pop": "#ec4899",
    "Lo-Fi": "#8b5cf6",
    "Rock": "#ef4444",
    "Ambient": "#06b6d4",
    "Electronic": "#f59e0b",
    "Indie": "#10b981",
}

GENRE_DESCS = {
    "Pop": "Bright melodic hooks and rhythmic energy",
    "Lo-Fi": "Warm textured beats ideal for calm focus",
    "Rock": "Driving guitars and dynamic percussion",
    "Ambient": "Spacious drones and serene atmospheric layers",
    "Electronic": "Synthesized grooves, pulses, and bright leads",
    "Indie": "Organic chords and expressive acoustic tones",
}

ARTIST_NAMES = [
    "SynthAura", "VelvetPulse", "SolarEcho", "DriftwoodLab", "NeonHarbor", "CalmCircuit",
    "CrimsonChord", "AmberWaves", "EchoMeadow", "PrismTone", "LunarTempo", "MapleWire",
    "CobaltSky", "HollowPine", "MirageKeys", "CloudForge", "SilverTape", "QuietFrame",
]

TITLE_PREFIXES = {
    "happy": ["Sunlit", "Golden", "Bright", "Morning", "Dancing", "Spark", "Clear", "Joyful", "Radiant", "Vivid"],
    "sad": ["Rainy", "Fading", "Quiet", "Distant", "Blue", "Hollow", "Mist", "Slow", "Autumn", "Pale"],
    "angry": ["Thunder", "Iron", "Fracture", "Crimson", "Storm", "Pulse", "Blaze", "Static", "Sharp", "Edge"],
    "neutral": ["Steady", "Balance", "Horizon", "Drift", "Even", "Plain", "Focus", "Smooth", "Open", "Still"],
    "surprised": ["Sudden", "Flash", "Comet", "Prism", "Wonder", "Twist", "Echo", "Leap", "Sparkle", "Shift"],
}

TITLE_NOUNS = [
    "Horizon", "Cadence", "Signal", "Memory", "Window", "Current",
    "Lantern", "Breeze", "Vector", "Sketch", "Pathway", "Chime",
]

EXPR_TEMPO = {"happy": 122, "sad": 74, "angry": 138, "neutral": 96, "surprised": 128}
EXPR_KEYS = {"happy": "C major", "sad": "A minor", "angry": "D minor", "neutral": "F major", "surprised": "E major"}


def ensure_user_defaults(db: Session, user: User) -> None:
    """Create cold-start neutral genre preferences (0.50) and Favourites playlist for a new user."""
    genres = db.scalars(select(Genre).order_by(Genre.id)).all()
    existing_pref_gids = {
        p.genre_id for p in db.scalars(select(UserPreference).where(UserPreference.user_id == user.id)).all()
    }
    for g in genres:
        if g.id not in existing_pref_gids:
            db.add(UserPreference(
                user_id=user.id,
                genre_id=g.id,
                initial_value=0.50,
                learned_value=0.50,
                update_count=0,
            ))
    fav = db.scalar(
        select(Playlist).where(Playlist.user_id == user.id, Playlist.kind == "favourites")
    )
    if fav is None:
        db.add(Playlist(
            user_id=user.id,
            name="Favourites",
            description="Your liked and favourited tracks",
            kind="favourites",
            tag="favourites",
        ))
    db.commit()


def seed_database(db: Session) -> None:
    """Seed genres, artists, 300 deterministic catalog songs, demo user, and saved benchmark runs."""
    # 1. Genres
    if db.scalar(select(Genre).limit(1)) is None:
        for g_name in GENRES:
            db.add(Genre(
                name=g_name,
                description=GENRE_DESCS[g_name],
                color_hex=GENRE_COLORS[g_name],
            ))
        db.commit()

    genres = db.scalars(select(Genre).order_by(Genre.id)).all()
    genre_ids = [g.id for g in genres]

    # 2. Artists
    if db.scalar(select(Artist).limit(1)) is None:
        for a_name in ARTIST_NAMES:
            db.add(Artist(
                name=a_name,
                country="Open Catalog",
                license_note="Local Web Audio Synthesizer (CC0 Generated)",
            ))
        db.commit()

    artists = db.scalars(select(Artist).order_by(Artist.id)).all()

    # 3. Exactly 300 tracks (60 per expression tag, matching IEEE manuscript Section V-A)
    if db.scalar(select(Song).limit(1)) is None:
        rng = np.random.default_rng(20261218)
        compat_rows: list[ExpressionCompatibility] = []
        catalog_idx = 0
        for expr_i, expr in enumerate(EXPRESSIONS):
            prefixes = TITLE_PREFIXES[expr]
            for j in range(60):
                genre_id = genre_ids[int(rng.integers(0, len(genre_ids)))]
                artist = artists[(catalog_idx * 7 + j) % len(artists)]
                prefix = prefixes[j % len(prefixes)]
                noun = TITLE_NOUNS[(j // len(prefixes)) % len(TITLE_NOUNS)]
                num_suffix = (j // (len(prefixes) * len(TITLE_NOUNS))) + 1
                title = f"{prefix} {noun}" if num_suffix == 1 and j < len(prefixes) * len(TITLE_NOUNS) else f"{prefix} {noun} #{j+1:02d}"
                # Keep titles distinct cleanly
                if j >= len(prefixes):
                    title = f"{prefix} {noun} {j+1:02d}"
                song = Song(
                    catalog_index=catalog_idx,
                    title=title,
                    artist_id=artist.id,
                    genre_id=genre_id,
                    primary_expression=expr,
                    duration_sec=int(95 + (catalog_idx * 13) % 85),
                    tempo_bpm=int(EXPR_TEMPO[expr] + ((j * 3) % 15) - 7),
                    key_signature=EXPR_KEYS[expr],
                    audio_source="webaudio_synth",
                    audio_url=None,
                    license_label="Local Web Audio Synthesis (CC0)",
                )
                db.add(song)
                db.flush()

                # Exact one-hot single-category compatibility matching Section III-A & V-A
                for k_idx, k_expr in enumerate(EXPRESSIONS):
                    compat_rows.append(ExpressionCompatibility(
                        song_id=song.id,
                        expression=k_expr,
                        score=1.0 if k_idx == expr_i else 0.0,
                    ))
                catalog_idx += 1
        db.add_all(compat_rows)
        db.commit()

    # 4. Demo account (non-guest) for quick exploration
    demo = db.scalar(select(User).where(User.email == "researcher@ieee-demo.local"))
    if demo is None:
        demo = User(
            email="researcher@ieee-demo.local",
            username="IEEE Researcher Demo",
            password_hash=hash_password("research2026"),
            is_guest=False,
            camera_consent=False,
        )
        db.add(demo)
        db.commit()
        db.refresh(demo)
    ensure_user_defaults(db, demo)

    # 5. Import generated synthetic benchmark outputs into experimental_sessions / results
    if db.scalar(select(ExperimentalSession).limit(1)) is None:
        all_path = EXPERIMENTS_OUT_DIR / "all_benchmarks.json"
        if all_path.exists():
            payload = json.loads(all_path.read_text(encoding="utf-8"))
            main_study = payload.get("main_study", {})
            if main_study:
                es = ExperimentalSession(
                    study_name="main_study",
                    evidence_type="SYNTHETIC_SIMULATION",
                    seed=int(main_study["seed"]),
                    n_sessions=int(main_study["n_sessions"]),
                    n_steps=int(main_study["n_steps"]),
                    params_json=main_study.get("params", {}),
                    notes="Controlled synthetic benchmark reproducing manuscript Tables III, IV, V (seed 20261218).",
                )
                db.add(es)
                db.flush()
                for cond, policies in main_study.get("conditions", {}).items():
                    rec_cond = main_study.get("recovery_delay", {}).get(cond, {})
                    for pol, m in policies.items():
                        rec_delay = rec_cond.get(pol, {}).get("mean_delay_steps")
                        db.add(ExperimentalResult(
                            session_id=es.id,
                            condition=cond,
                            policy=pol,
                            ndcg=float(m["ndcg"]),
                            match_pct=float(m["match_pct"]),
                            regret=float(m["regret"]),
                            churn_pct=float(m["churn_pct"]),
                            fallback_pct=float(m["fallback_pct"]),
                            recovery_delay_steps=float(rec_delay) if rec_delay is not None else None,
                            latency_mean_ms=float(m.get("latency_mean_ms", 0.0)),
                            extra_json={"paired": main_study.get("paired_gated_vs_frame", {}).get(cond)} if pol == "gated" else None,
                        ))

            thresh = payload.get("threshold_sensitivity", {})
            if thresh:
                es_t = ExperimentalSession(
                    study_name="threshold_sensitivity",
                    evidence_type="SYNTHETIC_SIMULATION",
                    seed=int(thresh["seed"]),
                    n_sessions=int(thresh["n_sessions"]),
                    n_steps=int(thresh["n_steps"]),
                    params_json={"beta": thresh["beta"], "H": thresh["H"], "lambda": thresh["lambda"]},
                    notes="Threshold sensitivity sweep tau in {0.35, 0.50, 0.65} on noisy sessions (seed 20261219).",
                )
                db.add(es_t)
                db.flush()
                for r in thresh.get("results", []):
                    db.add(ExperimentalResult(
                        session_id=es_t.id,
                        condition=f"tau_{r['tau']:.2f}",
                        policy="gated",
                        ndcg=float(r["ndcg"]),
                        match_pct=float(r["match_pct"]),
                        regret=float(r["regret"]),
                        churn_pct=float(r["churn_pct"]),
                        fallback_pct=float(r["fallback_pct"]),
                        extra_json={"tau": r["tau"]},
                    ))

            stress = payload.get("stress_test", {})
            if stress:
                es_s = ExperimentalSession(
                    study_name="stress_test",
                    evidence_type="SYNTHETIC_SIMULATION",
                    seed=int(stress["seed"]),
                    n_sessions=int(stress["n_sessions"]),
                    n_steps=int(stress["n_steps"]),
                    params_json={"bootstrap_seed": stress.get("bootstrap_seed"), "draws": stress.get("bootstrap_draws")},
                    notes="Stress test: noisy_ref, rapid (5-step), burst Markov loss, combined (seed 20261220).",
                )
                db.add(es_s)
                db.flush()
                for sc_name, sc in stress.get("scenarios", {}).items():
                    for pol, m in sc.get("policies", {}).items():
                        db.add(ExperimentalResult(
                            session_id=es_s.id,
                            condition=sc_name,
                            policy=pol,
                            ndcg=float(m["ndcg"]),
                            match_pct=float(m["match_pct"]),
                            regret=0.0,
                            churn_pct=float(m["churn_pct"]),
                            fallback_pct=float(m["fallback_pct"]),
                            extra_json={
                                "label": sc.get("label"),
                                "gated_minus_frame": sc.get("gated_minus_frame"),
                                "gated_minus_smooth": sc.get("gated_minus_smooth"),
                            },
                        ))
            db.commit()
