import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, RotateCcw, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useSession } from '../context/SessionContext';
import { useTheme } from '../context/ThemeContext';
import { EXPR_META } from '../types';

interface LogRow {
  id: number;
  step_index: number;
  policy: string;
  input_source: string;
  accepted: boolean;
  is_fallback: boolean;
  is_override: boolean;
  state_age: number;
  max_confidence: number | null;
  raw_probs: Record<string, number> | null;
  context_probs: Record<string, number>;
  latency_ms: number;
  reason: string;
  created_at: string;
}

export function AnalyticsPage() {
  const { latest, resetSession } = useSession();
  const { isDark } = useTheme();
  const [logs, setLogs] = useState<LogRow[]>([]);
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';
  const axisColor = isDark ? '#9CA3AF' : '#686B73';
  const tooltipStyle = {
    backgroundColor: isDark ? '#14161D' : '#FFFFFF',
    borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#E5E7EB',
    color: isDark ? '#F3F4F6' : '#121317',
    borderRadius: 12,
    fontSize: 12,
  };

  const loadLogs = () => {
    apiFetch<LogRow[]>('/api/recommend/logs?limit=150').then(setLogs).catch(() => {});
  };

  useEffect(() => {
    loadLogs();
  }, [latest]);

  const handleClear = async () => {
    await apiFetch('/api/recommend/logs', { method: 'DELETE' });
    await resetSession();
    setLogs([]);
  };

  const exportCsv = () => {
    const header = 'id,step,policy,input_source,accepted,is_fallback,is_override,state_age,max_confidence,latency_ms,created_at\n';
    const rows = logs.map((l) =>
      [l.id, l.step_index, l.policy, l.input_source, l.accepted, l.is_fallback, l.is_override, l.state_age, l.max_confidence ?? '', l.latency_ms, l.created_at].join(','),
    );
    const blob = new Blob([header + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `affectivebeat_telemetry_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const acceptedCount = logs.filter((l) => l.accepted).length;
  const fallbackCount = logs.filter((l) => l.is_fallback).length;
  const avgLat = logs.length > 0 ? logs.reduce((acc, l) => acc + l.latency_ms, 0) / logs.length : 0;
  const acceptRate = logs.length > 0 ? (acceptedCount / logs.length) * 100 : 0;

  const chartData = [...logs].reverse().slice(-50).map((l) => ({
    step: l.step_index,
    happy: l.context_probs?.happy ?? 0,
    sad: l.context_probs?.sad ?? 0,
    angry: l.context_probs?.angry ?? 0,
    neutral: l.context_probs?.neutral ?? 0,
    surprised: l.context_probs?.surprised ?? 0,
    rawMax: l.max_confidence,
    smoothDom: Math.max(...Object.values(l.context_probs ?? { n: 0 })),
    latencyMs: l.latency_ms,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 hairline-b">
        <div>
          <div className="eyebrow mb-1">Real Logs</div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">Session Telemetry</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Logged decisions from your camera and mood picks. No images saved.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={loadLogs} className="btn-secondary text-xs"><RotateCcw className="w-4 h-4" strokeWidth={1.65} /> Refresh</button>
          <button onClick={exportCsv} disabled={logs.length === 0} className="btn-secondary text-xs"><Download className="w-4 h-4" strokeWidth={1.65} /> CSV</button>
          {logs.length > 0 && (
            <button onClick={handleClear} className="btn-danger text-xs"><Trash2 className="w-4 h-4" strokeWidth={1.65} /> Clear</button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-wash p-5">
          <div className="text-xs text-[#686B73]">Total Decisions</div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-[#121317]">{logs.length}</div>
        </div>
        <div className="surface-wash p-5">
          <div className="text-xs text-[#686B73]">Acceptance Rate</div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-[#4F8A7C]">{acceptRate.toFixed(1)}%</div>
        </div>
        <div className="surface-wash p-5">
          <div className="text-xs text-[#686B73]">Rejections / Fallbacks</div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-[#92400E]">{fallbackCount}</div>
        </div>
        <div className="surface-wash p-5">
          <div className="text-xs text-[#686B73]">Avg Response Latency</div>
          <div className="text-2xl font-semibold font-mono tabular-nums mt-1 text-[#121317]">{logs.length > 0 ? `${avgLat.toFixed(1)} ms` : '—'}</div>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="glass-card p-12 text-center text-sm text-[#686B73]">
          No decisions logged yet. Use Live Camera or select a mood on the Dashboard to inspect real telemetry here.
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {/* Smoothed Mood Timeline (Area Chart) */}
          <div className="glass-card p-6 space-y-3 lg:col-span-2">
            <h2 className="font-semibold text-[15px]">Smoothed Mood Timeline</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="step" stroke={axisColor} fontSize={11} />
                  <YAxis domain={[0, 1]} stroke={axisColor} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend />
                  {(['happy', 'sad', 'angry', 'neutral', 'surprised'] as const).map((e) => (
                    <Area
                      key={e}
                      type="monotone"
                      dataKey={e}
                      name={EXPR_META[e].label}
                      stroke={EXPR_META[e].color}
                      fill={EXPR_META[e].color}
                      fillOpacity={0.14}
                      strokeWidth={1.8}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-card p-6 space-y-3">
            <h2 className="font-semibold text-[15px]">Raw Confidence vs. Smoothed Peak</h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="step" stroke={axisColor} fontSize={11} />
                  <YAxis domain={[0, 1]} stroke={axisColor} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend />
                  <Line type="monotone" dataKey="rawMax" name="Raw max(p_t)" stroke="#D4AF6A" dot={false} strokeDasharray="4 4" connectNulls={false} />
                  <Line type="monotone" dataKey="smoothDom" name="Smoothed max(q_t)" stroke="#38BDF8" strokeWidth={2.2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-card p-6 space-y-3">
            <h2 className="font-semibold text-[15px]">Decision Latency (ms)</h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData.slice(-25)}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="step" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="latencyMs" name="Latency (ms)" fill="#7DA4C9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
