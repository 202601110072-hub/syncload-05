import type { ReactNode } from 'react';

interface EmptyRadarStateProps {
  title: string;
  description: string;
  tone?: 'emerald' | 'cyan' | 'neutral';
  action?: ReactNode;
  compact?: boolean;
}

/**
 * Refined architectural balance empty state with inline precision SVG geometry.
 */
export function EmptyRadarState({
  title,
  description,
  tone = 'emerald',
  action,
  compact = false,
}: EmptyRadarStateProps) {
  const strokeColor =
    tone === 'emerald'
      ? '#18B6A4'
      : tone === 'cyan'
        ? '#20C4E8'
        : '#64748b';

  return (
    <div
      className={`flex flex-1 flex-col items-center justify-center text-center ${
        compact ? 'gap-2.5 py-8 px-4' : 'gap-3.5 py-12 px-6'
      }`}
    >
      <svg
        width={compact ? 56 : 72}
        height={compact ? 56 : 72}
        viewBox="0 0 72 72"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="14"
          y="16"
          width="44"
          height="40"
          rx="10"
          stroke="rgba(148,163,184,0.18)"
          strokeWidth="1.25"
        />
        <line x1="25" y1="11" x2="25" y2="20" stroke="rgba(148,163,184,0.28)" strokeWidth="2" strokeLinecap="round" />
        <line x1="47" y1="11" x2="47" y2="20" stroke="rgba(148,163,184,0.28)" strokeWidth="2" strokeLinecap="round" />
        <line x1="22" y1="26" x2="50" y2="26" stroke="rgba(148,163,184,0.14)" strokeWidth="1" />
        <circle cx="36" cy="40" r="10" stroke={strokeColor} strokeOpacity="0.45" strokeWidth="1.35" />
        {tone === 'emerald' ? (
          <path
            d="M31.5 40.2L34.6 43.3L41 36.9"
            stroke="#18B6A4"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <circle cx="36" cy="40" r="2.75" fill={strokeColor} />
        )}
      </svg>
      <div className="space-y-1">
        <p className="text-sm font-semibold tracking-tight text-slate-50">{title}</p>
        <p className="mx-auto max-w-xs text-xs leading-relaxed text-slate-400">
          {description}
        </p>
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

/**
 * Polished skyline skeleton rendered briefly while the WebGL viewport initializes.
 */
export function SkylineViewportSkeleton({ label = 'Initializing 3D skyline...' }: { label?: string }) {
  const heights = [18, 34, 38, 28, 22, 74, 24, 42, 78, 18, 66, 30, 52, 20, 14, 46];
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between bg-[#070D1D] p-6"
    >
      <div className="flex items-center justify-between">
        <div className="cwr-skeleton h-7 w-56 rounded-lg" />
        <div className="cwr-skeleton h-7 w-32 rounded-lg" />
      </div>
      <div className="mx-auto flex h-44 w-full max-w-3xl items-end gap-2.5 px-4">
        {heights.map((h, i) => (
          <div
            key={i}
            className="cwr-skeleton flex-1 rounded-t-md border border-slate-800/70"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
      <div className="flex items-center justify-center">
        <span className="font-mono text-[11px] tracking-tight text-slate-500">
          {label}
        </span>
      </div>
    </div>
  );
}
