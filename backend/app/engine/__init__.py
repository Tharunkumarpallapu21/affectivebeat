"""Core recommendation & context-filtering engine package."""

from .constants import (
    DEFAULT_BETA,
    DEFAULT_ETA,
    DEFAULT_H,
    DEFAULT_LAMBDA,
    DEFAULT_TAU,
    DEFAULT_TOP_K,
    EXCLUDED_EXPRESSIONS,
    EXPR_TO_IDX,
    EXPRESSIONS,
    GENRE_TO_IDX,
    GENRES,
    POLICY_IDS,
    POLICY_LABELS,
    K,
)
from .context import ContextFilter, ContextStepResult, normalize_probs, uniform_context
from .metrics import (
    compute_churn_rate,
    compute_oracle_utilities,
    compute_transition_recovery_delay,
    dcg_at_k,
    ndcg_at_k,
    paired_session_bootstrap,
)
from .recommender import explain_ranking, rank_top_k, score_catalog, update_genre_preference

__all__ = [
    "EXPRESSIONS",
    "EXCLUDED_EXPRESSIONS",
    "EXPR_TO_IDX",
    "GENRES",
    "GENRE_TO_IDX",
    "K",
    "DEFAULT_BETA",
    "DEFAULT_TAU",
    "DEFAULT_H",
    "DEFAULT_LAMBDA",
    "DEFAULT_TOP_K",
    "DEFAULT_ETA",
    "POLICY_IDS",
    "POLICY_LABELS",
    "ContextFilter",
    "ContextStepResult",
    "uniform_context",
    "normalize_probs",
    "score_catalog",
    "rank_top_k",
    "update_genre_preference",
    "explain_ranking",
    "compute_oracle_utilities",
    "dcg_at_k",
    "ndcg_at_k",
    "compute_churn_rate",
    "compute_transition_recovery_delay",
    "paired_session_bootstrap",
]
