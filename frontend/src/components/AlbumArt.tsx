import React from 'react';
import { EXPR_META, type Expression } from '../types';

const GENRE_SECOND_TINT: Record<string, string> = {
  Pop: '#E8C5B8',
  'Lo-Fi': '#C9D1DA',
  Rock: '#A7C1BD',
  Ambient: '#BCD6DE',
  Electronic: '#C6C5DF',
  Indie: '#D9D6B8',
  'Local Audio': '#B7D4D8',
};

interface AlbumArtProps {
  expression: Expression;
  genreName: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  seed?: number;
  className?: string;
  glow?: boolean;
  children?: React.ReactNode;
}

const SIZE_MAP = {
  xs: 'h-9 w-9 rounded-lg',
  sm: 'h-11 w-11 rounded-xl',
  md: 'h-14 w-14 rounded-2xl',
  lg: 'h-28 w-28 rounded-2xl',
  xl: 'h-56 w-56 sm:h-64 sm:w-64 rounded-2xl',
};

export function AlbumArt({
  expression,
  genreName,
  size = 'sm',
  seed = 0,
  className = '',
  glow = false,
  children,
}: AlbumArtProps) {
  const base = EXPR_META[expression]?.color ?? '#94A3B8';
  const second = GENRE_SECOND_TINT[genreName] ?? '#CBD5E1';
  const angle = 115 + ((Math.abs(seed) * 37) % 90);
  const posX = 20 + ((Math.abs(seed) * 19) % 55);
  const posY = 20 + ((Math.abs(seed) * 29) % 55);

  return (
    <div
      className={`relative shrink-0 overflow-hidden ring-1 ring-inset ring-white/15 flex items-center justify-center mood-transition ${SIZE_MAP[size]} ${className}`}
      style={{
        backgroundImage: `
          radial-gradient(circle at ${posX}% ${posY}%, ${base}72 0%, transparent 62%),
          radial-gradient(circle at ${100 - posX}% ${100 - posY}%, ${second}CC 0%, transparent 65%),
          linear-gradient(${angle}deg, ${second}66 0%, ${base}33 52%, #E5E7EB 100%)
        `,
        boxShadow: glow
          ? `0 22px 58px -18px ${base}66, 0 2px 6px rgba(0,0,0,0.22)`
          : `0 8px 22px -12px ${base}55`,
      }}
      aria-hidden="true"
    >
      {/* Tactile paper sleeve sheen */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/[0.06] via-transparent to-white/35" />
      {children && <div className="relative z-10">{children}</div>}
    </div>
  );
}
