import React from 'react';
import { motion } from 'framer-motion';

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export function PageTransition({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function EqualizerBars({ playing, color = '#0D7490' }: { playing: boolean; color?: string }) {
  const heights = playing ? [[4, 14, 7, 12, 4], [12, 5, 14, 6, 12], [6, 13, 4, 11, 6]] : [[4], [4], [4]];
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5 w-3.5 shrink-0" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full"
          style={{ backgroundColor: color }}
          animate={{ height: heights[i] }}
          transition={
            playing
              ? { duration: 0.85 + i * 0.14, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.2 }
          }
        />
      ))}
    </span>
  );
}

export function LivePulseDot({ active, color = '#16A34A' }: { active: boolean; color?: string }) {
  return (
    <span className="relative inline-flex h-2.5 w-2.5 shrink-0">
      {active && (
        <motion.span
          className="absolute inline-flex h-full w-full rounded-full opacity-60"
          style={{ backgroundColor: color }}
          animate={{ scale: [1, 1.9, 1], opacity: [0.65, 0, 0.65] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <span
        className="relative inline-flex rounded-full h-2.5 w-2.5"
        style={{ backgroundColor: active ? color : '#9CA3AF' }}
      />
    </span>
  );
}

export function ProbabilityBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-2 rounded-full bg-[#F1F3F5] overflow-hidden">
      <motion.div
        className="h-full rounded-full"
        style={{ backgroundColor: color }}
        initial={false}
        animate={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }}
        transition={{ duration: 0.32, ease: EASE_OUT }}
      />
    </div>
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="glass-card p-6 space-y-3" aria-busy="true" aria-label="Loading content">
      <div className="h-4 w-36 rounded-full shimmer-bg" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 w-full rounded-xl shimmer-bg" />
      ))}
    </div>
  );
}

interface EmptyStateCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyStateCard({ icon, title, description, action }: EmptyStateCardProps) {
  return (
    <div className="glass-card p-8 sm:p-10 text-center flex flex-col items-center gap-3">
      <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-[#F8F9FA] to-white border border-[#E5E7EB] flex items-center justify-center text-[#686B73] shadow-[0_4px_16px_-8px_rgba(18,19,23,0.12)]">
        {icon}
      </div>
      <div className="space-y-1 max-w-sm">
        <h3 className="text-[15px] font-semibold text-[#121317] tracking-[-0.015em]">{title}</h3>
        <p className="text-xs sm:text-sm text-[#45474D] leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
