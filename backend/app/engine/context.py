"""Context construction policies implementing Eq. (1), confidence gating, fallback, and override.

Traceability to IEEE Manuscript:
- Section III-A: Expression vocabulary E = {happy, sad, angry, neutral, surprised}, K = 5.
- Section IV-B: Eq. (1) q_t = beta * x_t + (1 - beta) * q_{t-1}, confidence gate max(p_t) >= tau,
  age expiry after H rejected/missing steps -> uniform context u, re-initialization after expiry.
- Section IV-C: Manual override takes immediate precedence without waiting for filter recovery.
- Section V-B: Five policies: history (preference-only), hard, frame, smooth, gated.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

import numpy as np

from .constants import DEFAULT_BETA, DEFAULT_H, DEFAULT_TAU, EXPR_TO_IDX, EXPRESSIONS, K

PolicyName = Literal["history", "hard", "frame", "smooth", "gated"]


def uniform_context(k: int = K) -> np.ndarray:
    """Return the uniform fallback vector u = [1/K, ..., 1/K]."""
    return np.full(k, 1.0 / k, dtype=np.float64)


def normalize_probs(probs: np.ndarray | list[float], k: int = K) -> np.ndarray:
    """Validate and normalize a nonnegative score vector over the K target expressions."""
    arr = np.asarray(probs, dtype=np.float64).reshape(-1)
    if arr.shape[0] != k:
        raise ValueError(f"Expected score vector of length {k}, got {arr.shape[0]}")
    if np.any(~np.isfinite(arr)):
        raise ValueError("Score vector contains non-finite values")
    arr = np.maximum(arr, 0.0)
    total = float(arr.sum())
    if total <= 0.0:
        raise ValueError("Score vector sum must be strictly positive")
    return arr / total


@dataclass
class ContextStepResult:
    """Result returned by a single decision step of a context filter."""

    context: np.ndarray
    raw_probs: np.ndarray | None
    accepted: bool
    is_fallback: bool
    is_override: bool
    age: int
    max_confidence: float | None
    status_label: str
    reason: str


@dataclass
class ContextFilter:
    """Stateful context filter supporting all five manuscript policies plus manual override."""

    policy: PolicyName = "gated"
    beta: float = DEFAULT_BETA
    tau: float = DEFAULT_TAU
    horizon: int = DEFAULT_H
    _q: np.ndarray | None = field(default=None, init=False, repr=False)
    _age: int = field(default=0, init=False, repr=False)
    _has_state: bool = field(default=False, init=False, repr=False)
    _expired: bool = field(default=True, init=False, repr=False)
    _override_expr: str | None = field(default=None, init=False, repr=False)
    _override_pref_only: bool = field(default=False, init=False, repr=False)

    def __post_init__(self) -> None:
        if not (0.0 <= self.beta <= 1.0):
            raise ValueError(f"beta must be in [0, 1], got {self.beta}")
        if not (0.0 <= self.tau <= 1.0):
            raise ValueError(f"tau must be in [0, 1], got {self.tau}")
        if self.horizon < 0:
            raise ValueError(f"horizon H must be >= 0, got {self.horizon}")

    @property
    def age(self) -> int:
        return self._age

    @property
    def current_state(self) -> np.ndarray | None:
        return None if self._q is None else self._q.copy()

    @property
    def is_expired(self) -> bool:
        return self._expired

    @property
    def manual_override(self) -> str | None:
        if self._override_pref_only:
            return "preference_only"
        return self._override_expr

    def reset(self) -> None:
        """Reset all temporal state, age counter, and manual override."""
        self._q = None
        self._age = 0
        self._has_state = False
        self._expired = True
        self._override_expr = None
        self._override_pref_only = False

    def set_manual_override(self, expression: str | None, preference_only: bool = False) -> None:
        """Apply or clear manual expression override (takes immediate precedence over filter)."""
        if preference_only:
            self._override_expr = None
            self._override_pref_only = True
            return
        if expression is None:
            self._override_expr = None
            self._override_pref_only = False
            return
        expr_norm = expression.strip().lower()
        if expr_norm not in EXPR_TO_IDX:
            raise ValueError(f"Unsupported override expression '{expression}'. Must be in {EXPRESSIONS}")
        self._override_expr = expr_norm
        self._override_pref_only = False

    def step(
        self,
        probs: np.ndarray | list[float] | None,
        *,
        available: bool = True,
        abstain_reason: str | None = None,
    ) -> ContextStepResult:
        """Process one observation step and return the context vector q_t."""
        u = uniform_context(K)

        # Manual override always takes immediate precedence (Section IV-B/C)
        if self._override_pref_only:
            return ContextStepResult(
                context=u,
                raw_probs=None if (probs is None or not available) else normalize_probs(probs),
                accepted=False,
                is_fallback=True,
                is_override=True,
                age=self._age,
                max_confidence=None,
                status_label="Manual override (preference-only)",
                reason="User disabled context cues; ranking by genre preferences only.",
            )

        if self._override_expr is not None:
            one_hot = np.zeros(K, dtype=np.float64)
            one_hot[EXPR_TO_IDX[self._override_expr]] = 1.0
            raw = None
            max_conf = None
            if probs is not None and available:
                raw = normalize_probs(probs)
                max_conf = float(np.max(raw))
            return ContextStepResult(
                context=one_hot,
                raw_probs=raw,
                accepted=True,
                is_fallback=False,
                is_override=True,
                age=0,
                max_confidence=max_conf,
                status_label=f"Manual override ({self._override_expr})",
                reason="Explicit user-selected target takes immediate precedence over the confidence gate.",
            )

        raw_vec: np.ndarray | None = None
        max_conf: float | None = None
        if available and probs is not None:
            raw_vec = normalize_probs(probs)
            max_conf = float(np.max(raw_vec))

        # Policy 1: Preference-only / History baseline (uniform context always)
        if self.policy == "history":
            return ContextStepResult(
                context=u,
                raw_probs=raw_vec,
                accepted=False,
                is_fallback=True,
                is_override=False,
                age=0,
                max_confidence=max_conf,
                status_label="Preference-only baseline",
                reason="Static uniform context ignores expression cues.",
            )

        # Policy 2: Hard mapping (one-hot argmax or uniform when unavailable)
        if self.policy == "hard":
            if raw_vec is None:
                return ContextStepResult(
                    context=u,
                    raw_probs=None,
                    accepted=False,
                    is_fallback=True,
                    is_override=False,
                    age=0,
                    max_confidence=None,
                    status_label="Fallback (missing observation)",
                    reason=abstain_reason or "No valid expression observation available.",
                )
            one_hot = np.zeros(K, dtype=np.float64)
            one_hot[int(np.argmax(raw_vec))] = 1.0
            return ContextStepResult(
                context=one_hot,
                raw_probs=raw_vec,
                accepted=True,
                is_fallback=False,
                is_override=False,
                age=0,
                max_confidence=max_conf,
                status_label="Hard mapping (argmax)",
                reason="Mapped dominant class directly to one-hot context.",
            )

        # Policy 3: Frame ranking (full score vector or uniform when unavailable)
        if self.policy == "frame":
            if raw_vec is None:
                return ContextStepResult(
                    context=u,
                    raw_probs=None,
                    accepted=False,
                    is_fallback=True,
                    is_override=False,
                    age=0,
                    max_confidence=None,
                    status_label="Fallback (missing observation)",
                    reason=abstain_reason or "No valid expression observation available.",
                )
            return ContextStepResult(
                context=raw_vec.copy(),
                raw_probs=raw_vec,
                accepted=True,
                is_fallback=False,
                is_override=False,
                age=0,
                max_confidence=max_conf,
                status_label="Frame ranking (raw scores)",
                reason="Used unsmoothed current-frame probability vector.",
            )

        # Policy 4: Ungated temporal smoothing — Eq. (1) with x_t (or u when missing)
        if self.policy == "smooth":
            x_t = raw_vec if raw_vec is not None else u
            if not self._has_state or self._q is None:
                self._q = x_t.copy()
                self._has_state = True
            else:
                self._q = self.beta * x_t + (1.0 - self.beta) * self._q
            self._age = 0 if raw_vec is not None else self._age + 1
            self._expired = False
            return ContextStepResult(
                context=self._q.copy(),
                raw_probs=raw_vec,
                accepted=raw_vec is not None,
                is_fallback=raw_vec is None,
                is_override=False,
                age=self._age,
                max_confidence=max_conf,
                status_label="Ungated smooth" if raw_vec is not None else "Ungated smooth (missing -> u)",
                reason=(
                    f"Updated q_t via Eq. (1) with beta={self.beta:.2f}."
                    if raw_vec is not None
                    else (abstain_reason or f"Observation missing; blended uniform u with beta={self.beta:.2f}.")
                ),
            )

        # Policy 5: Gated temporal smoothing — Section IV-B
        if self.policy == "gated":
            is_valid = raw_vec is not None and max_conf is not None and max_conf >= self.tau
            if is_valid and raw_vec is not None:
                # Re-initialize q when no accepted score exists or prior state expired
                if (not self._has_state) or self._expired or self._q is None:
                    self._q = raw_vec.copy()
                    self._has_state = True
                    self._expired = False
                    self._age = 0
                    return ContextStepResult(
                        context=self._q.copy(),
                        raw_probs=raw_vec,
                        accepted=True,
                        is_fallback=False,
                        is_override=False,
                        age=0,
                        max_confidence=max_conf,
                        status_label="Accepted (initialized state)",
                        reason=f"max(p_t)={max_conf:.3f} >= tau={self.tau:.2f}; initialized q_t.",
                    )
                # Standard Eq. (1) update
                self._q = self.beta * raw_vec + (1.0 - self.beta) * self._q
                self._age = 0
                return ContextStepResult(
                    context=self._q.copy(),
                    raw_probs=raw_vec,
                    accepted=True,
                    is_fallback=False,
                    is_override=False,
                    age=0,
                    max_confidence=max_conf,
                    status_label="Accepted / smoothed context",
                    reason=f"max(p_t)={max_conf:.3f} >= tau={self.tau:.2f}; updated q_t via Eq. (1).",
                )

            # Rejected or unavailable observation: increment age counter
            self._age += 1
            if raw_vec is None:
                reject_reason = abstain_reason or "Observation unavailable or excluded class (abstained)."
            else:
                reject_reason = f"Low confidence: max(p_t)={max_conf:.3f} < tau={self.tau:.2f}."

            if (not self._has_state) or (self._age > self.horizon) or (self._q is None):
                self._expired = True
                return ContextStepResult(
                    context=u,
                    raw_probs=raw_vec,
                    accepted=False,
                    is_fallback=True,
                    is_override=False,
                    age=self._age,
                    max_confidence=max_conf,
                    status_label=f"Preference-only fallback (state age {self._age})",
                    reason=f"{reject_reason} Age {self._age} exceeds horizon H={self.horizon} (or no prior state); using uniform u.",
                )

            return ContextStepResult(
                context=self._q.copy(),
                raw_probs=raw_vec,
                accepted=False,
                is_fallback=False,
                is_override=False,
                age=self._age,
                max_confidence=max_conf,
                status_label=f"Retained context (state age {self._age}/{self.horizon})",
                reason=f"{reject_reason} Retained previous q_t (age {self._age} <= H={self.horizon}).",
            )

        raise ValueError(f"Unknown policy: {self.policy}")
