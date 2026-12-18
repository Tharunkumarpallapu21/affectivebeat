"""Oracle utility, ranking quality, stability, recovery delay, and bootstrap metrics.

Traceability to IEEE Manuscript:
- Eq. (4): U_j = 0.65 * I(c_j = z_t) + 0.35 * w[g_j]
- Eq. (5): DCG@5 = sum_{r=1}^5 U_{pi(r)} / log2(r + 1)
- Eq. (6): nDCG@5 = DCG@5 / IDCG@5
- Section VI-A: top-1 match, top-1 regret, top-1 churn (first step excluded),
  gated fallback rate, transition recovery delay (3rd consecutive matching top-tag step,
  penalty = segment length if unrecovered), paired session-level bootstrap (2,000 draws).
"""

from __future__ import annotations

import numpy as np

from .constants import (
    BOOTSTRAP_DRAWS,
    DEFAULT_TOP_K,
    ORACLE_CONTEXT_WEIGHT,
    ORACLE_PREF_WEIGHT,
    RECOVERY_CONSECUTIVE_REQUIRED,
)


def compute_oracle_utilities(
    track_expr_tags: np.ndarray,
    track_genres: np.ndarray,
    target_expr: int,
    latent_prefs: np.ndarray,
    context_weight: float = ORACLE_CONTEXT_WEIGHT,
    pref_weight: float = ORACLE_PREF_WEIGHT,
) -> np.ndarray:
    """Eq. (4): U_j = 0.65 * I(c_j = z_t) + 0.35 * w[g_j]."""
    matches = (track_expr_tags == target_expr).astype(np.float64)
    return context_weight * matches + pref_weight * latent_prefs[track_genres]


def dcg_at_k(relevances: np.ndarray, k: int = DEFAULT_TOP_K) -> float:
    """Eq. (5): DCG@k = sum_{r=1}^k U_{pi(r)} / log2(r + 1)."""
    rel = np.asarray(relevances, dtype=np.float64)[:k]
    if rel.size == 0:
        return 0.0
    discounts = np.log2(np.arange(2, rel.size + 2, dtype=np.float64))
    return float(np.sum(rel / discounts))


def ndcg_at_k(
    top_indices: np.ndarray,
    oracle_utilities: np.ndarray,
    k: int = DEFAULT_TOP_K,
) -> float:
    """Eq. (6): nDCG@k = DCG@k / IDCG@k."""
    dcg = dcg_at_k(oracle_utilities[top_indices], k=k)
    ideal = np.sort(oracle_utilities)[::-1][:k]
    idcg = dcg_at_k(ideal, k=k)
    if idcg <= 0.0:
        return 0.0
    return float(dcg / idcg)


def compute_churn_rate(top1_ids: np.ndarray) -> float:
    """Fraction of adjacent decision steps where the top-1 track changes (first step excluded)."""
    ids = np.asarray(top1_ids)
    if ids.size < 2:
        return 0.0
    return float(np.mean(ids[1:] != ids[:-1]))


def compute_transition_recovery_delay(
    top1_tags: np.ndarray,
    segment_targets: np.ndarray,
    segment_length: int,
    consecutive_required: int = RECOVERY_CONSECUTIVE_REQUIRED,
) -> tuple[list[int], int]:
    """Measure delay after each target transition (steps k*segment_length for k >= 1).

    Per manuscript Section VI-A: delay is the index of the third consecutive matching
    top-tag observation, counted from zero at the transition. Unrecovered segments
    receive a penalty equal to segment_length.
    """
    n_steps = len(top1_tags)
    delays: list[int] = []
    unrecovered = 0
    for start in range(segment_length, n_steps, segment_length):
        end = min(start + segment_length, n_steps)
        target = int(segment_targets[start])
        # Only evaluate real target changes (boundaries where target changed)
        if target == int(segment_targets[start - 1]):
            continue
        streak = 0
        found_idx: int | None = None
        for offset, step_idx in enumerate(range(start, end)):
            if int(top1_tags[step_idx]) == target:
                streak += 1
                if streak >= consecutive_required:
                    found_idx = offset
                    break
            else:
                streak = 0
        if found_idx is None:
            delays.append(segment_length)
            unrecovered += 1
        else:
            delays.append(found_idx)
    return delays, unrecovered


def paired_session_bootstrap(
    session_means_a: np.ndarray,
    session_means_b: np.ndarray,
    *,
    seed: int,
    n_draws: int = BOOTSTRAP_DRAWS,
) -> dict[str, float]:
    """Paired bootstrap CI for mean(A - B) across sessions (Section V-C).

    Resamples session indices with replacement, preserving within-session dependence.
    Returns mean difference and 2.5th / 97.5th percentile descriptive 95% interval.
    """
    a = np.asarray(session_means_a, dtype=np.float64)
    b = np.asarray(session_means_b, dtype=np.float64)
    if a.shape != b.shape or a.ndim != 1:
        raise ValueError("Paired bootstrap inputs must be 1-D arrays of equal length")
    diffs = a - b
    n_sessions = diffs.shape[0]
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, n_sessions, size=(n_draws, n_sessions))
    boot_means = diffs[idx].mean(axis=1)
    ci_low, ci_high = np.percentile(boot_means, [2.5, 97.5])
    return {
        "mean_diff": float(np.mean(diffs)),
        "ci_low": float(ci_low),
        "ci_high": float(ci_high),
        "n_sessions": int(n_sessions),
        "n_draws": int(n_draws),
        "seed": int(seed),
    }
