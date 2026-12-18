"""Core constants and defaults aligned with the IEEE manuscript."""

from __future__ import annotations

# Target expression vocabulary (K = 5) — Section III-A
EXPRESSIONS: tuple[str, ...] = ("happy", "sad", "angry", "neutral", "surprised")
K: int = len(EXPRESSIONS)
EXPR_TO_IDX: dict[str, int] = {e: i for i, e in enumerate(EXPRESSIONS)}

# Excluded classes from pretrained models (e.g., AffectNet / FER+ / RAF-DB) — Section II-B
# When a classifier predicts any of these as dominant class, the pipeline MUST abstain.
EXCLUDED_EXPRESSIONS: frozenset[str] = frozenset({"fear", "disgust", "contempt"})

# Synthetic benchmark genres (6 genres) — Section V-A
GENRES: tuple[str, ...] = (
    "Pop",
    "Lo-Fi",
    "Rock",
    "Ambient",
    "Electronic",
    "Indie",
)
NUM_GENRES: int = len(GENRES)
GENRE_TO_IDX: dict[str, int] = {g: i for i, g in enumerate(GENRES)}

# Policy default hyperparameters — Sections IV-B & IV-C
DEFAULT_BETA: float = 0.35      # Exponential smoothing weight on new observation
DEFAULT_TAU: float = 0.50       # Confidence gate threshold on max(p_t)
DEFAULT_H: int = 3              # Age expiry horizon (decision steps)
DEFAULT_LAMBDA: float = 0.65    # Context weight in scoring Eq. (2)
DEFAULT_TOP_K: int = 5          # Number of recommended tracks
DEFAULT_ETA: float = 0.15       # Voluntary feedback learning rate Eq. (3)

# Policy identifiers (matching Table III & Section V-B; "history" = Preference-only)
POLICY_IDS: tuple[str, ...] = ("history", "hard", "frame", "smooth", "gated")
POLICY_LABELS: dict[str, str] = {
    "history": "Preference-only (History)",
    "hard": "Hard Mapping",
    "frame": "Frame Ranking",
    "smooth": "Ungated Smoothing",
    "gated": "Gated Smoothing",
}

# Exact random seeds from manuscript Sections V & VI-C
SEED_MAIN: int = 20261218
SEED_MAIN_BOOTSTRAP: int = 99
SEED_THRESHOLD: int = 20261219
SEED_STRESS: int = 20261220
SEED_STRESS_BOOTSTRAP: int = 20261222
BOOTSTRAP_DRAWS: int = 2000

# Oracle utility weights — Eq. (4)
ORACLE_CONTEXT_WEIGHT: float = 0.65
ORACLE_PREF_WEIGHT: float = 0.35

# Transition recovery penalty — Section VI-A
SEGMENT_LENGTH_DEFAULT: int = 30
RECOVERY_CONSECUTIVE_REQUIRED: int = 3
