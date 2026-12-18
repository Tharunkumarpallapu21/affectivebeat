import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useSession } from '../context/SessionContext';
import { ThemeToggle } from '../components/ThemeToggle';

export function SettingsPrivacyPage() {
  const { user, preferences, updateSettings, refreshPreferences, deleteAccount } = useAuth();
  const { params, setParams } = useSession();
  const navigate = useNavigate();
  const [username, setUsername] = useState(user?.username ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = async () => {
    await updateSettings({
      username: username.trim() || user?.username,
      pref_beta: params.beta,
      pref_tau: params.tau,
      pref_horizon: params.horizon,
      pref_lambda: params.lam,
      pref_eta: params.eta,
      pref_policy: params.policy,
    });
    setMsg('Settings and policy parameters saved.');
  };

  const handlePrefReset = async (genreId: number, val: number) => {
    await apiFetch('/api/auth/preferences', {
      method: 'PUT',
      body: JSON.stringify({ genre_id: genreId, initial_value: val, reset_learned: true }),
    });
    await refreshPreferences();
    setMsg('Updated genre baseline and reset learned preference.');
  };

  const handleDeleteAccount = async () => {
    await deleteAccount();
    navigate('/');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em]">Settings & Privacy</h1>
        <p className="text-sm text-[#45474D] mt-1">Tune recommendation policy parameters, review privacy guarantees, or delete your account.</p>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-[#ECF7F9] border border-[#BCE3EA] text-[#0D7490] text-xs font-medium">{msg}</div>
      )}

      {/* Appearance Theme Card */}
      <div className="glass-card p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold text-[15px]">Appearance</h2>
          <p className="text-xs text-[#686B73] mt-0.5">
            Dark mode is on by default. Switch between Dark and Light anytime.
          </p>
        </div>
        <ThemeToggle showLabel />
      </div>

      {/* Policy Sliders Card */}
      <div className="glass-card p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-[15px]">Filter & Ranking Hyperparameters</h2>
            <p className="text-xs text-[#686B73] mt-0.5">Persisted to your account profile across sessions.</p>
          </div>
          <motion.button whileTap={{ scale: 0.97 }} onClick={handleSave} className="btn-primary text-xs shrink-0">
            <Save className="w-3.5 h-3.5" strokeWidth={1.65} /> Save Settings
          </motion.button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-medium text-[#45474D] mb-1.5">Display Name</label>
            <input className="input-light max-w-sm" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          {[
            { label: 'Confidence Gate τ', key: 'tau' as const, min: 0, max: 1, step: 0.05, val: params.tau, fmt: (v: number) => v.toFixed(2) },
            { label: 'Temporal Smoothing β', key: 'beta' as const, min: 0, max: 1, step: 0.05, val: params.beta, fmt: (v: number) => v.toFixed(2) },
            { label: 'Age Expiry Horizon H', key: 'horizon' as const, min: 0, max: 12, step: 1, val: params.horizon, fmt: (v: number) => `${v} steps` },
            { label: 'Context Weight λ', key: 'lam' as const, min: 0, max: 1, step: 0.05, val: params.lam, fmt: (v: number) => v.toFixed(2) },
            { label: 'Feedback Learning Rate η', key: 'eta' as const, min: 0, max: 1, step: 0.05, val: params.eta, fmt: (v: number) => v.toFixed(2) },
          ].map((s) => (
            <div key={s.key} className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-4 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#121317]">{s.label}</span>
                <span className="font-mono tabular-nums text-[#0D7490] font-semibold">{s.fmt(s.val)}</span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={s.val}
                onChange={(e) => setParams((p) => ({ ...p, [s.key]: Number(e.target.value) }))}
                className="w-full cursor-pointer"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Genre Preference Baselines */}
      <div className="glass-card p-6 space-y-4">
        <h2 className="font-semibold text-[15px]">Genre Preference Baselines</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {preferences.map((p) => (
            <div key={p.genre_id} className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-3.5 space-y-2 text-xs">
              <div className="flex justify-between font-medium text-[#121317]">
                <span>{p.genre_name}</span>
                <span className="font-mono tabular-nums text-[#0D7490] font-semibold">{p.learned_value.toFixed(2)}</span>
              </div>
              <input type="range" min={0} max={1} step={0.05} value={p.initial_value} onChange={(e) => handlePrefReset(p.genre_id, Number(e.target.value))} className="w-full" />
            </div>
          ))}
        </div>
      </div>

      {/* Privacy & Limitations Notice */}
      <div className="surface-wash p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#0D7490] font-semibold text-[15px]">
          <ShieldCheck className="w-5 h-5" strokeWidth={1.65} /> Privacy Policy & Limitations Notice
        </div>
        <ul className="text-sm text-[#45474D] space-y-2 list-disc list-inside leading-relaxed">
          <li><strong className="text-[#121317]">Local-only camera processing:</strong> Webcam frames run strictly inside your browser via bundled neural weights and are never uploaded or saved.</li>
          <li><strong className="text-[#121317]">Camera off by default:</strong> Capture starts only after explicit consent and stops immediately on page exit.</li>
          <li><strong className="text-[#121317]">Limitation disclaimer:</strong> Facial expressions are imperfect contextual cues—not psychological diagnoses, medical guidance, or identity profiling.</li>
          <li><strong className="text-[#121317]">Excluded-class abstention:</strong> Expressions outside the 5 target classes (<span className="font-mono">fear</span>, <span className="font-mono">disgust</span>) trigger abstention instead of forced labeling.</li>
          <li><strong className="text-[#121317]">Owner-scoped audio files:</strong> Uploaded audio tracks are served exclusively to their authenticated owner and deleted automatically with your account.</li>
        </ul>
        <div className="flex items-center gap-3 pt-2 border-t border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
          <Link to="/privacy" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium transition-colors">Privacy Policy</Link>
          <span aria-hidden="true">·</span>
          <Link to="/terms" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium transition-colors">Terms of Service</Link>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="rounded-2xl bg-[#FFF1F2] border border-[#FECDD3] p-6 space-y-3">
        <div className="flex items-center gap-2 text-[#9F1239] font-semibold text-[15px]">
          <AlertTriangle className="w-4 h-4" strokeWidth={1.65} /> Delete Account & All Data
        </div>
        <p className="text-xs text-[#881337] leading-relaxed">
          Permanently deletes your account, preferences, playlists, listening history, telemetry logs, in-memory filter state, and uploaded audio files.
        </p>
        {!confirmDelete ? (
          <button onClick={() => setConfirmDelete(true)} className="btn-danger text-xs bg-white">
            <Trash2 className="w-4 h-4" strokeWidth={1.65} /> Delete My Account
          </button>
        ) : (
          <div className="flex items-center gap-3">
            <button onClick={handleDeleteAccount} className="rounded-full bg-[#9F1239] hover:bg-[#881337] text-white px-5 py-2 text-xs font-medium transition-colors">
              Confirm Permanent Deletion
            </button>
            <button onClick={() => setConfirmDelete(false)} className="btn-secondary text-xs">Cancel</button>
          </div>
        )}
      </div>
    </div>
  );
}
