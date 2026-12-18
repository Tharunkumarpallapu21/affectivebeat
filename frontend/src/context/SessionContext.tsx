import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { Expression, PolicyId, RecommendStepResponse } from '../types';
import { useAuth } from './AuthContext';

export interface PolicyParams {
  policy: PolicyId;
  beta: number;
  tau: number;
  horizon: number;
  lam: number;
  eta: number;
}

export interface TimelinePoint {
  step: number;
  rawMax: number | null;
  rawHappy: number | null;
  smoothHappy: number;
  rawDom: number | null;
  smoothDom: number;
  dominantExpr: Expression;
  age: number;
  latencyMs: number;
  isFallback: boolean;
  isOverride: boolean;
  top1Id: number | null;
  churned: boolean;
  ndcg: number | null;
}

interface SessionContextValue {
  params: PolicyParams;
  setParams: React.Dispatch<React.SetStateAction<PolicyParams>>;
  latest: RecommendStepResponse | null;
  hydrating: boolean;
  timeline: TimelinePoint[];
  manualOverride: Expression | null;
  manualPrefOnly: boolean;
  setManualOverride: (expr: Expression | null) => void;
  setManualPrefOnly: (val: boolean) => void;
  dominantMood: Expression;
  churnRate: number;
  fallbackRate: number;
  avgLatencyMs: number;
  runStep: (opts: {
    input_source: 'synthetic' | 'camera' | 'manual' | 'missing';
    probs?: Record<Expression, number> | null;
    available: boolean;
    abstain_reason?: string | null;
    simulated_target?: Expression | null;
    override_expression?: Expression | null;
    override_preference_only?: boolean;
  }) => Promise<RecommendStepResponse | null>;
  resetSession: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [params, setParams] = useState<PolicyParams>({
    policy: 'gated',
    beta: 0.35,
    tau: 0.5,
    horizon: 3,
    lam: 0.65,
    eta: 0.15,
  });
  const [latest, setLatest] = useState<RecommendStepResponse | null>(null);
  const [hydrating, setHydrating] = useState(false);
  const [timeline, setTimeline] = useState<TimelinePoint[]>([]);
  const [manualOverride, setManualOverride] = useState<Expression | null>(null);
  const [manualPrefOnly, setManualPrefOnly] = useState(false);

  // Sync persisted user defaults & latest recommendation log across page refreshes
  useEffect(() => {
    if (!user) {
      setLatest(null);
      setTimeline([]);
      return;
    }
    setParams({
      policy: (user.pref_policy as PolicyId) || 'gated',
      beta: user.pref_beta,
      tau: user.pref_tau,
      horizon: user.pref_horizon,
      lam: user.pref_lambda,
      eta: user.pref_eta,
    });
    setHydrating(true);
    apiFetch<{ has_latest: boolean; latest: RecommendStepResponse | null }>('/api/recommend/latest?session_key=live')
      .then((res) => {
        if (res.has_latest && res.latest) {
          setLatest(res.latest);
          if (res.latest.is_override) {
            if (res.latest.is_fallback) {
              setManualOverride(null);
              setManualPrefOnly(true);
            } else {
              const entries = Object.entries(res.latest.context_probs) as [Expression, number][];
              entries.sort((a, b) => b[1] - a[1]);
              if (entries[0] && entries[0][1] > 0.9) {
                setManualPrefOnly(false);
                setManualOverride(entries[0][0]);
              }
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => setHydrating(false));
  }, [user]);

  const runStep = useCallback(async (opts: {
    input_source: 'synthetic' | 'camera' | 'manual' | 'missing';
    probs?: Record<Expression, number> | null;
    available: boolean;
    abstain_reason?: string | null;
    simulated_target?: Expression | null;
    override_expression?: Expression | null;
    override_preference_only?: boolean;
  }) => {
    if (!user) return null;
    const ovExpr = opts.override_expression !== undefined ? opts.override_expression : manualOverride;
    const ovPref = opts.override_preference_only !== undefined ? opts.override_preference_only : manualPrefOnly;

    const res = await apiFetch<RecommendStepResponse>('/api/recommend/step', {
      method: 'POST',
      body: JSON.stringify({
        session_key: 'live',
        policy: params.policy,
        beta: params.beta,
        tau: params.tau,
        horizon: params.horizon,
        lam: params.lam,
        top_k: 5,
        input_source: opts.input_source,
        probs: opts.probs ?? null,
        available: opts.available,
        abstain_reason: opts.abstain_reason ?? null,
        override_expression: ovPref ? null : ovExpr,
        override_preference_only: ovPref,
        simulated_target: opts.simulated_target ?? null,
      }),
    });

    setLatest(res);
    setTimeline((prev) => {
      const top1Id = res.recommendations[0]?.song.id ?? null;
      const prevTop1 = prev.length > 0 ? prev[prev.length - 1].top1Id : null;
      const churned = prev.length > 0 && prevTop1 !== top1Id;
      const ctxEntries = Object.entries(res.context_probs) as [Expression, number][];
      ctxEntries.sort((a, b) => b[1] - a[1]);
      const domExpr = ctxEntries[0][0];
      const pt: TimelinePoint = {
        step: res.step_index,
        rawMax: res.max_confidence,
        rawHappy: res.raw_probs?.happy ?? null,
        smoothHappy: res.context_probs.happy,
        rawDom: res.raw_probs ? res.raw_probs[domExpr] : null,
        smoothDom: res.context_probs[domExpr],
        dominantExpr: domExpr,
        age: res.state_age,
        latencyMs: res.latency_ms,
        isFallback: res.is_fallback,
        isOverride: res.is_override,
        top1Id,
        churned,
        ndcg: res.oracle_ndcg5,
      };
      return [...prev.slice(-79), pt];
    });
    return res;
  }, [user, params, manualOverride, manualPrefOnly]);

  const resetSession = useCallback(async () => {
    if (user) {
      await apiFetch('/api/recommend/reset?session_key=live', { method: 'POST' }).catch(() => {});
    }
    setLatest(null);
    setTimeline([]);
    setManualOverride(null);
    setManualPrefOnly(false);
  }, [user]);

  const churnRate = timeline.length > 1
    ? (timeline.slice(1).filter((p) => p.churned).length / (timeline.length - 1)) * 100
    : 0;
  const fallbackRate = timeline.length > 0
    ? (timeline.filter((p) => p.isFallback).length / timeline.length) * 100
    : 0;
  const avgLatencyMs = timeline.length > 0
    ? timeline.reduce((acc, p) => acc + p.latencyMs, 0) / timeline.length
    : 0;

  const dominantMood: Expression = (() => {
    if (manualOverride && !manualPrefOnly) return manualOverride;
    if (!latest) return 'neutral';
    const entries = Object.entries(latest.context_probs) as [Expression, number][];
    entries.sort((a, b) => b[1] - a[1]);
    return entries[0]?.[0] ?? 'neutral';
  })();

  // Morph global calming mood palette smoothly across the app (800ms ease)
  useEffect(() => {
    document.documentElement.dataset.mood = dominantMood;
  }, [dominantMood]);

  return (
    <SessionContext.Provider
      value={{
        params,
        setParams,
        latest,
        hydrating,
        timeline,
        manualOverride,
        manualPrefOnly,
        setManualOverride,
        setManualPrefOnly,
        dominantMood,
        churnRate,
        fallbackRate,
        avgLatencyMs,
        runStep,
        resetSession,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
