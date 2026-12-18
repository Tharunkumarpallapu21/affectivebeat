import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from '../components/BrandMark';
import { EASE_OUT } from '../components/MotionPrimitives';

export function AuthPage() {
  const { login, register, enterGuest } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') await login(email, password);
      else await register(email, username, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setBusy(true);
    try {
      await enterGuest();
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start guest session');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE_OUT }}
        className="w-full max-w-md space-y-5"
      >
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-[#45474D] hover:text-[#121317] transition-colors">
          <ArrowLeft className="w-4 h-4" strokeWidth={1.65} /> Back to home
        </Link>
        <div className="rounded-2xl bg-white border border-[#E5E7EB] p-8 space-y-6 shadow-[0_8px_30px_-16px_rgba(18,19,23,0.08)]">
          <div className="space-y-2">
            <BrandMark />
            <h1 className="text-2xl font-semibold tracking-[-0.028em] pt-2">
              {mode === 'login' ? 'Welcome back' : 'Create an account'}
            </h1>
            <p className="text-sm text-[#45474D] leading-relaxed">
              {mode === 'login'
                ? 'Pick up your playlists, favourites, and listening preferences.'
                : 'Your library stays private on this device. Delete it anytime.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-[#45474D] mb-1.5">Display Name</label>
                <input
                  className="input-light"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Your name"
                  required
                  minLength={2}
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#45474D] mb-1.5">Email</label>
              <input
                type="email"
                className="input-light"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#45474D] mb-1.5">Password</label>
              <input
                type="password"
                className="input-light"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                required
                minLength={6}
              />
            </div>
            {error && (
              <div className="p-3 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239] text-xs">
                {error}
              </div>
            )}
            <motion.button whileTap={{ scale: 0.98 }} type="submit" disabled={busy} className="btn-primary w-full py-3">
              {busy ? 'Please wait…' : mode === 'login' ? 'Log In' : 'Create Account'}
            </motion.button>
          </form>

          <div className="flex items-center justify-between text-xs pt-1 border-t border-[#E5E7EB]">
            <button
              type="button"
              onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}
              className="text-[#45474D] hover:text-[#121317] font-medium"
            >
              {mode === 'login' ? 'Need an account? Register' : 'Already have an account? Log In'}
            </button>
            <button
              type="button"
              onClick={handleGuest}
              disabled={busy}
              className="text-[#0D7490] hover:underline font-medium"
            >
              Continue as Guest
            </button>
          </div>

          <div className="flex items-start gap-2 text-[11px] text-[#686B73]">
            <ShieldCheck className="w-4 h-4 text-[#0D7490] shrink-0 mt-0.5" strokeWidth={1.65} />
            <span>On-device camera processing only. Zero facial images are ever stored.</span>
          </div>

          <div className="flex items-center justify-center gap-2.5 text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-hairline)]">
            <Link to="/privacy" className="hover:text-[var(--text-primary)] transition-colors">Privacy</Link>
            <span aria-hidden="true">·</span>
            <Link to="/terms" className="hover:text-[var(--text-primary)] transition-colors">Terms</Link>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
