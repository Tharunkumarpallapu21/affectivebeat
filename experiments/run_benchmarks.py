"""CLI runner to execute all three IEEE synthetic benchmarks and save CSV/JSON/PNG artifacts."""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from experiments.plots import generate_all_plots
from experiments.simulator import run_main_study, run_stress_test, run_threshold_sensitivity

OUT_DIR = Path(__file__).resolve().parent / "outputs"


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    print("Running Main Study (seed=20261218, bootstrap=99, 2000 draws)...")
    main_res = run_main_study()
    print("Running Threshold Sensitivity (seed=20261219)...")
    thresh_res = run_threshold_sensitivity()
    print("Running Stress Test (seed=20261220, bootstrap=20261222, 2000 draws)...")
    stress_res = run_stress_test()

    # Save session-level CSV before stripping verbose list from summary JSON
    session_rows = main_res.pop("session_rows", [])
    csv_sessions = OUT_DIR / "main_study_sessions.csv"
    with csv_sessions.open("w", newline="", encoding="utf-8") as f:
        if session_rows:
            writer = csv.DictWriter(f, fieldnames=list(session_rows[0].keys()))
            writer.writeheader()
            writer.writerows(session_rows)

    # Save Table III summary CSV
    csv_table3 = OUT_DIR / "table3_main_summary.csv"
    with csv_table3.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["condition", "policy", "ndcg", "match_pct", "regret", "churn_pct", "fallback_pct", "latency_mean_ms"])
        for cond, policies in main_res["conditions"].items():
            for pol, metrics in policies.items():
                writer.writerow([
                    cond, pol,
                    f"{metrics['ndcg']:.4f}",
                    f"{metrics['match_pct']:.2f}",
                    f"{metrics['regret']:.4f}",
                    f"{metrics['churn_pct']:.2f}",
                    f"{metrics['fallback_pct']:.2f}",
                    f"{metrics['latency_mean_ms']:.4f}",
                ])

    # Save threshold sensitivity CSV
    csv_thresh = OUT_DIR / "threshold_sensitivity.csv"
    with csv_thresh.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["tau", "ndcg", "match_pct", "regret", "churn_pct", "fallback_pct"])
        writer.writeheader()
        writer.writerows(thresh_res["results"])

    # Save stress test CSV
    csv_stress = OUT_DIR / "stress_test_summary.csv"
    with csv_stress.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow([
            "scenario", "gated_minus_frame_mean", "gf_ci_low", "gf_ci_high",
            "gated_minus_smooth_mean", "gs_ci_low", "gs_ci_high",
            "frame_churn_pct", "smooth_churn_pct", "gated_churn_pct", "gated_fallback_pct",
        ])
        for sc_name, sc in stress_res["scenarios"].items():
            gf = sc["gated_minus_frame"]
            gs = sc["gated_minus_smooth"]
            writer.writerow([
                sc_name,
                f"{gf['mean_diff']:.4f}", f"{gf['ci_low']:.4f}", f"{gf['ci_high']:.4f}",
                f"{gs['mean_diff']:.4f}", f"{gs['ci_low']:.4f}", f"{gs['ci_high']:.4f}",
                f"{sc['policies']['frame']['churn_pct']:.2f}",
                f"{sc['policies']['smooth']['churn_pct']:.2f}",
                f"{sc['policies']['gated']['churn_pct']:.2f}",
                f"{sc['policies']['gated']['fallback_pct']:.2f}",
            ])

    # Write combined & individual JSON summaries
    (OUT_DIR / "main_study.json").write_text(json.dumps(main_res, indent=2), encoding="utf-8")
    (OUT_DIR / "threshold_sensitivity.json").write_text(json.dumps(thresh_res, indent=2), encoding="utf-8")
    (OUT_DIR / "stress_test.json").write_text(json.dumps(stress_res, indent=2), encoding="utf-8")
    combined = {
        "evidence_type": "SYNTHETIC_SIMULATION",
        "main_study": main_res,
        "threshold_sensitivity": thresh_res,
        "stress_test": stress_res,
    }
    (OUT_DIR / "all_benchmarks.json").write_text(json.dumps(combined, indent=2), encoding="utf-8")

    # Generate plots
    plots = generate_all_plots(main_res, thresh_res, stress_res, OUT_DIR)
    print(f"Saved {len(plots)} plots and CSV/JSON artifacts to {OUT_DIR}")

    # Print quick summary for verification against IEEE Tables III, IV, V
    print("\n=== MAIN STUDY (TABLE III EQUIVALENT) ===")
    for cond, pols in main_res["conditions"].items():
        print(f"Condition: {cond}")
        for pol, m in pols.items():
            print(f"  {pol:8s} nDCG={m['ndcg']:.3f}  match={m['match_pct']:5.1f}%  churn={m['churn_pct']:5.2f}%  fb={m['fallback_pct']:5.2f}%  regret={m['regret']:.3f}")
    print("\n=== GATED MINUS FRAME (TABLE IV EQUIVALENT) ===")
    for cond, b in main_res["paired_gated_vs_frame"].items():
        print(f"  {cond:8s} delta={b['mean_diff']:+.3f}  CI=[{b['ci_low']:.3f}, {b['ci_high']:.3f}]  fb={b['fallback_pct']:.2f}%")
    print("\n=== RECOVERY DELAY (TABLE V EQUIVALENT) ===")
    for cond, rd in main_res["recovery_delay"].items():
        print(f"  {cond:8s} frame={rd['frame']['mean_delay_steps']:.2f} (unrec={rd['frame']['unrecovered']})  smooth={rd['smooth']['mean_delay_steps']:.2f}  gated={rd['gated']['mean_delay_steps']:.2f}")
    print("\n=== THRESHOLD SENSITIVITY ===")
    for r in thresh_res["results"]:
        print(f"  tau={r['tau']:.2f}  nDCG={r['ndcg']:.3f}  churn={r['churn_pct']:.2f}%  fb={r['fallback_pct']:.2f}%")
    print("\n=== STRESS TEST ===")
    for sc_name, sc in stress_res["scenarios"].items():
        gf = sc["gated_minus_frame"]
        gs = sc["gated_minus_smooth"]
        print(f"  {sc_name:10s} G-F={gf['mean_diff']:+.3f}  G-S={gs['mean_diff']:+.3f} [{gs['ci_low']:.3f}, {gs['ci_high']:.3f}]  churn(F/S/G)={sc['policies']['frame']['churn_pct']:.1f}/{sc['policies']['smooth']['churn_pct']:.1f}/{sc['policies']['gated']['churn_pct']:.1f}%")


if __name__ == "__main__":
    main()
