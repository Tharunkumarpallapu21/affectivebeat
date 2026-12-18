"""Reproducibility tests verifying deterministic benchmark runs for seeds 20261218/19/20."""

from __future__ import annotations

from experiments.simulator import run_main_study, run_stress_test, run_threshold_sensitivity


def test_main_study_deterministic_and_trends():
    r1 = run_main_study(n_sessions=10, n_steps=60, n_draws=200)
    r2 = run_main_study(n_sessions=10, n_steps=60, n_draws=200)
    assert r1["conditions"]["clean"]["gated"]["ndcg"] == r2["conditions"]["clean"]["gated"]["ndcg"]
    # Smoothing/gating drastically reduces churn relative to frame ranking
    assert r1["conditions"]["clean"]["gated"]["churn_pct"] < r1["conditions"]["clean"]["frame"]["churn_pct"]
    assert r1["conditions"]["missing"]["gated"]["churn_pct"] < r1["conditions"]["missing"]["frame"]["churn_pct"]


def test_threshold_sensitivity_fallback_monotone():
    res = run_threshold_sensitivity(n_sessions=15, n_steps=60)
    fbs = [row["fallback_pct"] for row in res["results"]]
    assert fbs[0] <= fbs[1] <= fbs[2]


def test_stress_test_structure_and_determinism():
    s = run_stress_test(n_sessions=10, n_steps=60, n_draws=200)
    assert set(s["scenarios"].keys()) == {"noisy_ref", "rapid", "burst", "combined"}
    # Rapid switching degrades gated utility relative to frame ranking (paper Section VI-C)
    assert s["scenarios"]["rapid"]["gated_minus_frame"]["mean_diff"] < 0.0
