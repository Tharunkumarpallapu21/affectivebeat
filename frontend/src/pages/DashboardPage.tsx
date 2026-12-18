import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Camera, CameraOff, Disc3, Loader2, Play, RotateCcw, Square } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { useSession } from '../context/SessionContext';
import { analyzeVideoFrame, loadLocalVisionModels, type LocalVisionResult } from '../lib/localVision';
import { AlbumArt } from '../components/AlbumArt';
import { EASE_OUT, EmptyStateCard, EqualizerBars, LivePulseDot, ProbabilityBar, SkeletonCard } from '../components/MotionPrimitives';
import { EXPR_META, EXPRESSIONS, type Expression } from '../types';

export function DashboardPage() {
  const { user, preferences } = useAuth();
  const { currentSong, isPlaying, playSong, togglePlay, autoQueueByMood, replaceUpcomingQueue } = usePlayer();
  const {
    params,
    latest,
    hydrating,
    dominantMood,
    manualOverride,
    manualPrefOnly,
    setManualOverride,
    setManualPrefOnly,
    runStep,
    resetSession,
  } = useSession();

  const [cameraOn, setCameraOn] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [cvResult, setCvResult] = useState<LocalVisionResult | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    const ctx = overlayRef.current?.getContext('2d');
    if (ctx && overlayRef.current) ctx.clearRect(0, 0, overlayRef.current.width, overlayRef.current.height);
    setCameraOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const drawBox = (boxes: { x: number; y: number; w: number; h: number }[], label: string, color: string) => {
    const canvas = overlayRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    boxes.forEach((b) => {
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      const tw = ctx.measureText(label).width;
      const py = Math.max(24, b.y - 8);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(b.x, py - 18, tw + 12, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, b.x + 6, py - 3);
    });
  };

  const stepFromCamera = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || busyRef.current) return;
    busyRef.current = true;
    try {
      const res = await analyzeVideoFrame(video);
      setCvResult(res);
      const color = res.status === 'ok' ? EXPR_META[dominantMood].color : res.status === 'low_light' || res.status === 'multi_face' ? '#D4AF6A' : '#94A3B8';
      const lbl = res.status === 'ok' && res.rawLabel ? `${res.rawLabel} · ${Math.round((res.maxConfidence ?? 0) * 100)}%` : res.status.replace('_', ' ');
      drawBox(res.boxes, lbl, color);
      const updated = await runStep({
        input_source: 'camera',
        probs: res.probs,
        available: res.available,
        abstain_reason: res.abstainReason,
      });
      if (autoQueueByMood && updated) {
        replaceUpcomingQueue(updated.recommendations.map((r) => r.song));
      }
    } catch (err) {
      setCamError(err instanceof Error ? err.message : 'Camera error.');
    } finally {
      busyRef.current = false;
    }
  }, [runStep, dominantMood, autoQueueByMood, replaceUpcomingQueue]);

  const startQuickCamera = async () => {
    setCamError(null);
    try {
      setLoadingModels(true);
      await loadLocalVisionModels();
      setLoadingModels(false);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
      intervalRef.current = window.setInterval(stepFromCamera, 800);
    } catch (err) {
      setLoadingModels(false);
      setCamError(err instanceof Error ? err.message : 'Camera access was blocked.');
      stopCamera();
    }
  };

  const selectMood = async (expr: Expression) => {
    setBusy(true);
    try {
      setManualPrefOnly(false);
      setManualOverride(expr);
      const res = await runStep({ input_source: 'manual', available: false, override_expression: expr, override_preference_only: false });
      if (autoQueueByMood && res) replaceUpcomingQueue(res.recommendations.map((r) => r.song));
    } finally {
      setBusy(false);
    }
  };

  const meta = EXPR_META[dominantMood];
  const totalRatings = preferences.reduce((a, p) => a + p.update_count, 0);

  return (
    <div className="space-y-8">
      {/* Editorial Header (open, zero box clutter) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 hairline-b">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-2 eyebrow">
              <LivePulseDot active={cameraOn} color={cameraOn ? '#22C55E' : meta.color} />
              {cameraOn ? 'Camera on · Local only' : `Listening · ${meta.label}`}
            </span>
            {latest?.is_fallback && (
              <span className="pill-amber">Fallback · age {latest.state_age}/{params.horizon}</span>
            )}
          </div>
          <h1 className="text-3xl sm:text-[34px] font-semibold tracking-[-0.03em]">
            Good evening, {user?.username}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Link to="/camera" className="btn-secondary text-xs py-2">
            <Camera className="w-3.5 h-3.5" strokeWidth={1.6} /> Full Camera
          </Link>
          <button onClick={resetSession} className="btn-secondary text-xs py-2">
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.6} /> Reset
          </button>
        </div>
      </div>

      {/* Asymmetric 7/5 Editorial Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 min-w-0 items-start">
        {/* LEFT (7 cols) — Mood Insight + Open Hairline Track List */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
          className="lg:col-span-7 space-y-8 min-w-0"
        >
          {/* Open Mood Switcher Strip */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="eyebrow">Current Mood</span>
              <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                age {latest?.state_age ?? 0}/{params.horizon}
              </span>
            </div>
            <p className="text-base sm:text-lg text-[var(--text-primary)] leading-snug max-w-xl">
              {meta.insight}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {EXPRESSIONS.map((e) => {
                const active = manualOverride === e && !manualPrefOnly;
                return (
                  <motion.button
                    key={e}
                    whileTap={{ scale: 0.96 }}
                    disabled={busy}
                    onClick={() => selectMood(e)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      active
                        ? 'text-[#0B0C10] border-transparent'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    style={active ? { backgroundColor: EXPR_META[e].color } : undefined}
                  >
                    {EXPR_META[e].label}
                  </motion.button>
                );
              })}
              <button
                disabled={busy}
                onClick={async () => {
                  setManualOverride(null);
                  setManualPrefOnly(false);
                  if (cameraOn) await stepFromCamera();
                }}
                className="px-3.5 py-1.5 rounded-full text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              >
                Auto
              </button>
            </div>
          </div>

          {/* Open Hairline-Divided Top-5 Track List (No Box-Inside-a-Box!) */}
          <div className="space-y-3 min-w-0">
            <div className="flex items-baseline justify-between gap-2 pb-2 hairline-b">
              <h2 className="text-lg font-semibold tracking-[-0.02em]">Up Next</h2>
              <Link to="/recommendations" className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap">
                See all picks →
              </Link>
            </div>

            {hydrating ? (
              <SkeletonCard rows={5} />
            ) : latest ? (
              <div className="divide-y divide-[var(--border-hairline)]">
                {latest.recommendations.map((item, idx) => {
                  const active = currentSong?.id === item.song.id;
                  const songMeta = EXPR_META[item.song.primary_expression];
                  return (
                    <motion.button
                      key={item.song.id}
                      layout="position"
                      whileTap={{ scale: 0.99 }}
                      onClick={() => (active ? togglePlay() : playSong(item.song, latest.recommendations.map((r) => r.song)))}
                      className="w-full text-left py-3.5 px-2 -mx-2 rounded-xl flex items-center gap-3.5 hover:bg-[var(--bg-wash)] transition-colors group"
                    >
                      <span className="w-4 shrink-0 text-center font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {idx + 1}
                      </span>
                      <AlbumArt
                        expression={item.song.primary_expression}
                        genreName={item.song.genre_name}
                        seed={item.song.catalog_index}
                        size="sm"
                      >
                        {active && isPlaying ? (
                          <EqualizerBars playing color="#121317" />
                        ) : (
                          <Play
                            className="w-3.5 h-3.5 fill-current ml-0.5 opacity-0 group-hover:opacity-90 transition-opacity"
                            style={{ color: '#121317' }}
                          />
                        )}
                      </AlbumArt>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {item.song.title}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                          {item.song.artist_name} · {item.song.genre_name}
                        </div>
                      </div>
                      <span
                        className="text-xs font-mono tabular-nums font-medium shrink-0"
                        style={{ color: songMeta.color }}
                      >
                        {item.score.toFixed(3)}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            ) : (
              <EmptyStateCard
                icon={<Disc3 className="w-6 h-6" strokeWidth={1.5} />}
                title="Nothing queued yet"
                description="Nothing queued yet. Pick a mood or play any track."
                action={
                  <motion.button whileTap={{ scale: 0.97 }} onClick={() => selectMood('happy')} className="btn-primary text-xs">
                    Start with Happy
                  </motion.button>
                }
              />
            )}
          </div>
        </motion.div>

        {/* RIGHT (5 cols) — Clean Camera Frame + Expression Readout */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.06, ease: EASE_OUT }}
          className="lg:col-span-5 space-y-6 min-w-0"
        >
          <div className="glass-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="eyebrow flex items-center gap-2">
                <LivePulseDot active={cameraOn} color="#22C55E" />
                {cameraOn ? 'Camera on · Local only' : 'Camera'}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                {totalRatings} ratings
              </span>
            </div>

            <div className="relative aspect-[4/3] rounded-xl bg-[var(--bg-wash)] overflow-hidden flex items-center justify-center">
              <video ref={videoRef} muted playsInline className={`w-full h-full object-cover ${cameraOn ? 'block' : 'hidden'}`} />
              <canvas ref={overlayRef} className="absolute inset-0 w-full h-full pointer-events-none" />
              {!cameraOn && (
                <div className="text-center p-4 space-y-1.5">
                  {loadingModels ? (
                    <Loader2 className="w-6 h-6 mx-auto animate-spin text-[var(--text-secondary)]" />
                  ) : (
                    <CameraOff className="w-6 h-6 mx-auto text-[var(--text-muted)]" strokeWidth={1.4} />
                  )}
                  <p className="text-xs text-[var(--text-muted)]">
                    {loadingModels ? 'Loading local weights…' : 'Camera off · stays on this device'}
                  </p>
                </div>
              )}
            </div>

            {camError && (
              <p className="text-xs text-[#fda4af]">{camError}</p>
            )}
            {cvResult?.abstainReason && (
              <p className="text-xs text-[var(--status-warn-ink)]">{cvResult.abstainReason}</p>
            )}

            {!cameraOn ? (
              <motion.button whileTap={{ scale: 0.98 }} disabled={loadingModels} onClick={startQuickCamera} className="btn-primary text-xs py-2.5 w-full">
                <Camera className="w-3.5 h-3.5" strokeWidth={1.6} /> Turn on camera
              </motion.button>
            ) : (
              <motion.button whileTap={{ scale: 0.98 }} onClick={stopCamera} className="btn-danger text-xs py-2.5 w-full">
                <Square className="w-3.5 h-3.5" strokeWidth={1.6} /> Stop camera
              </motion.button>
            )}
          </div>

          {/* Open Expression Readout (zero nested box) */}
          <div className="space-y-3.5 px-1">
            <div className="flex items-baseline justify-between pb-2 hairline-b">
              <span className="eyebrow">Expression Mix</span>
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                β={params.beta} · τ={params.tau}
              </span>
            </div>
            <div className="space-y-3">
              {EXPRESSIONS.map((e) => {
                const qVal = latest?.context_probs?.[e] ?? 0.2;
                return (
                  <div key={e} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)] flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: EXPR_META[e].color }} />
                        {EXPR_META[e].label}
                      </span>
                      <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                        {Math.round(qVal * 100)}%
                      </span>
                    </div>
                    <ProbabilityBar value={qVal} color={EXPR_META[e].color} />
                  </div>
                );
              })}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
