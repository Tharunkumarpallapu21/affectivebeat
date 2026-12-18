import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Camera, CameraOff, Loader2, ShieldCheck, Square } from 'lucide-react';
import { analyzeVideoFrame, isLocalVisionLoaded, loadLocalVisionModels, type LocalVisionResult } from '../lib/localVision';
import { useSession } from '../context/SessionContext';
import { LivePulseDot, ProbabilityBar } from '../components/MotionPrimitives';
import { EXPR_META, EXPRESSIONS } from '../types';

export function LiveCameraPage() {
  const { runStep, latest, params, manualOverride, manualPrefOnly, setManualOverride, setManualPrefOnly } = useSession();
  const [cameraOn, setCameraOn] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsReady, setModelsReady] = useState(isLocalVisionLoaded());
  const [consentChecked, setConsentChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<LocalVisionResult | null>(null);
  const [fps, setFps] = useState<number>(0);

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
    setFps(0);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const drawBoxes = (boxes: { x: number; y: number; w: number; h: number }[], label: string, color: string) => {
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
    ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
    boxes.forEach((b) => {
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      const pad = 7;
      const textWidth = ctx.measureText(label).width;
      const pillY = Math.max(24, b.y - 8);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(b.x, pillY - 18, textWidth + pad * 2, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, b.x + pad, pillY - 3);
    });
  };

  const processFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || busyRef.current) return;
    busyRef.current = true;
    const t0 = performance.now();
    try {
      const res = await analyzeVideoFrame(video);
      setLastResult(res);
      const elapsed = performance.now() - t0;
      setFps(elapsed > 0 ? Math.min(30, 1000 / Math.max(elapsed, 1)) : 0);

      const moodColor = res.rawLabel && res.rawLabel in EXPR_META
        ? EXPR_META[res.rawLabel as keyof typeof EXPR_META].color
        : '#64748B';
      const boxColor = res.status === 'ok' ? moodColor : res.status === 'multi_face' || res.status === 'low_light' ? '#B8934A' : '#64748B';
      const boxLabel =
        res.status === 'ok' && res.rawLabel
          ? `${res.rawLabel} · ${((res.maxConfidence ?? 0) * 100).toFixed(0)}%`
          : res.status === 'abstained_excluded' && res.rawLabel
          ? `abstained (${res.rawLabel})`
          : res.status.replace('_', ' ');
      drawBoxes(res.boxes, boxLabel, boxColor);

      await runStep({
        input_source: 'camera',
        probs: res.probs,
        available: res.available,
        abstain_reason: res.abstainReason,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Frame inference error');
    } finally {
      busyRef.current = false;
    }
  }, [runStep]);

  const startCamera = async () => {
    setError(null);
    if (!consentChecked) {
      setError('Please confirm consent before enabling your camera.');
      return;
    }
    try {
      setLoadingModels(true);
      await loadLocalVisionModels();
      setModelsReady(true);
      setLoadingModels(false);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
      intervalRef.current = window.setInterval(processFrame, 650);
    } catch (err) {
      setLoadingModels(false);
      const msg = err instanceof Error ? err.message : 'Camera permission denied or no camera available.';
      setError(
        msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')
          ? 'Camera permission denied. Enable webcam access in browser settings or use Manual Override below.'
          : msg,
      );
      stopCamera();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em]">Live Camera & Inference</h1>
          <p className="text-sm text-[#45474D] mt-1">
            Checks your expression right in the browser. Unclear faces or excluded moods (<span className="font-mono">fear</span>, <span className="font-mono">disgust</span>) simply pause updates.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full bg-[#F8F9FA] text-[#121317] border border-[#E5E7EB] px-3.5 py-1.5 text-xs font-medium shrink-0">
          <LivePulseDot active={cameraOn} color="#22C55E" />
          {cameraOn ? 'Camera on · Local only' : 'Camera off · Local only'}
        </div>
      </div>

      {/* Full-width Clean Camera Card */}
      <div className="glass-card p-5 sm:p-6 space-y-4">
        <div className="relative aspect-video max-h-[460px] w-full bg-[#F8F9FA] rounded-2xl overflow-hidden border border-[#E5E7EB] flex items-center justify-center">
          <video ref={videoRef} muted playsInline className={`w-full h-full object-cover ${cameraOn ? 'block' : 'hidden'}`} />
          <canvas ref={overlayRef} className="absolute inset-0 w-full h-full pointer-events-none" />
          {!cameraOn && (
            <div className="text-center space-y-2.5 p-6 text-[#686B73]">
              {loadingModels ? (
                <>
                  <Loader2 className="w-10 h-10 mx-auto text-[#0D7490] animate-spin" strokeWidth={1.65} />
                  <p className="text-sm font-medium text-[#121317]">Loading local neural models…</p>
                </>
              ) : (
                <>
                  <CameraOff className="w-11 h-11 mx-auto text-[#9CA3AF]" strokeWidth={1.4} />
                  <p className="text-sm font-semibold text-[#121317]">Camera is off</p>
                  <p className="text-xs max-w-md mx-auto leading-relaxed">
                    Frames stay 100% inside browser memory and are discarded immediately after each inference pass.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-[#45474D] cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="w-4 h-4 rounded border-[#D1D5DB] accent-[#121317]"
            />
            I consent to local, in-memory camera processing (zero image storage).
          </label>
          <div className="flex gap-2 shrink-0">
            {!cameraOn ? (
              <motion.button whileTap={{ scale: 0.98 }} disabled={loadingModels} onClick={startCamera} className="btn-primary">
                <Camera className="w-4 h-4" strokeWidth={1.65} /> Start Camera
              </motion.button>
            ) : (
              <motion.button whileTap={{ scale: 0.98 }} onClick={stopCamera} className="btn-danger">
                <Square className="w-4 h-4" strokeWidth={1.65} /> Stop Camera
              </motion.button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239] text-xs flex gap-2 items-start">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.65} />
            <span>{error}</span>
          </div>
        )}

        {lastResult?.abstainReason && (
          <div className="text-xs text-[#92400E] bg-[#FEF3C7] border border-[#FDE68A] rounded-xl p-3">
            {lastResult.abstainReason}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          {[
            { label: 'Status', val: !cameraOn ? 'off' : lastResult?.status.replace('_', ' ') ?? 'detecting' },
            { label: 'Faces', val: String(lastResult?.faceCount ?? 0) },
            { label: 'Brightness', val: lastResult ? String(lastResult.brightnessMean) : '—' },
            { label: 'State Age', val: `${latest?.state_age ?? 0} / ${params.horizon}` },
            { label: 'Inference / FPS', val: lastResult ? `${lastResult.inferenceMs.toFixed(0)}ms · ${fps.toFixed(1)}` : '—' },
          ].map((k) => (
            <div key={k.label} className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-3">
              <div className="text-[#686B73]">{k.label}</div>
              <div className="font-mono font-semibold text-[#121317] tabular-nums mt-0.5 truncate">{k.val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Bento Row: Probability Bars + Override */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 glass-card p-6 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-[15px]">Smoothed Context Vector q_t</h2>
            <span className="text-[11px] font-mono text-[#686B73]">
              {modelsReady ? 'Models ready' : 'Loads on Start'}
            </span>
          </div>
          {EXPRESSIONS.map((e) => {
            const rawVal = latest?.raw_probs?.[e] ?? null;
            const ctxVal = latest?.context_probs?.[e] ?? 0.2;
            return (
              <div key={e} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#121317]">{EXPR_META[e].label}</span>
                  <span className="font-mono tabular-nums text-[#686B73]">
                    raw {rawVal !== null ? `${Math.round(rawVal * 100)}%` : '—'} ·{' '}
                    <span className="font-semibold text-[#121317]">q {Math.round(ctxVal * 100)}%</span>
                  </span>
                </div>
                <ProbabilityBar value={ctxVal} color={EXPR_META[e].color} />
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-5 surface-wash p-6 space-y-4">
          <div>
            <h2 className="font-semibold text-[15px]">Manual Override</h2>
            <p className="text-xs text-[#45474D] mt-0.5">
              Immediately takes precedence over the camera filter.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {EXPRESSIONS.map((e) => {
              const active = manualOverride === e && !manualPrefOnly;
              return (
                <motion.button
                  key={e}
                  whileTap={{ scale: 0.96 }}
                  onClick={async () => {
                    setManualPrefOnly(false);
                    setManualOverride(e);
                    await runStep({ input_source: 'manual', available: false, override_expression: e, override_preference_only: false });
                  }}
                  className={`px-3.5 py-2 rounded-full text-xs font-medium border transition-colors ${
                    active ? 'text-white border-transparent' : 'bg-white border-[#E5E7EB] text-[#45474D] hover:text-[#121317]'
                  }`}
                  style={active ? { backgroundColor: EXPR_META[e].color } : undefined}
                >
                  {EXPR_META[e].label}
                </motion.button>
              );
            })}
            <button
              onClick={async () => {
                setManualOverride(null);
                setManualPrefOnly(true);
                await runStep({ input_source: 'manual', available: false, override_preference_only: true });
              }}
              className={`px-3.5 py-2 rounded-full text-xs font-medium border ${
                manualPrefOnly ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]' : 'bg-white border-[#E5E7EB] text-[#45474D]'
              }`}
            >
              Pref-only
            </button>
          </div>
          <button onClick={() => { setManualOverride(null); setManualPrefOnly(false); }} className="btn-secondary text-xs py-2 w-full">
            Resume Camera Filter
          </button>
          <div className="flex items-center gap-2 text-[11px] text-[#686B73]">
            <ShieldCheck className="w-4 h-4 text-[#0D7490] shrink-0" strokeWidth={1.65} />
            <span>Auto-stops immediately when navigating away from this page.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
