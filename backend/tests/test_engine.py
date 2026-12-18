"""Unit tests for IEEE manuscript equations, confidence gating, expiry, re-init, override, and tie-breaking."""

from __future__ import annotations

import numpy as np
import pytest

from backend.app.cv.detector import VisionPipeline
from backend.app.engine import (
    DEFAULT_BETA,
    DEFAULT_H,
    DEFAULT_LAMBDA,
    DEFAULT_TAU,
    EXPRESSIONS,
    ContextFilter,
    compute_churn_rate,
    compute_oracle_utilities,
    compute_transition_recovery_delay,
    dcg_at_k,
    ndcg_at_k,
    rank_top_k,
    score_catalog,
    uniform_context,
    update_genre_preference,
)


def test_gated_smoothing_eq1_and_expiry_reinit():
    cf = ContextFilter(policy="gated", beta=DEFAULT_BETA, tau=DEFAULT_TAU, horizon=DEFAULT_H)
    p_happy = np.array([0.80, 0.05, 0.05, 0.05, 0.05])
    p_sad = np.array([0.05, 0.80, 0.05, 0.05, 0.05])
    p_low = np.array([0.30, 0.25, 0.20, 0.15, 0.10])  # max=0.30 < 0.50

    # Step 1: accepted -> initializes q = p_happy, age = 0
    r1 = cf.step(p_happy, available=True)
    assert r1.accepted and not r1.is_fallback and r1.age == 0
    np.testing.assert_allclose(r1.context, p_happy, atol=1e-9)

    # Step 2: accepted -> Eq. (1) update
    r2 = cf.step(p_sad, available=True)
    expected = DEFAULT_BETA * p_sad + (1.0 - DEFAULT_BETA) * p_happy
    np.testing.assert_allclose(r2.context, expected, atol=1e-9)
    assert r2.age == 0

    # Steps 3, 4, 5: rejected (age 1, 2, 3 <= H=3) -> retained
    for expected_age in (1, 2, 3):
        r = cf.step(p_low, available=True)
        assert not r.accepted and not r.is_fallback and r.age == expected_age
        np.testing.assert_allclose(r.context, expected, atol=1e-9)

    # Step 6: 4th missing/rejected (age 4 > H=3) -> fallback to uniform u
    r6 = cf.step(None, available=False)
    assert not r6.accepted and r6.is_fallback and r6.age == 4
    np.testing.assert_allclose(r6.context, uniform_context(), atol=1e-9)

    # Step 7: newly accepted after expiry MUST re-initialize q, NOT blend stale state
    r7 = cf.step(p_sad, available=True)
    assert r7.accepted and not r7.is_fallback and r7.age == 0
    np.testing.assert_allclose(r7.context, p_sad, atol=1e-9)


def test_manual_override_takes_immediate_precedence():
    cf = ContextFilter(policy="gated", beta=0.35, tau=0.50, horizon=3)
    # Even while in cold fallback, override responds immediately
    cf.step(None, available=False)
    cf.set_manual_override("surprised")
    r = cf.step(None, available=False)
    assert r.is_override and r.accepted and not r.is_fallback
    assert r.context[EXPRESSIONS.index("surprised")] == pytest.approx(1.0)
    assert np.sum(r.context) == pytest.approx(1.0)

    # Preference-only override yields uniform context immediately
    cf.set_manual_override(None, preference_only=True)
    r_pref = cf.step(np.array([0.9, 0.025, 0.025, 0.025, 0.025]), available=True)
    assert r_pref.is_override and r_pref.is_fallback
    np.testing.assert_allclose(r_pref.context, uniform_context(), atol=1e-9)


def test_ungated_smoother_missing_uses_uniform():
    cf = ContextFilter(policy="smooth", beta=0.35, tau=0.50, horizon=3)
    p = np.array([0.70, 0.10, 0.10, 0.05, 0.05])
    cf.step(p, available=True)
    r_miss = cf.step(None, available=False)
    expected = 0.35 * uniform_context() + 0.65 * p
    np.testing.assert_allclose(r_miss.context, expected, atol=1e-9)
    assert r_miss.is_fallback


def test_scoring_eq2_and_deterministic_tie_breaking():
    compat = np.eye(5)
    genres = np.array([0, 0, 0, 0, 0])
    prefs = np.array([0.5])
    u = uniform_context()
    scores = score_catalog(u, compat, genres, prefs, lam=DEFAULT_LAMBDA)
    expected = 0.65 * 0.2 + 0.35 * 0.5
    np.testing.assert_allclose(scores, np.full(5, expected), atol=1e-9)
    top_idx, _ = rank_top_k(u, compat, genres, prefs, k=5, lam=DEFAULT_LAMBDA)
    assert top_idx.tolist() == [0, 1, 2, 3, 4]


def test_voluntary_feedback_eq3():
    v_new = update_genre_preference(0.40, 1.0, eta=0.25)
    assert v_new == pytest.approx(0.55)
    v_down = update_genre_preference(0.55, 0.0, eta=0.20)
    assert v_down == pytest.approx(0.44)
    with pytest.raises(ValueError):
        update_genre_preference(0.5, 1.5, eta=0.1)


def test_oracle_utility_dcg_ndcg_churn_recovery():
    tags = np.array([0, 0, 1, 2, 3, 4])
    genres = np.array([0, 1, 0, 1, 0, 1])
    w = np.array([0.8, 0.2])
    u = compute_oracle_utilities(tags, genres, target_expr=0, latent_prefs=w)
    assert u[0] == pytest.approx(0.65 + 0.35 * 0.8)
    assert u[1] == pytest.approx(0.65 + 0.35 * 0.2)
    assert u[2] == pytest.approx(0.35 * 0.8)
    assert ndcg_at_k(np.array([0, 1, 2, 4, 3]), u, k=5) == pytest.approx(1.0)
    assert dcg_at_k(np.array([1.0, 0.0, 0.0]), k=3) == pytest.approx(1.0)

    assert compute_churn_rate(np.array([1, 1, 2, 2, 1])) == pytest.approx(0.5)

    # Transition recovery delay
    targets = np.array([0] * 10 + [1] * 10)
    top1_tags = np.array([0] * 10 + [0, 1, 0, 1, 1, 1, 1, 1, 1, 1])
    delays, unrec = compute_transition_recovery_delay(top1_tags, targets, segment_length=10)
    assert unrec == 0
    # Matches at offsets 3,4,5 -> 3rd consecutive match at offset 5
    assert delays == [5]


def test_excluded_classes_abstain():
    for excl in ("fear", "disgust", "contempt"):
        raw = {"happy": 0.1, "sad": 0.05, "angry": 0.05, "neutral": 0.05, "surprised": 0.05, excl: 0.70}
        res = VisionPipeline.map_raw_classifier_output(raw, model_used="test-ferplus")
        assert res["status"] == "abstained_excluded"
        assert res["available"] is False
        assert res["probs"] is None
        assert res["raw_label"] == excl

    valid = {"happy": 0.65, "sad": 0.05, "angry": 0.05, "neutral": 0.10, "surprised": 0.05, "fear": 0.05, "disgust": 0.05}
    ok = VisionPipeline.map_raw_classifier_output(valid, model_used="test-ferplus")
    assert ok["status"] == "ok" and ok["available"] is True
    assert sum(ok["probs"].values()) == pytest.approx(1.0)
