"""Publication-ready matplotlib plots for IEEE benchmark outputs."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

plt.rcParams.update({
    "figure.facecolor": "#ffffff",
    "axes.facecolor": "#f8f9fa",
    "axes.edgecolor": "#e5e7eb",
    "axes.labelcolor": "#45474d",
    "text.color": "#121317",
    "xtick.color": "#45474d",
    "ytick.color": "#45474d",
    "grid.color": "#e5e7eb",
    "legend.facecolor": "#ffffff",
    "legend.edgecolor": "#e5e7eb",
    "font.size": 10,
})


def generate_all_plots(
    main_res: dict[str, Any],
    thresh_res: dict[str, Any],
    stress_res: dict[str, Any],
    out_dir: Path,
) -> list[str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    saved: list[str] = []

    # 1. Top-1 Churn bar chart (Fig. 2 equivalent)
    fig, ax = plt.subplots(figsize=(8, 4.5), dpi=150)
    conds = ["clean", "noisy", "missing"]
    labels = ["Clean", "Noisy", "Missing"]
    x = np.arange(len(conds))
    w = 0.25
    frame_c = [main_res["conditions"][c]["frame"]["churn_pct"] for c in conds]
    smooth_c = [main_res["conditions"][c]["smooth"]["churn_pct"] for c in conds]
    gated_c = [main_res["conditions"][c]["gated"]["churn_pct"] for c in conds]
    b1 = ax.bar(x - w, frame_c, w, label="Frame Ranking", color="#64748b")
    b2 = ax.bar(x, smooth_c, w, label="Ungated Smoothing", color="#38bdf8")
    b3 = ax.bar(x + w, gated_c, w, label="Gated Smoothing", color="#10b981")
    for bars in (b1, b2, b3):
        for bar in bars:
            h = bar.get_height()
            ax.text(bar.get_x() + bar.get_width() / 2, h + 0.7, f"{h:.1f}%", ha="center", va="bottom", fontsize=8)
    ax.set_xticks(x)
    ax.set_xticklabels(labels)
    ax.set_ylabel("Top-1 Switches (%)")
    ax.set_title("Top-1 Track Churn by Policy (SYNTHETIC · Seed 20261218)")
    ax.set_ylim(0, max(frame_c) + 8)
    ax.grid(axis="y", alpha=0.4)
    ax.legend()
    p = out_dir / "churn_comparison.png"
    fig.tight_layout()
    fig.savefig(p)
    plt.close(fig)
    saved.append(str(p))

    # 2. nDCG@5 Policy Comparison across conditions
    fig, ax = plt.subplots(figsize=(8.5, 4.6), dpi=150)
    policies = ["history", "hard", "frame", "smooth", "gated"]
    p_names = ["Pref-only", "Hard", "Frame", "Smooth", "Gated"]
    p_colors = ["#94a3b8", "#f59e0b", "#64748b", "#38bdf8", "#10b981"]
    pw = 0.16
    for i, (pol, pname, col) in enumerate(zip(policies, p_names, p_colors, strict=True)):
        vals = [main_res["conditions"][c][pol]["ndcg"] for c in conds]
        ax.bar(x + (i - 2) * pw, vals, pw, label=pname, color=col)
    ax.set_xticks(x)
    ax.set_xticklabels(labels)
    ax.set_ylabel("Mean nDCG@5")
    ax.set_ylim(0, 1.08)
    ax.set_title("Ranking Quality (nDCG@5) Across Policies (SYNTHETIC · Seed 20261218)")
    ax.grid(axis="y", alpha=0.4)
    ax.legend(ncol=5, fontsize=8, loc="upper center")
    p = out_dir / "ndcg_comparison.png"
    fig.tight_layout()
    fig.savefig(p)
    plt.close(fig)
    saved.append(str(p))

    # 3. Threshold Sensitivity chart (seed 20261219)
    fig, ax1 = plt.subplots(figsize=(7.5, 4.4), dpi=150)
    taus = [r["tau"] for r in thresh_res["results"]]
    ndcgs = [r["ndcg"] for r in thresh_res["results"]]
    churns = [r["churn_pct"] for r in thresh_res["results"]]
    fbs = [r["fallback_pct"] for r in thresh_res["results"]]
    ax1.plot(taus, ndcgs, marker="o", color="#10b981", linewidth=2.2, label="nDCG@5")
    ax1.set_xlabel("Confidence Gate Threshold (τ)")
    ax1.set_ylabel("nDCG@5", color="#10b981")
    ax1.set_ylim(0.65, 1.0)
    ax1.set_xticks(taus)
    ax1.grid(alpha=0.4)
    ax2 = ax1.twinx()
    ax2.plot(taus, churns, marker="s", color="#38bdf8", linewidth=2, linestyle="--", label="Churn %")
    ax2.plot(taus, fbs, marker="^", color="#f59e0b", linewidth=2, linestyle=":", label="Fallback %")
    ax2.set_ylabel("Percentage (%)", color="#cbd5e1")
    ax2.set_ylim(0, max(max(churns), max(fbs)) + 6)
    lines1, labels1 = ax1.get_legend_handles_labels()
    lines2, labels2 = ax2.get_legend_handles_labels()
    ax1.legend(lines1 + lines2, labels1 + labels2, loc="center left")
    ax1.set_title("Threshold Sensitivity (SYNTHETIC · Noisy · Seed 20261219)")
    p = out_dir / "threshold_sensitivity.png"
    fig.tight_layout()
    fig.savefig(p)
    plt.close(fig)
    saved.append(str(p))

    # 4. Stress-Test Paired Delta nDCG@5 with 95% Bootstrap CIs (seed 20261220)
    fig, ax = plt.subplots(figsize=(8.5, 4.6), dpi=150)
    sc_keys = ["noisy_ref", "rapid", "burst", "combined"]
    sc_labels = ["Noisy Ref", "Rapid (5-step)", "Burst Loss", "Combined"]
    sx = np.arange(len(sc_keys))
    gf_m = [stress_res["scenarios"][k]["gated_minus_frame"]["mean_diff"] for k in sc_keys]
    gf_lo = [gf_m[i] - stress_res["scenarios"][sc_keys[i]]["gated_minus_frame"]["ci_low"] for i in range(4)]
    gf_hi = [stress_res["scenarios"][sc_keys[i]]["gated_minus_frame"]["ci_high"] - gf_m[i] for i in range(4)]
    gs_m = [stress_res["scenarios"][k]["gated_minus_smooth"]["mean_diff"] for k in sc_keys]
    gs_lo = [gs_m[i] - stress_res["scenarios"][sc_keys[i]]["gated_minus_smooth"]["ci_low"] for i in range(4)]
    gs_hi = [stress_res["scenarios"][sc_keys[i]]["gated_minus_smooth"]["ci_high"] - gs_m[i] for i in range(4)]
    ax.axhline(0.0, color="#94a3b8", linewidth=1, linestyle="--")
    ax.bar(sx - 0.18, gf_m, 0.34, yerr=[gf_lo, gf_hi], capsize=4, label="Gated − Frame", color="#38bdf8")
    ax.bar(sx + 0.18, gs_m, 0.34, yerr=[gs_lo, gs_hi], capsize=4, label="Gated − Smooth", color="#f43f5e")
    ax.set_xticks(sx)
    ax.set_xticklabels(sc_labels)
    ax.set_ylabel("Δ nDCG@5 (95% Paired Bootstrap CI)")
    ax.set_title("Stress Test: Paired Utility Differences (SYNTHETIC · Seed 20261220)")
    ax.grid(axis="y", alpha=0.4)
    ax.legend()
    p = out_dir / "stress_test.png"
    fig.tight_layout()
    fig.savefig(p)
    plt.close(fig)
    saved.append(str(p))

    # 5. Synthetic Observation Confusion Matrix (Noisy condition)
    cm_data = main_res["confusion_matrices"]["noisy"]
    cm = np.asarray(cm_data["matrix"], dtype=np.float64)
    cm_norm = cm / np.maximum(cm.sum(axis=1, keepdims=True), 1.0)
    fig, ax = plt.subplots(figsize=(6.2, 5.2), dpi=150)
    im = ax.imshow(cm_norm, cmap="viridis", vmin=0, vmax=1)
    lbls = [s.capitalize() for s in cm_data["labels"]]
    ax.set_xticks(np.arange(len(lbls)))
    ax.set_yticks(np.arange(len(lbls)))
    ax.set_xticklabels(lbls)
    ax.set_yticklabels(lbls)
    ax.set_xlabel("Predicted Dominant Class (Synthetic Score)")
    ax.set_ylabel("Simulated Target Expression")
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(j, i, f"{cm_norm[i, j]*100:.1f}%\n({int(cm[i, j])})",
                    ha="center", va="center", color="white" if cm_norm[i, j] < 0.6 else "#0f172a", fontsize=7.5)
    fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04)
    ax.set_title("Synthetic Input Confusion Matrix — Noisy (NOT Real Camera)")
    p = out_dir / "confusion_matrix_noisy_synthetic.png"
    fig.tight_layout()
    fig.savefig(p)
    plt.close(fig)
    saved.append(str(p))

    # 6. Decision-step Latency chart (ranking stage only)
    fig, ax = plt.subplots(figsize=(7.5, 4.2), dpi=150)
    pols = ["history", "hard", "frame", "smooth", "gated"]
    p_labels = ["Pref-only", "Hard", "Frame", "Smooth", "Gated"]
    mean_lat = [main_res["conditions"]["noisy"][pol]["latency_mean_ms"] for pol in pols]
    p95_lat = [main_res["conditions"]["noisy"][pol]["latency_p95_ms"] for pol in pols]
    lx = np.arange(len(pols))
    ax.bar(lx - 0.18, mean_lat, 0.34, label="Mean (ms)", color="#10b981")
    ax.bar(lx + 0.18, p95_lat, 0.34, label="p95 (ms)", color="#8b5cf6")
    ax.set_xticks(lx)
    ax.set_xticklabels(p_labels)
    ax.set_ylabel("Ranking-Stage Latency (ms / step)")
    ax.set_title("Local Ranking-Stage Latency (Noisy · Excludes CV Inference)")
    ax.grid(axis="y", alpha=0.4)
    ax.legend()
    p = out_dir / "ranking_latency.png"
    fig.tight_layout()
    fig.savefig(p)
    plt.close(fig)
    saved.append(str(p))

    return saved
