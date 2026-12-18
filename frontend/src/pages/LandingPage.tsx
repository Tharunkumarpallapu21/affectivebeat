import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Camera, Headphones, Palette, ShieldCheck, Sliders, Waves } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AlbumArt } from '../components/AlbumArt';
import { BrandMark } from '../components/BrandMark';
import { ThemeToggle } from '../components/ThemeToggle';
import { EASE_OUT } from '../components/MotionPrimitives';
import { EXPR_META, EXPRESSIONS, type Expression } from '../types';

const PREVIEW_TRACKS: Record<Expression, { title: string; subtitle: string; genre: string; bpm: number; seed: number }> = {
  happy: { title: 'Sunlit Horizon', subtitle: 'Warm sage-gold uplift', genre: 'Indie', bpm: 118, seed: 4 },
  sad: { title: 'Warm Mist Cadence', subtitle: 'Reflective mist-blue calm', genre: 'Ambient', bpm: 74, seed: 11 },
  angry: { title: 'Eucalyptus Stillness', subtitle: 'De-escalating cool balance', genre: 'Lo-Fi', bpm: 88, seed: 19 },
  neutral: { title: 'Cloud Slate Balance', subtitle: 'Steady focus equilibrium', genre: 'Ambient', bpm: 96, seed: 2 },
  surprised: { title: 'Lavender Drift', subtitle: 'Soft dynamic curiosity', genre: 'Electronic', bpm: 124, seed: 27 },
};

const WAVE_BARS = [0.28, 0.55, 0.42, 0.82, 0.64, 0.95, 0.52, 0.78, 0.36, 0.88, 0.6, 0.45, 0.74, 0.32, 0.62, 0.38];

export function LandingPage() {
  const { user, enterGuest } = useAuth();
  const navigate = useNavigate();
  const [previewMood, setPreviewMood] = useState<Expression>('happy');

  const handleStart = async () => {
    if (!user) await enterGuest();
    navigate('/dashboard');
  };

  const handleCamera = async () => {
    if (!user) await enterGuest();
    navigate('/camera');
  };

  const handleMoodPick = (m: Expression) => {
    setPreviewMood(m);
    document.documentElement.dataset.mood = m;
  };

  const meta = EXPR_META[previewMood];
  const track = PREVIEW_TRACKS[previewMood];

  return (
    <div className="min-h-screen bg-transparent text-[#121317] overflow-x-hidden">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6 sm:py-8 space-y-16 sm:space-y-24">
        {/* Minimal Header */}
        <header className="flex items-center justify-between gap-4">
          <BrandMark />
          <nav className="flex items-center gap-2">
            <Link to="/experiments" className="hidden sm:inline-flex text-xs font-medium text-[#45474D] hover:text-[#121317] px-3 py-2 transition-colors">
              Benchmarks
            </Link>
            <ThemeToggle />
            <Link to="/auth" className="btn-secondary text-xs py-2">
              Sign In
            </Link>
          </nav>
        </header>

        {/* Above-the-Fold Hero */}
        <section className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center min-h-[min(68vh,560px)] min-w-0">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: EASE_OUT }}
            className="lg:col-span-6 space-y-6 min-w-0"
          >
            <h1 className="text-[40px] sm:text-5xl lg:text-[58px] font-semibold tracking-[-0.032em] leading-[1.04] text-[#121317]">
              Music that adapts to how you feel.
            </h1>
            <p className="text-[#45474D] text-base sm:text-[17px] leading-relaxed max-w-lg">
              Reads your expression locally in your browser and plays calming music to match. No video saved, no cloud uploads.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <motion.button whileTap={{ scale: 0.98 }} onClick={handleStart} className="btn-primary px-7 py-3 text-[15px]">
                Start Listening <ArrowRight className="w-4 h-4" strokeWidth={1.65} />
              </motion.button>
              <motion.button whileTap={{ scale: 0.98 }} onClick={handleCamera} className="btn-secondary px-5 py-3 text-sm">
                <Camera className="w-4 h-4" strokeWidth={1.6} /> Open Live Camera
              </motion.button>
            </div>
          </motion.div>

          {/* Right Column: Interactive Live Preview Card */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, delay: 0.06, ease: EASE_OUT }}
            className="lg:col-span-6 min-w-0"
          >
            <div
              className="rounded-3xl bg-white/92 backdrop-blur-xl border p-5 sm:p-8 space-y-6 shadow-[0_24px_64px_-24px_rgba(18,19,23,0.12)] mood-transition overflow-hidden"
              style={{ borderColor: meta.border }}
            >
              {/* Bespoke gradient-mesh AlbumArt tile + live preview copy */}
              <div className="flex items-center gap-5">
                <AlbumArt
                  expression={previewMood}
                  genreName={track.genre}
                  seed={track.seed}
                  size="lg"
                  glow
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <span className={`inline-block text-[11px] px-2.5 py-0.5 rounded-full border font-medium mood-transition ${meta.bg}`}>
                    {meta.label} · {track.genre}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[#121317] truncate">
                    {track.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#45474D] truncate">
                    {track.subtitle} · <span className="font-mono tabular-nums">{track.bpm} BPM</span>
                  </p>
                </div>
              </div>

              {/* Gentle animated waveform bars (open, no nested box) */}
              <div className="h-14 py-2 flex items-center justify-between gap-1.5" aria-hidden="true">
                {WAVE_BARS.map((h, i) => (
                  <motion.span
                    key={`${previewMood}-${i}`}
                    className="flex-1 rounded-full max-w-[8px] mood-transition"
                    style={{ backgroundColor: meta.color }}
                    initial={{ height: `${Math.max(18, h * 40)}%` }}
                    animate={{
                      height: [
                        `${Math.max(18, h * 50)}%`,
                        `${Math.min(92, Math.max(26, h * 92))}%`,
                        `${Math.max(18, h * 44)}%`,
                      ],
                    }}
                    transition={{
                      duration: 1.5 + (i % 5) * 0.28,
                      repeat: Infinity,
                      ease: 'easeInOut',
                      delay: i * 0.05,
                    }}
                  />
                ))}
              </div>

              {/* 5 clickable calming mood pills */}
              <div className="space-y-3 pt-4 border-t border-[var(--border-hairline)]">
                <div className="eyebrow">Try a mood</div>
                <div className="flex flex-wrap gap-2">
                  {EXPRESSIONS.map((m) => {
                    const active = previewMood === m;
                    return (
                      <motion.button
                        key={m}
                        whileTap={{ scale: 0.96 }}
                        onClick={() => handleMoodPick(m)}
                        className={`px-3.5 py-2 rounded-full text-xs font-medium border transition-colors ${
                          active
                            ? 'text-white border-transparent shadow-sm'
                            : 'bg-white border-[#E5E7EB] text-[#45474D] hover:text-[#121317] hover:border-[#D1D5DB]'
                        }`}
                        style={active ? { backgroundColor: EXPR_META[m].color } : undefined}
                      >
                        {EXPR_META[m].label}
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Minimal 3-Column Hairline Trust Strip */}
        <section className="border-y border-[#E5E7EB] py-6 grid sm:grid-cols-3 gap-6">
          {[
            { icon: ShieldCheck, title: 'Private on-device vision', sub: 'Frames never leave your browser memory.' },
            { icon: Palette, title: 'Calming mood-reactive palette', sub: 'Low-arousal tokens shift gently with you.' },
            { icon: Headphones, title: 'Instant local & web playback', sub: 'Synthesized audio or your own files.' },
          ].map((item) => (
            <div key={item.title} className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-full bg-[#F8F9FA] border border-[#E5E7EB] flex items-center justify-center text-[#121317] shrink-0">
                <item.icon className="w-4 h-4" strokeWidth={1.6} />
              </div>
              <div>
                <div className="text-sm font-semibold text-[#121317]">{item.title}</div>
                <div className="text-xs text-[#686B73] mt-0.5">{item.sub}</div>
              </div>
            </div>
          ))}
        </section>

        {/* Clean 3-Step Visual Showcase: Detect -> Calm -> Play */}
        <section className="space-y-8 pb-10">
          <div className="max-w-lg space-y-1.5">
            <div className="text-xs font-mono uppercase tracking-wider text-[#686B73]">How it works</div>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em]">Detect. Calm. Play.</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-8 md:gap-10">
            {[
              {
                step: '01',
                icon: Camera,
                title: 'Detect',
                desc: 'Optional webcam check runs inside your browser. Unclear expressions or excluded classes simply pause updates.',
                mood: 'neutral' as Expression,
              },
              {
                step: '02',
                icon: Sliders,
                title: 'Calm',
                desc: 'Gentle temporal smoothing keeps playlists steady instead of jumping on brief expressions.',
                mood: 'angry' as Expression,
              },
              {
                step: '03',
                icon: Waves,
                title: 'Play',
                desc: 'Five calm picks with sleeve artwork, a live waveform, and simple thumbs-up feedback.',
                mood: 'happy' as Expression,
              },
            ].map((s, idx) => (
              <motion.div
                key={s.step}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.38, delay: idx * 0.08, ease: EASE_OUT }}
                className="pt-5 border-t border-[var(--border-hairline)] space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono tabular-nums text-xs font-semibold text-[#686B73]">{s.step}</span>
                  <div
                    className="h-9 w-9 rounded-full flex items-center justify-center border"
                    style={{
                      backgroundColor: EXPR_META[s.mood].wash,
                      borderColor: EXPR_META[s.mood].border,
                      color: EXPR_META[s.mood].color,
                    }}
                  >
                    <s.icon className="w-4 h-4" strokeWidth={1.6} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-semibold tracking-[-0.02em] text-[#121317]">{s.title}</h3>
                  <p className="text-sm text-[#45474D] leading-relaxed">{s.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        <footer className="border-t border-[#E5E7EB] pt-6 pb-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#686B73]">
          <span>AffectiveBeat — Facial expressions are gentle listening cues, never psychological diagnoses.</span>
          <div className="flex items-center gap-3">
            <Link to="/privacy" className="text-[#45474D] hover:text-[#121317] transition-colors">
              Privacy
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/terms" className="text-[#45474D] hover:text-[#121317] transition-colors">
              Terms
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/experiments" className="text-[#45474D] hover:text-[#121317] font-medium">
              View IEEE Benchmarks →
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
