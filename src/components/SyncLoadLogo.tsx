import { BRAND } from '../config/brand';

export interface SyncLoadMarkProps {
  size?: number;
  surface?: 'dark' | 'light' | 'badge';
  className?: string;
}

/**
 * SyncLoad geometric brand mark — "The Intelligent Balanced Calendar".
 * Combines a rounded calendar frame, two integrated clockwise synchronization
 * arc arrows, three balanced horizontal workload bars, and an optimization checkmark.
 */
export function SyncLoadMark({
  size = 28,
  surface = 'dark',
  className = '',
}: SyncLoadMarkProps) {
  const isLight = surface === 'light';
  const isBadge = surface === 'badge';

  const primaryInk = isLight ? BRAND.colors.midnightNavy : BRAND.colors.white;
  const cyanInk = BRAND.colors.electricCyan;
  const tealInk = BRAND.colors.teal;
  const ruleOpacity = isLight ? 0.2 : 0.28;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      {isBadge && (
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="14"
          fill={BRAND.colors.midnightNavy}
        />
      )}

      {/* Calendar binding pins */}
      <rect x="20.5" y="9.5" width="4" height="10" rx="2" fill={primaryInk} />
      <rect x="39.5" y="9.5" width="4" height="10" rx="2" fill={primaryInk} />

      {/* Top calendar structure integrated with right clockwise sync arrow */}
      <path
        d="M12 22A7 7 0 0 1 19 15H45A7 7 0 0 1 52 22V38"
        stroke={primaryInk}
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M48.4 34.4L52 38.6L55.6 34.4"
        stroke={primaryInk}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Bottom calendar structure integrated with left clockwise sync arrow */}
      <path
        d="M52 46A7 7 0 0 1 45 53H19A7 7 0 0 1 12 46V30"
        stroke={cyanInk}
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.4 33.6L12 29.4L15.6 33.6"
        stroke={cyanInk}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Subtle calendar header divider */}
      <line
        x1="19.5"
        y1="23.5"
        x2="44.5"
        y2="23.5"
        stroke={primaryInk}
        strokeOpacity={ruleOpacity}
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Three balanced horizontal workload bars */}
      <rect
        x="19.5"
        y="29.8"
        width="25"
        height="3.4"
        rx="1.7"
        fill={primaryInk}
        fillOpacity={isLight ? 0.9 : 0.92}
      />
      <rect
        x="19.5"
        y="36.3"
        width="15.5"
        height="3.4"
        rx="1.7"
        fill={cyanInk}
      />
      <rect
        x="19.5"
        y="42.8"
        width="14"
        height="3.4"
        rx="1.7"
        fill={tealInk}
      />

      {/* Optimization checkmark aligned to bars 2 & 3 */}
      <path
        d="M37.2 41.8L39.8 44.5L44.6 38.4"
        stroke={tealInk}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface SyncLoadLogoProps {
  variant?: 'icon' | 'compact' | 'lockup';
  surface?: 'dark' | 'light';
  markSurface?: 'dark' | 'light' | 'badge';
  showSubtitle?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 26, title: 'text-[15px]', sub: 'text-[8.5px] tracking-[0.14em]', gap: 'gap-2.5' },
  md: { icon: 30, title: 'text-[17px]', sub: 'text-[9px] tracking-[0.14em]', gap: 'gap-2.5' },
  lg: { icon: 42, title: 'text-[23px]', sub: 'text-[10px] tracking-[0.15em]', gap: 'gap-3.5' },
} as const;

/**
 * Reusable SyncLoad logo component supporting standalone icon, single-line header
 * lockup, and full horizontal lockup with optional subtitle.
 */
export function SyncLoadLogo({
  variant = 'compact',
  surface = 'dark',
  markSurface,
  showSubtitle = false,
  size = 'md',
  className = '',
}: SyncLoadLogoProps) {
  const dims = SIZE_MAP[size];
  const resolvedMarkSurface = markSurface ?? surface;

  if (variant === 'icon') {
    return (
      <SyncLoadMark
        size={dims.icon}
        surface={resolvedMarkSurface}
        className={className}
      />
    );
  }

  const isLight = surface === 'light';
  const showSub = showSubtitle || variant === 'lockup';

  return (
    <span
      className={`inline-flex shrink-0 items-center ${dims.gap} whitespace-nowrap select-none ${className}`.trim()}
    >
      <SyncLoadMark size={dims.icon} surface={resolvedMarkSurface} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display ${dims.title} tracking-[-0.03em] leading-none`}
        >
          <span
            className={`font-bold ${
              isLight ? 'text-[#101B35]' : 'text-white'
            }`}
          >
            Sync
          </span>
          <span
            className={`font-semibold ${
              isLight ? 'text-[#0E7490]' : 'text-[#20C4E8]'
            }`}
          >
            Load
          </span>
        </span>
        {showSub && (
          <span
            className={`mt-1 font-medium uppercase leading-none ${dims.sub} ${
              isLight ? 'text-[#101B35]/65' : 'text-slate-400'
            }`}
          >
            {BRAND.wordmarkSubLabel}
          </span>
        )}
      </span>
    </span>
  );
}
