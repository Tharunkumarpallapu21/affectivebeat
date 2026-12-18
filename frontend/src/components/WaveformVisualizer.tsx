import React, { useEffect, useRef } from 'react';

interface WaveformVisualizerProps {
  playing: boolean;
  color: string;
  getWaveformData: () => Uint8Array | null;
  height?: number;
}

export function WaveformVisualizer({
  playing,
  color,
  getWaveformData,
  height = 84,
}: WaveformVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let phase = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.max(1, Math.round(rect.width * dpr));
        canvas.height = Math.max(1, Math.round(rect.height * dpr));
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const mid = h / 2;
      ctx.clearRect(0, 0, w, h);

      // Soft baseline
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = Math.max(1, dpr);
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(w, mid);
      ctx.stroke();

      const data = playing ? getWaveformData() : null;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2 * dpr;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();

      if (data && data.length > 0) {
        const slice = w / (data.length - 1);
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          const x = i * slice;
          const y = mid + v * (h * 0.42);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        // Graceful calming idle wave (or soft breathing wave for HTML5 tracks)
        phase += playing ? 0.08 : 0.025;
        const amp = playing ? h * 0.14 : h * 0.055;
        const steps = 90;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const env = Math.sin(t * Math.PI);
          const x = t * w;
          const y = mid + Math.sin(t * Math.PI * 5 + phase) * amp * env;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }

      ctx.stroke();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, color, getWaveformData]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height }}
      className="w-full rounded-xl bg-[#F8F9FA]/80 border border-[#E5E7EB] waveform-surface"
      aria-label="Audio waveform visualizer"
    />
  );
}
