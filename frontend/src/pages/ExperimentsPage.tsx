import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Play } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useTheme } from '../context/ThemeContext';
import { POLICY_META, type PolicyId } from '../types';

interface BenchmarksPayload {
  evidence_type: string;
  main_study: {
    seed: number;
    bootstrap_seed: number;
    conditions: Record<string, Record<PolicyId, { ndcg: number; match_pct: number; regret: number; churn_pct: number; fallback_pct: number; latency_mean_ms: number }>>;
    paired_gated_vs_frame: Record<string, { mean_diff: number; ci_low: number; ci_high: number; fallback_pct: number }>;
    recovery_delay: Record<string, Record<string, { mean_delay_steps: number; unrecovered: number }>>;
  };
  threshold_sensitivity: {
    seed: number;
    results: { tau: number; ndcg: number; match_pct: number; churn_pct: number; fallback_pct: number }[];
  };
  stress_test: {
    seed: number;
    bootstrap_seed: number;
    scenarios: Record<string, {
      label: string;
      policies: Record<string, { ndcg: number; churn_pct: number; fallback_pct: number }>;
      gated_minus_frame: { mean_diff: number; ci_low: number; ci_high: number };
      gated_minus_smooth: { mean_diff: number; ci_low: number; ci_high: number };
    }>;
  };
}

export function ExperimentsPage() {
  const { isDark } = useTheme();
  const [data, setData] = useState<BenchmarksPayload | null>(null);
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';
  const axisColor = isDark ? '#9CA3AF' : '#686B73';
  const tooltipStyle = {
    backgroundColor: isDark ? '#14161D' : '#FFFFFF',
    borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#E5E7EB',
    borderRadius: 12,
    fontSize: 12,
    color: isDark ? '#F3F4F6' : '#121317',
  };
  const [ablation, setAblation] = useState<Record<string, { ndcg: number; match_pct: number; churn_pct: number; fallback_pct: number }> | null>(null);
  const [ablTau, setAblTau] = useState(0.5);
  const [ablBeta, setAblBeta] = useState(0.35);
  const [ablCond, setAblCond] = useState('noisy');
  const [running, setRunning] = useState(false);

  useEffect(() => {
    apiFetch<BenchmarksPayload>('/api/experiments/summary').then(setData).catch(() => {});
  }, []);

  const runCustom = async () => {
    setRunning(true);
    try {
      const res = await apiFetch<{ policies: Record<string, { ndcg: number; match_pct: number; churn_pct: number; fallback_pct: number }> }>(
        `/api/experiments/run-custom?beta=${ablBeta}&tau=${ablTau}&condition=${ablCond}&n_sessions=20`,
        { method: 'POST' },
      );
      setAblation(res.policies);
    } finally {
      setRunning(false);
    }
  };

  if (!data) {
    return <div className="glass-card p-10 text-center text-[#686B73]">Loading IEEE benchmark results…</div>;
  }

  const conds = ['clean', 'noisy', 'missing'];
  const churnChart = conds.map((c) => ({
    condition: c.toUpperCase(),
    Frame: Number(data.main_study.conditions[c].frame.churn_pct.toFixed(2)),
    Smooth: Number(data.main_study.conditions[c].smooth.churn_pct.toFixed(2)),
    Gated: Number(data.main_study.conditions[c].gated.churn_pct.toFixed(2)),
  }));

  const stressChart = Object.entries(data.stress_test.scenarios).map(([key, sc]) => ({
    scenario: key,
    'Gated − Frame': Number(sc.gated_minus_frame.mean_diff.toFixed(3)),
    'Gated − Smooth': Number(sc.gated_minus_smooth.mean_diff.toFixed(3)),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 hairline-b">
        <div>
          <span className="pill-amber mb-2">SYNTHETIC SIMULATION · ISOLATED BENCHMARK</span>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">Experimental Comparison</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Reproduced IEEE Tables III–V, Fig. 2 churn chart, threshold sweep, and stress tests.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/experiments/artifacts/table3_main_summary.csv" className="btn-secondary text-xs">
            <Download className="w-3.5 h-3.5" strokeWidth={1.65} /> Table III CSV
          </a>
          <a href="/api/experiments/artifacts/all_benchmarks.json" className="btn-secondary text-xs">
            <Download className="w-3.5 h-3.5" strokeWidth={1.65} /> Full JSON
          </a>
        </div>
      </div>

      {/* Main charts */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="glass-card p-6 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-semibold text-[15px]">Figure 2 — Top-1 Churn %</h2>
            <span className="pill-amber">SEED {data.main_study.seed}</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={churnChart}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="condition" stroke={axisColor} fontSize={12} />
                <YAxis stroke={axisColor} fontSize={11} unit="%" />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend />
                <Bar dataKey="Frame" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Smooth" fill="#7DA4C9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Gated" fill="#68B09F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-6 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-semibold text-[15px]">Threshold Sensitivity (τ)</h2>
            <span className="pill-amber">SEED {data.threshold_sensitivity.seed}</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.threshold_sensitivity.results}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="tau" stroke={axisColor} fontSize={12} />
                <YAxis yAxisId="left" domain={[0.6, 1]} stroke="#68B09F" fontSize={11} />
                <YAxis yAxisId="right" orientation="right" stroke="#D4AF6A" fontSize={11} unit="%" />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend />
                <Line yAxisId="left" type="monotone" dataKey="ndcg" name="nDCG@5" stroke="#68B09F" strokeWidth={2.5} />
                <Line yAxisId="right" type="monotone" dataKey="churn_pct" name="Churn %" stroke="#7DA4C9" strokeWidth={2} />
                <Line yAxisId="right" type="monotone" dataKey="fallback_pct" name="Fallback %" stroke="#D4AF6A" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Table III */}
      <div className="glass-card p-6 space-y-3 overflow-x-auto">
        <h2 className="font-semibold text-[15px]">Table III — Main Study Ranking Summary</h2>
        <table className="w-full text-xs text-left">
          <thead className="text-[#686B73] border-b border-[#E5E7EB]">
            <tr>
              <th className="py-2 pr-3 font-medium">Condition</th>
              <th className="py-2 pr-3 font-medium">Policy</th>
              <th className="py-2 pr-3 font-medium">nDCG@5</th>
              <th className="py-2 pr-3 font-medium">Match %</th>
              <th className="py-2 pr-3 font-medium">Churn %</th>
              <th className="py-2 pr-3 font-medium">Fallback %</th>
              <th className="py-2 pr-3 font-medium">Regret</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] font-mono tabular-nums text-[#121317]">
            {conds.flatMap((c) =>
              (['history', 'hard', 'frame', 'smooth', 'gated'] as PolicyId[]).map((pol) => {
                const m = data.main_study.conditions[c][pol];
                return (
                  <tr key={`${c}-${pol}`} className={pol === 'gated' ? 'bg-[#4F8A7C]/5' : ''}>
                    <td className="py-2 pr-3 uppercase text-[#45474D]">{c}</td>
                    <td className="py-2 pr-3 font-sans font-semibold" style={{ color: POLICY_META[pol].color }}>{POLICY_META[pol].short}</td>
                    <td className="py-2 pr-3">{m.ndcg.toFixed(3)}</td>
                    <td className="py-2 pr-3">{m.match_pct.toFixed(1)}%</td>
                    <td className="py-2 pr-3">{m.churn_pct.toFixed(2)}%</td>
                    <td className="py-2 pr-3">{m.fallback_pct.toFixed(2)}%</td>
                    <td className="py-2 pr-3">{m.regret.toFixed(3)}</td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </div>

      {/* Tables IV & V + Stress Test */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="glass-card p-6 space-y-3 overflow-x-auto">
          <h2 className="font-semibold text-[15px]">Tables IV & V — Paired CIs & Recovery Delay</h2>
          <table className="w-full text-xs text-left">
            <thead className="text-[#686B73] border-b border-[#E5E7EB]">
              <tr>
                <th className="py-2 pr-3 font-medium">Condition</th>
                <th className="py-2 pr-3 font-medium">G−F Δ nDCG</th>
                <th className="py-2 pr-3 font-medium">95% CI</th>
                <th className="py-2 pr-3 font-medium">Delay (F/S/G)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] font-mono tabular-nums text-[#121317]">
              {conds.map((c) => {
                const p = data.main_study.paired_gated_vs_frame[c];
                const rd = data.main_study.recovery_delay[c];
                return (
                  <tr key={c}>
                    <td className="py-2.5 pr-3 uppercase text-[#45474D]">{c}</td>
                    <td className="py-2.5 pr-3 text-[#4F8A7C] font-semibold">+{p.mean_diff.toFixed(3)}</td>
                    <td className="py-2.5 pr-3">[{p.ci_low.toFixed(3)}, {p.ci_high.toFixed(3)}]</td>
                    <td className="py-2.5 pr-3">
                      {rd.frame.mean_delay_steps.toFixed(2)} / {rd.smooth.mean_delay_steps.toFixed(2)} / {rd.gated.mean_delay_steps.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="glass-card p-6 space-y-3">
          <div className="flex justify-between items-center">
            <h2 className="font-semibold text-[15px]">Stress Test Paired Δ nDCG@5</h2>
            <span className="pill-amber">SEED {data.stress_test.seed}</span>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stressChart}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="scenario" stroke={axisColor} fontSize={11} />
                <YAxis stroke={axisColor} fontSize={11} />
                <ReferenceLine y={0} stroke="#6B7280" strokeDasharray="4 4" />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend />
                <Bar dataKey="Gated − Frame" fill="#7DA4C9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Gated − Smooth" fill="#A5A3D4" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Ablation Sandbox */}
      <div className="surface-wash p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-[15px]">Interactive Ablation Sandbox</h2>
            <p className="text-xs text-[#45474D]">Test custom β and τ parameters across 20 synthetic sessions.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select className="input-light w-auto py-1.5 rounded-full" value={ablCond} onChange={(e) => setAblCond(e.target.value)}>
              <option value="clean">Clean</option>
              <option value="noisy">Noisy</option>
              <option value="missing">Missing</option>
            </select>
            <label className="flex items-center gap-1.5 font-mono tabular-nums">
              β={ablBeta.toFixed(2)}
              <input type="range" min={0.05} max={1} step={0.05} value={ablBeta} onChange={(e) => setAblBeta(Number(e.target.value))} className="w-20" />
            </label>
            <label className="flex items-center gap-1.5 font-mono tabular-nums">
              τ={ablTau.toFixed(2)}
              <input type="range" min={0} max={0.95} step={0.05} value={ablTau} onChange={(e) => setAblTau(Number(e.target.value))} className="w-20" />
            </label>
            <button onClick={runCustom} disabled={running} className="btn-primary text-xs py-2">
              <Play className="w-3.5 h-3.5" strokeWidth={1.65} /> {running ? 'Running…' : 'Run Ablation'}
            </button>
          </div>
        </div>
        {ablation && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
            {(['history', 'hard', 'frame', 'smooth', 'gated'] as PolicyId[]).map((pol) => (
              <div key={pol} className="rounded-xl bg-white border border-[#E5E7EB] p-3.5">
                <div className="font-sans font-semibold mb-1" style={{ color: POLICY_META[pol].color }}>{POLICY_META[pol].short}</div>
                <div>nDCG: {ablation[pol].ndcg.toFixed(3)}</div>
                <div>Churn: {ablation[pol].churn_pct.toFixed(1)}%</div>
                <div>FB: {ablation[pol].fallback_pct.toFixed(1)}%</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* PNG Figures */}
      <div className="glass-card p-6 space-y-4">
        <h2 className="font-semibold text-[15px]">Exported Publication Figures (PNG)</h2>
        <div className="grid md:grid-cols-2 gap-4">
          {[
            ['churn_comparison.png', 'Top-1 Churn Comparison'],
            ['ndcg_comparison.png', 'nDCG@5 Policy Comparison'],
            ['threshold_sensitivity.png', 'Threshold Sensitivity'],
            ['stress_test.png', 'Stress Test Bootstrap CIs'],
            ['confusion_matrix_noisy_synthetic.png', 'Confusion Matrix (Synthetic)'],
            ['ranking_latency.png', 'Ranking-Stage Latency'],
          ].map(([file, title]) => (
            <figure key={file} className="plot-frame rounded-xl overflow-hidden border border-[#E5E7EB] bg-white">
              <div className="bg-white p-2">
                <img src={`/api/experiments/artifacts/${file}`} alt={title} className="w-full h-auto rounded-lg" />
              </div>
              <figcaption className="px-3.5 py-2.5 text-xs flex justify-between text-[#45474D] bg-white border-t border-[#E5E7EB]">
                <span className="font-medium text-[#121317]">{title}</span>
                <a href={`/api/experiments/artifacts/${file}`} download className="text-[#0D7490] hover:underline font-medium">Download</a>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
}
