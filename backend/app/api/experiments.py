"""IEEE benchmark summaries, plots, DB records, and CSV/JSON export routes."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import BASE_DIR, EXPERIMENTS_OUT_DIR
from ..database import get_db
from ..models import ExperimentalResult, ExperimentalSession

router = APIRouter(prefix="/api/experiments", tags=["experiments"])


@router.get("/summary")
def get_benchmark_summary():
    """Return all synthetic benchmark outputs clearly labeled SYNTHETIC_SIMULATION."""
    path = EXPERIMENTS_OUT_DIR / "all_benchmarks.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Benchmark outputs not generated yet. Run experiments/run_benchmarks.py.")
    return json.loads(path.read_text(encoding="utf-8"))


@router.get("/sessions")
def list_experiment_sessions(db: Session = Depends(get_db)):
    sessions = db.scalars(select(ExperimentalSession).order_by(ExperimentalSession.id)).all()
    out = []
    for s in sessions:
        results = db.scalars(select(ExperimentalResult).where(ExperimentalResult.session_id == s.id)).all()
        out.append({
            "id": s.id,
            "study_name": s.study_name,
            "evidence_type": s.evidence_type,
            "seed": s.seed,
            "n_sessions": s.n_sessions,
            "n_steps": s.n_steps,
            "params": s.params_json,
            "notes": s.notes,
            "results_count": len(results),
            "created_at": s.created_at.isoformat(),
        })
    return out


@router.post("/run-custom")
def run_custom_ablation(
    beta: float = Query(default=0.35, ge=0.0, le=1.0),
    tau: float = Query(default=0.50, ge=0.0, le=1.0),
    horizon: int = Query(default=3, ge=0, le=20),
    lam: float = Query(default=0.65, ge=0.0, le=1.0),
    condition: str = Query(default="noisy"),
    seed: int = Query(default=20261218),
    n_sessions: int = Query(default=20, ge=5, le=60),
):
    """Run a fast interactive synthetic ablation on demand comparing all 5 policies."""
    if str(BASE_DIR) not in sys.path:
        sys.path.insert(0, str(BASE_DIR))
    import numpy as np
    from experiments.simulator import evaluate_policy_on_session, generate_catalog, generate_session
    from backend.app.engine.constants import POLICY_IDS

    cond_map = {
        "clean": (12.0, 0.02),
        "noisy": (4.0, 0.02),
        "missing": (8.0, 0.25),
    }
    if condition not in cond_map:
        raise HTTPException(status_code=400, detail="condition must be clean, noisy, or missing")
    signal_mass, missing_prob = cond_map[condition]

    rng = np.random.default_rng(seed)
    catalog = generate_catalog(rng, tracks_per_expr=60)
    sessions = [
        generate_session(rng, n_steps=120, segment_length=30, signal_mass=signal_mass, missing_prob=missing_prob, wrong_rate=0.10)
        for _ in range(n_sessions)
    ]

    summary = {}
    for pol in POLICY_IDS:
        ndcgs, matches, regrets, churns, fbs = [], [], [], [], []
        for sess in sessions:
            r = evaluate_policy_on_session(
                catalog, sess, pol, beta=beta, tau=tau, horizon=horizon, lam=lam
            )
            ndcgs.append(r["ndcg_mean"])
            matches.append(r["match_rate"] * 100.0)
            regrets.append(r["regret_mean"])
            churns.append(r["churn_rate"] * 100.0)
            fbs.append(r["fallback_rate"] * 100.0)
        summary[pol] = {
            "ndcg": round(float(np.mean(ndcgs)), 4),
            "match_pct": round(float(np.mean(matches)), 2),
            "regret": round(float(np.mean(regrets)), 4),
            "churn_pct": round(float(np.mean(churns)), 2),
            "fallback_pct": round(float(np.mean(fbs)), 2),
        }

    return {
        "evidence_type": "SYNTHETIC_SIMULATION",
        "condition": condition,
        "seed": seed,
        "n_sessions": n_sessions,
        "params": {"beta": beta, "tau": tau, "H": horizon, "lambda": lam},
        "policies": summary,
    }


@router.get("/artifacts/{filename}")
def get_experiment_artifact(filename: str):
    """Download generated CSV, JSON, or PNG plot artifacts safely."""
    if "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid artifact filename")
    path = (EXPERIMENTS_OUT_DIR / filename).resolve()
    if path.parent != EXPERIMENTS_OUT_DIR.resolve() or not path.exists():
        raise HTTPException(status_code=404, detail=f"Artifact '{filename}' not found")
    return FileResponse(path)
