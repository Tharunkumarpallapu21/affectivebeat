import React from 'react';

interface BrandMarkProps {
  showWordmark?: boolean;
  subtitle?: string;
}

/**
 * Bespoke AffectiveBeat geometric brand mark:
 * four organic rounded waveform bars inside a tight frame.
 */
export function BrandMark({ showWordmark = true, subtitle }: BrandMarkProps) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 30 30"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect
          x="0.75"
          y="0.75"
          width="28.5"
          height="28.5"
          rx="8.5"
          fill="var(--cta-bg)"
        />
        <rect x="7" y="13" width="2.6" height="4" rx="1.3" fill="var(--cta-ink)" opacity="0.7" />
        <rect x="11.5" y="9" width="2.6" height="12" rx="1.3" fill="var(--cta-ink)" />
        <rect x="16" y="7" width="2.6" height="16" rx="1.3" fill="var(--cta-ink)" />
        <rect x="20.5" y="11" width="2.6" height="8" rx="1.3" fill="var(--cta-ink)" opacity="0.82" />
      </svg>
      {showWordmark && (
        <span className="flex flex-col leading-tight">
          <span className="font-semibold text-[15px] tracking-[-0.025em] text-[var(--text-primary)]">
            AffectiveBeat
          </span>
          {subtitle && (
            <span className="text-[10px] text-[var(--text-muted)] tracking-[0.04em]">
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
