"""Controlled synthetic benchmark simulator reproducing IEEE manuscript Section V & VI-C.

Reproduces:
1. Main Study — seed 20261218 (bootstrap seed 99, 2,000 draws):
   300 tracks (60 per expression tag, 6 genres independently assigned),
   60 sessions x 120 steps for Clean (a=12, miss=0.02), Noisy (a=4, miss=0.02),
   Missing (a=8, miss=0.25), wrong_rate=0.10.
2. Threshold Sensitivity — seed 20261219:
   60 noisy sessions, tau in {0.35, 0.50, 0.65}, beta=0.35, H=3, lambda=0.65.
3. Stress Test — seed 20261220 (bootstrap seed 20261222, 2,000 draws):
   60 noisy sessions x 120 steps for noisy_ref, rapid (5-step segments),
   burst (P(avail->miss)=1/24, P(miss->miss)=0.875), and combined.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

import numpy as np

from backend.app.engine.constants import (
    BOOTSTRAP_DRAWS,
    DEFAULT_BETA,
    DEFAULT_H,
    DEFAULT_LAMBDA,
    DEFAULT_TAU,
    DEFAULT_TOP_K,
    EXPRESSIONS,
    NUM_GENRES,
    POLICY_IDS,
    SEED_MAIN,
    SEED_MAIN_BOOTSTRAP,
    SEED_STRESS,
    SEED_STRESS_BOOTSTRAP,
    SEED_THRESHOLD,
    K,
)
from backend.app.engine.context import ContextFilter
from backend.app.engine.metrics import (
    compute_churn_rate,
    compute_oracle_utilities,
    compute_transition_recovery_delay,
    ndcg_at_k,
    paired_session_bootstrap,
)
from backend.app.engine.recommender import rank_top_k


@dataclass
class SyntheticCatalog:
    track_tags: np.ndarray        # (N,) int in [0, K-1]
    track_genres: np.ndarray      # (N,) int in [0, NUM_GENRES-1]
    compat_matrix: np.ndarray     # (N, K) one-hot single-category compatibility


@dataclass
class SyntheticSessionData:
    targets: np.ndarray           # (T,) int in [0, K-1]
    latent_prefs: np.ndarray      # (NUM_GENRES,) float in [0, 1]
    ranker_prefs: np.ndarray      # (NUM_GENRES,) noisy estimate clipped to [0, 1]
    obs_probs: np.ndarray         # (T, K) generated probability vectors (meaningful when available)
    obs_available: np.ndarray     # (T,) bool availability flags
    obs_true_labels: np.ndarray   # (T,) int target label at step t


def generate_catalog(rng: np.random.Generator, tracks_per_expr: int = 60) -> SyntheticCatalog:
    """300 tracks: exactly 60 per expression tag, independent uniform genre in {0..5}."""
    n_tracks = tracks_per_expr * K
    track_tags = np.repeat(np.arange(K, dtype=np.int64), tracks_per_expr)
    track_genres = rng.integers(0, NUM_GENRES, size=n_tracks, dtype=np.int64)
    compat_matrix = np.eye(K, dtype=np.float64)[track_tags]
    return SyntheticCatalog(
        track_tags=track_tags,
        track_genres=track_genres,
        compat_matrix=compat_matrix,
    )


def _sample_target_sequence(
    rng: np.random.Generator,
    n_steps: int,
    segment_length: int,
) -> np.ndarray:
    """Sample target expression constant over each segment, changing at every boundary."""
    targets = np.zeros(n_steps, dtype=np.int64)
    current = int(rng.integers(0, K))
    for t in range(n_steps):
        if t > 0 and t % segment_length == 0:
            choices = [c for c in range(K) if c != current]
            current = int(rng.choice(choices))
        targets[t] = current
    return targets


def _sample_availability_independent(
    rng: np.random.Generator,
    n_steps: int,
    missing_prob: float,
) -> np.ndarray:
    return rng.random(n_steps) >= missing_prob


def _sample_availability_markov_burst(
    rng: np.random.Generator,
    n_steps: int,
    p_avail_to_miss: float = 1.0 / 24.0,
    p_miss_to_miss: float = 0.875,
) -> np.ndarray:
    """2-state Markov chain: stationary miss prob = (1/24)/(1/24 + 1/8) = 0.25, mean burst = 8."""
    pi_miss = p_avail_to_miss / (p_avail_to_miss + (1.0 - p_miss_to_miss))
    is_missing = rng.random() < pi_miss
    available = np.zeros(n_steps, dtype=bool)
    for t in range(n_steps):
        available[t] = not is_missing
        if is_missing:
            is_missing = rng.random() < p_miss_to_miss
        else:
            is_missing = rng.random() < p_avail_to_miss
    return available


def generate_session(
    rng: np.random.Generator,
    *,
    n_steps: int = 120,
    segment_length: int = 30,
    signal_mass: float = 12.0,
    missing_prob: float = 0.02,
    wrong_rate: float = 0.10,
    burst_loss: bool = False,
) -> SyntheticSessionData:
    latent_prefs = rng.uniform(0.0, 1.0, size=NUM_GENRES)
    ranker_prefs = np.clip(latent_prefs + rng.normal(0.0, 0.12, size=NUM_GENRES), 0.0, 1.0)
    targets = _sample_target_sequence(rng, n_steps, segment_length)

    if burst_loss:
        available = _sample_availability_markov_burst(rng, n_steps)
    else:
        available = _sample_availability_independent(rng, n_steps, missing_prob)

    obs_probs = np.zeros((n_steps, K), dtype=np.float64)
    for t in range(n_steps):
        if not available[t]:
            obs_probs[t] = np.full(K, 1.0 / K, dtype=np.float64)
            continue
        target = int(targets[t])
        if rng.random() < wrong_rate:
            wrong_choices = [c for c in range(K) if c != target]
            cls_idx = int(rng.choice(wrong_choices))
        else:
            cls_idx = target
        alpha = np.ones(K, dtype=np.float64)
        alpha[cls_idx] += signal_mass
        obs_probs[t] = rng.dirichlet(alpha)

    return SyntheticSessionData(
        targets=targets,
        latent_prefs=latent_prefs,
        ranker_prefs=ranker_prefs,
        obs_probs=obs_probs,
        obs_available=available,
        obs_true_labels=targets.copy(),
    )


def evaluate_policy_on_session(
    catalog: SyntheticCatalog,
    session: SyntheticSessionData,
    policy: str,
    *,
    beta: float = DEFAULT_BETA,
    tau: float = DEFAULT_TAU,
    horizon: int = DEFAULT_H,
    lam: float = DEFAULT_LAMBDA,
    top_k: int = DEFAULT_TOP_K,
    segment_length: int = 30,
) -> dict[str, Any]:
    filt = ContextFilter(policy=policy, beta=beta, tau=tau, horizon=horizon)  # type: ignore[arg-type]
    n_steps = len(session.targets)
    ndcgs = np.zeros(n_steps, dtype=np.float64)
    matches = np.zeros(n_steps, dtype=np.float64)
    regrets = np.zeros(n_steps, dtype=np.float64)
    fallbacks = np.zeros(n_steps, dtype=np.float64)
    top1_ids = np.zeros(n_steps, dtype=np.int64)
    top1_tags = np.zeros(n_steps, dtype=np.int64)
    step_latencies_ms = np.zeros(n_steps, dtype=np.float64)

    for t in range(n_steps):
        t0 = time.perf_counter()
        avail = bool(session.obs_available[t])
        raw = session.obs_probs[t] if avail else None
        res = filt.step(raw, available=avail)
        top_idx, _ = rank_top_k(
            res.context,
            catalog.compat_matrix,
            catalog.track_genres,
            session.ranker_prefs,
            k=top_k,
            lam=lam,
        )
        step_latencies_ms[t] = (time.perf_counter() - t0) * 1000.0

        target = int(session.targets[t])
        utilities = compute_oracle_utilities(
            catalog.track_tags,
            catalog.track_genres,
            target,
            session.latent_prefs,
        )
        ndcgs[t] = ndcg_at_k(top_idx, utilities, k=top_k)
        top1 = int(top_idx[0])
        top1_ids[t] = top1
        top1_tags[t] = int(catalog.track_tags[top1])
        matches[t] = 1.0 if top1_tags[t] == target else 0.0
        regrets[t] = float(np.max(utilities) - utilities[top1])
        fallbacks[t] = 1.0 if res.is_fallback else 0.0

    churn = compute_churn_rate(top1_ids)
    delays, unrecovered = compute_transition_recovery_delay(
        top1_tags, session.targets, segment_length=segment_length
    )

    return {
        "ndcg_mean": float(np.mean(ndcgs)),
        "match_rate": float(np.mean(matches)),
        "regret_mean": float(np.mean(regrets)),
        "churn_rate": churn,
        "fallback_rate": float(np.mean(fallbacks)),
        "recovery_delays": delays,
        "unrecovered_transitions": unrecovered,
        "latency_mean_ms": float(np.mean(step_latencies_ms)),
        "latency_p95_ms": float(np.percentile(step_latencies_ms, 95)),
    }


def _build_confusion_matrix(sessions: list[SyntheticSessionData]) -> list[list[int]]:
    """Confusion matrix of raw synthetic observation argmax vs true target (available steps)."""
    cm = np.zeros((K, K), dtype=np.int64)
    for sess in sessions:
        for t in range(len(sess.targets)):
            if sess.obs_available[t]:
                pred = int(np.argmax(sess.obs_probs[t]))
                true = int(sess.obs_true_labels[t])
                cm[true, pred] += 1
    return cm.tolist()


def run_main_study(
    *,
    seed: int = SEED_MAIN,
    bootstrap_seed: int = SEED_MAIN_BOOTSTRAP,
    n_sessions: int = 60,
    n_steps: int = 120,
    n_draws: int = BOOTSTRAP_DRAWS,
) -> dict[str, Any]:
    """Reproduce Main Study (Tables III, IV, V) with seed 20261218."""
    rng = np.random.default_rng(seed)
    catalog = generate_catalog(rng, tracks_per_expr=60)

    conditions = {
        "clean": {"signal_mass": 12.0, "missing_prob": 0.02, "wrong_rate": 0.10, "segment_length": 30},
        "noisy": {"signal_mass": 4.0, "missing_prob": 0.02, "wrong_rate": 0.10, "segment_length": 30},
        "missing": {"signal_mass": 8.0, "missing_prob": 0.25, "wrong_rate": 0.10, "segment_length": 30},
    }

    results: dict[str, Any] = {
        "study": "main_study",
        "evidence_type": "SYNTHETIC_SIMULATION",
        "seed": seed,
        "bootstrap_seed": bootstrap_seed,
        "bootstrap_draws": n_draws,
        "n_tracks": int(catalog.track_tags.shape[0]),
        "n_genres": NUM_GENRES,
        "n_sessions": n_sessions,
        "n_steps": n_steps,
        "params": {
            "beta": DEFAULT_BETA,
            "tau": DEFAULT_TAU,
            "H": DEFAULT_H,
            "lambda": DEFAULT_LAMBDA,
            "top_k": DEFAULT_TOP_K,
        },
        "conditions": {},
        "paired_gated_vs_frame": {},
        "recovery_delay": {},
        "confusion_matrices": {},
        "session_rows": [],
    }

    for cond_name, cfg in conditions.items():
        sessions = [
            generate_session(
                rng,
                n_steps=n_steps,
                segment_length=int(cfg["segment_length"]),
                signal_mass=float(cfg["signal_mass"]),
                missing_prob=float(cfg["missing_prob"]),
                wrong_rate=float(cfg["wrong_rate"]),
            )
            for _ in range(n_sessions)
        ]

        results["confusion_matrices"][cond_name] = {
            "labels": list(EXPRESSIONS),
            "matrix": _build_confusion_matrix(sessions),
        }

        cond_metrics: dict[str, Any] = {}
        session_ndcg: dict[str, np.ndarray] = {}
        rec_summary: dict[str, Any] = {}

        for policy in POLICY_IDS:
            s_ndcg = []
            s_match = []
            s_regret = []
            s_churn = []
            s_fallback = []
            s_lat = []
            s_lat_p95 = []
            all_delays: list[int] = []
            total_unrec = 0

            for s_idx, sess in enumerate(sessions):
                res = evaluate_policy_on_session(
                    catalog,
                    sess,
                    policy,
                    segment_length=int(cfg["segment_length"]),
                )
                s_ndcg.append(res["ndcg_mean"])
                s_match.append(res["match_rate"])
                s_regret.append(res["regret_mean"])
                s_churn.append(res["churn_rate"])
                s_fallback.append(res["fallback_rate"])
                s_lat.append(res["latency_mean_ms"])
                s_lat_p95.append(res["latency_p95_ms"])
                all_delays.extend(res["recovery_delays"])
                total_unrec += res["unrecovered_transitions"]

                results["session_rows"].append({
                    "study": "main",
                    "condition": cond_name,
                    "policy": policy,
                    "session_id": s_idx,
                    "ndcg": res["ndcg_mean"],
                    "match_pct": res["match_rate"] * 100.0,
                    "regret": res["regret_mean"],
                    "churn_pct": res["churn_rate"] * 100.0,
                    "fallback_pct": res["fallback_rate"] * 100.0,
                    "latency_ms": res["latency_mean_ms"],
                    "unrecovered": res["unrecovered_transitions"],
                })

            session_ndcg[policy] = np.asarray(s_ndcg, dtype=np.float64)
            cond_metrics[policy] = {
                "ndcg": float(np.mean(s_ndcg)),
                "match_pct": float(np.mean(s_match) * 100.0),
                "regret": float(np.mean(s_regret)),
                "churn_pct": float(np.mean(s_churn) * 100.0),
                "fallback_pct": float(np.mean(s_fallback) * 100.0),
                "latency_mean_ms": float(np.mean(s_lat)),
                "latency_p95_ms": float(np.mean(s_lat_p95)),
            }
            if policy in ("frame", "smooth", "gated"):
                rec_summary[policy] = {
                    "mean_delay_steps": float(np.mean(all_delays)) if all_delays else 0.0,
                    "n_transitions": len(all_delays),
                    "unrecovered": int(total_unrec),
                }

        results["conditions"][cond_name] = cond_metrics
        results["recovery_delay"][cond_name] = rec_summary

        boot = paired_session_bootstrap(
            session_ndcg["gated"],
            session_ndcg["frame"],
            seed=bootstrap_seed,
            n_draws=n_draws,
        )
        boot["fallback_pct"] = cond_metrics["gated"]["fallback_pct"]
        results["paired_gated_vs_frame"][cond_name] = boot

    return results


def run_threshold_sensitivity(
    *,
    seed: int = SEED_THRESHOLD,
    n_sessions: int = 60,
    n_steps: int = 120,
    taus: tuple[float, ...] = (0.35, 0.50, 0.65),
) -> dict[str, Any]:
    """Reproduce Threshold Sensitivity Diagnostic (Section VI-C) with seed 20261219."""
    rng = np.random.default_rng(seed)
    catalog = generate_catalog(rng, tracks_per_expr=60)
    sessions = [
        generate_session(
            rng,
            n_steps=n_steps,
            segment_length=30,
            signal_mass=4.0,
            missing_prob=0.02,
            wrong_rate=0.10,
        )
        for _ in range(n_sessions)
    ]

    sweep = []
    for tau in taus:
        ndcgs, matches, regrets, churns, fallbacks = [], [], [], [], []
        for sess in sessions:
            res = evaluate_policy_on_session(catalog, sess, "gated", tau=tau, segment_length=30)
            ndcgs.append(res["ndcg_mean"])
            matches.append(res["match_rate"] * 100.0)
            regrets.append(res["regret_mean"])
            churns.append(res["churn_rate"] * 100.0)
            fallbacks.append(res["fallback_rate"] * 100.0)
        sweep.append({
            "tau": tau,
            "ndcg": float(np.mean(ndcgs)),
            "match_pct": float(np.mean(matches)),
            "regret": float(np.mean(regrets)),
            "churn_pct": float(np.mean(churns)),
            "fallback_pct": float(np.mean(fallbacks)),
        })

    return {
        "study": "threshold_sensitivity",
        "evidence_type": "SYNTHETIC_SIMULATION",
        "seed": seed,
        "n_sessions": n_sessions,
        "n_steps": n_steps,
        "beta": DEFAULT_BETA,
        "H": DEFAULT_H,
        "lambda": DEFAULT_LAMBDA,
        "results": sweep,
    }


def run_stress_test(
    *,
    seed: int = SEED_STRESS,
    bootstrap_seed: int = SEED_STRESS_BOOTSTRAP,
    n_sessions: int = 60,
    n_steps: int = 120,
    n_draws: int = BOOTSTRAP_DRAWS,
) -> dict[str, Any]:
    """Reproduce Stress Test (Section VI-C) with seed 20261220 & bootstrap seed 20261222."""
    rng = np.random.default_rng(seed)
    catalog = generate_catalog(rng, tracks_per_expr=60)

    scenarios = {
        "noisy_ref": {"segment_length": 30, "burst_loss": False, "label": "Noisy Reference (30-step, 2% loss)"},
        "rapid": {"segment_length": 5, "burst_loss": False, "label": "Rapid Changes (5-step, 2% loss)"},
        "burst": {"segment_length": 30, "burst_loss": True, "label": "Burst Loss (30-step, Markov 25%)"},
        "combined": {"segment_length": 5, "burst_loss": True, "label": "Combined (5-step + Burst Loss)"},
    }

    out: dict[str, Any] = {
        "study": "stress_test",
        "evidence_type": "SYNTHETIC_SIMULATION",
        "seed": seed,
        "bootstrap_seed": bootstrap_seed,
        "bootstrap_draws": n_draws,
        "n_sessions": n_sessions,
        "n_steps": n_steps,
        "scenarios": {},
    }

    for sc_name, sc_cfg in scenarios.items():
        seg_len = int(sc_cfg["segment_length"])
        burst = bool(sc_cfg["burst_loss"])
        sessions = [
            generate_session(
                rng,
                n_steps=n_steps,
                segment_length=seg_len,
                signal_mass=4.0,
                missing_prob=0.02,
                wrong_rate=0.10,
                burst_loss=burst,
            )
            for _ in range(n_sessions)
        ]

        policy_metrics: dict[str, Any] = {}
        session_ndcgs: dict[str, np.ndarray] = {}
        for policy in ("frame", "smooth", "gated"):
            ndcgs, matches, churns, fallbacks = [], [], [], []
            for sess in sessions:
                res = evaluate_policy_on_session(catalog, sess, policy, segment_length=seg_len)
                ndcgs.append(res["ndcg_mean"])
                matches.append(res["match_rate"] * 100.0)
                churns.append(res["churn_rate"] * 100.0)
                fallbacks.append(res["fallback_rate"] * 100.0)
            session_ndcgs[policy] = np.asarray(ndcgs, dtype=np.float64)
            policy_metrics[policy] = {
                "ndcg": float(np.mean(ndcgs)),
                "match_pct": float(np.mean(matches)),
                "churn_pct": float(np.mean(churns)),
                "fallback_pct": float(np.mean(fallbacks)),
            }

        gated_minus_frame = paired_session_bootstrap(
            session_ndcgs["gated"], session_ndcgs["frame"], seed=bootstrap_seed, n_draws=n_draws
        )
        gated_minus_smooth = paired_session_bootstrap(
            session_ndcgs["gated"], session_ndcgs["smooth"], seed=bootstrap_seed, n_draws=n_draws
        )

        out["scenarios"][sc_name] = {
            "label": sc_cfg["label"],
            "segment_length": seg_len,
            "burst_loss": burst,
            "policies": policy_metrics,
            "gated_minus_frame": gated_minus_frame,
            "gated_minus_smooth": gated_minus_smooth,
        }

    return out
