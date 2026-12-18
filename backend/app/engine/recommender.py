"""Personalized ranking engine implementing Eq. (2) and voluntary feedback Eq. (3).

Traceability to IEEE Manuscript:
- Eq. (2): s_j = lambda * (q_t . m_j) + (1 - lambda) * v[g_j]
  with deterministic tie-breaking by catalog index.
- Eq. (3): v'[g] = (1 - eta) * v[g] + eta * r  for voluntary r in [0, 1].
  Never infer dislike from skips.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .constants import DEFAULT_ETA, DEFAULT_LAMBDA, DEFAULT_TOP_K, EXPRESSIONS, GENRES


def score_catalog(
    context: np.ndarray,
    compatibility_matrix: np.ndarray,
    track_genres: np.ndarray,
    genre_prefs: np.ndarray,
    lam: float = DEFAULT_LAMBDA,
) -> np.ndarray:
    """Compute s_j = lam * (q_t . m_j) + (1 - lam) * v[g_j] for all tracks."""
    q = np.asarray(context, dtype=np.float64)
    m = np.asarray(compatibility_matrix, dtype=np.float64)
    g = np.asarray(track_genres, dtype=np.int64)
    v = np.asarray(genre_prefs, dtype=np.float64)

    if not (0.0 <= lam <= 1.0):
        raise ValueError(f"lambda must be in [0, 1], got {lam}")

    context_scores = m @ q
    pref_scores = v[g]
    return lam * context_scores + (1.0 - lam) * pref_scores


def rank_top_k(
    context: np.ndarray,
    compatibility_matrix: np.ndarray,
    track_genres: np.ndarray,
    genre_prefs: np.ndarray,
    k: int = DEFAULT_TOP_K,
    lam: float = DEFAULT_LAMBDA,
    eligible_mask: np.ndarray | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """Return (top_k_indices, all_scores) with deterministic ascending catalog-index tie-breaking."""
    scores = score_catalog(context, compatibility_matrix, track_genres, genre_prefs, lam=lam)
    n_tracks = scores.shape[0]
    if eligible_mask is not None:
        mask = np.asarray(eligible_mask, dtype=bool)
        if mask.shape[0] != n_tracks:
            raise ValueError("eligible_mask length must match catalog size")
        indices = np.flatnonzero(mask)
    else:
        indices = np.arange(n_tracks, dtype=np.int64)

    if indices.size == 0:
        return np.array([], dtype=np.int64), scores

    # Stable mergesort on (-score) guarantees ascending catalog index for exact ties
    order = np.argsort(-scores[indices], kind="mergesort")
    top_indices = indices[order[: min(k, indices.size)]]
    return top_indices, scores


def update_genre_preference(
    current_pref: float,
    rating: float,
    eta: float = DEFAULT_ETA,
) -> float:
    """Apply voluntary feedback update Eq. (3): v'[g] = (1 - eta) * v[g] + eta * r.

    Note: Caller must invoke this ONLY on explicit voluntary ratings (like/dislike/slider),
    never on implicit skips.
    """
    if not (0.0 <= rating <= 1.0):
        raise ValueError(f"Voluntary rating r must be in [0, 1], got {rating}")
    if not (0.0 <= eta <= 1.0):
        raise ValueError(f"Learning rate eta must be in [0, 1], got {eta}")
    if not (0.0 <= current_pref <= 1.0):
        current_pref = float(np.clip(current_pref, 0.0, 1.0))
    updated = (1.0 - eta) * float(current_pref) + eta * float(rating)
    return float(np.clip(updated, 0.0, 1.0))


@dataclass
class RankedExplanation:
    catalog_index: int
    score: float
    context_component: float
    preference_component: float
    dominant_expression: str
    genre: str
    reason: str


def explain_ranking(
    track_idx: int,
    context: np.ndarray,
    compatibility_row: np.ndarray,
    genre_idx: int,
    genre_pref: float,
    lam: float = DEFAULT_LAMBDA,
    is_fallback: bool = False,
    is_override: bool = False,
) -> RankedExplanation:
    """Generate transparent, human-readable explanation for a recommended track."""
    ctx_dot = float(np.dot(context, compatibility_row))
    total = lam * ctx_dot + (1.0 - lam) * float(genre_pref)
    dom_idx = int(np.argmax(compatibility_row))
    dom_expr = EXPRESSIONS[dom_idx] if dom_idx < len(EXPRESSIONS) else "neutral"
    genre_name = GENRES[genre_idx] if genre_idx < len(GENRES) else f"Genre {genre_idx}"

    if is_fallback:
        reason = (
            f"Uniform fallback active: ranked by your {genre_name} preference ({genre_pref:.2f}) "
            f"with neutral context contribution ({ctx_dot:.2f})."
        )
    elif is_override:
        reason = (
            f"Matches manual {dom_expr} override ({ctx_dot:.2f} × {lam:.2f}) "
            f"plus your {genre_name} preference ({genre_pref:.2f} × {1 - lam:.2f})."
        )
    else:
        reason = (
            f"Expression alignment {ctx_dot:.2f} (primary tag: {dom_expr}) weighted at λ={lam:.2f}, "
            f"combined with {genre_name} preference {genre_pref:.2f} weighted at {1 - lam:.2f}."
        )

    return RankedExplanation(
        catalog_index=int(track_idx),
        score=total,
        context_component=lam * ctx_dot,
        preference_component=(1.0 - lam) * float(genre_pref),
        dominant_expression=dom_expr,
        genre=genre_name,
        reason=reason,
    )
