import { useState } from 'react';
import { OctagonAlert } from 'lucide-react';
import { formatShortDate, type WeekAggregate } from '../../engine';

interface WorkloadDistributionChartProps {
  weeks: WeekAggregate[];
  beforeWeeks?: WeekAggregate[] | null;
  weeklyCapHours: number;
  selectedWeekIndex: number | null;
  onSelectWeek: (weekIndex: number) => void;
}

/**
 * 16-week cohort spread plot (Min → Median → P90 → Peak + Batch Avg)
 * proving visually why batch averages mask overloaded elective groups.
 */
export function WorkloadDistributionChart({
  weeks,
  beforeWeeks,
  weeklyCapHours,
  selectedWeekIndex,
  onSelectWeek,
}: WorkloadDistributionChartProps) {
  const [hoveredWeek, setHoveredWeek] = useState<number | null>(null);

  if (weeks.length === 0) return null;

  const maxH = Math.max(
    weeklyCapHours * 1.45,
    ...weeks.map((w) => w.peakStudentHours),
    ...(beforeWeeks?.map((w) => w.peakStudentHours) ?? [0]),
  );
  const niceMax = Math.ceil(maxH / 5) * 5;

  const svgW = 860;
  const svgH = 248;
  const padL = 44;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const stepX = plotW / weeks.length;

  const toX = (idx: number) => padL + stepX * (idx + 0.5);
  const toY = (hrs: number) =>
    padT + plotH - (Math.max(0, hrs) / Math.max(1, niceMax)) * plotH;

  const capY = toY(weeklyCapHours);
  const tickStep = niceMax <= 35 ? 5 : 10;
  const yTicks: number[] = [];
  for (let v = 0; v <= niceMax; v += tickStep) yTicks.push(v);

  const avgLine = weeks
    .map((w, i) => `${toX(i).toFixed(1)},${toY(w.batchAvgHours).toFixed(1)}`)
    .join(' ');

  const activeInfo =
    hoveredWeek !== null
      ? weeks[hoveredWeek - 1]
      : selectedWeekIndex !== null
        ? weeks[selectedWeekIndex - 1]
        : weeks.find((w) => w.isHiddenCrunch) ??
          [...weeks].sort((a, b) => b.peakStudentHours - a.peakStudentHours)[0];

  const hiddenCount = weeks.filter((w) => w.isHiddenCrunch).length;

  return (
    <section
      aria-label="Weekly cohort workload distribution"
      className="cwr-card rounded-2xl p-6"
    >
      <div className="flex flex-col gap-3 border-b border-slate-800/75 pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-[-0.02em] text-slate-50">
            Cohort Workload Spread (Min · Median · P90 · Peak)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Vertical stems span the lightest to heaviest student each week.
            {hiddenCount > 0 ? (
              <span className="ml-1.5 text-rose-300">
                {hiddenCount} hidden elective spike{hiddenCount === 1 ? '' : 's'} sit above cap while the batch average stays underneath.
              </span>
            ) : (
              ' No hidden elective spikes remain above the weekly cap.'
            )}
          </p>
        </div>

        {/* Distinct color-blind-safe shape legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rotate-45 bg-rose-400" aria-hidden="true" />
            Peak (&gt;cap)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-2 rounded-xs bg-cyan-400/35 ring-1 ring-cyan-400/60" aria-hidden="true" />
            Median–P90
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full border border-cyan-300 bg-[#020617]" aria-hidden="true" />
            Batch Avg
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3.5 border-t border-dashed border-rose-400" aria-hidden="true" />
            {weeklyCapHours}h cap
          </span>
        </div>
      </div>

      {/* Live readout strip for hovered/selected week */}
      {activeInfo && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/75 bg-[#040917] px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-cyan-300">
              W{String(activeInfo.weekIndex).padStart(2, '0')}
            </span>
            <span className="text-slate-400">
              {formatShortDate(activeInfo.startDate)} – {formatShortDate(activeInfo.endDate)}
            </span>
            {activeInfo.isHiddenCrunch && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-300">
                <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Hidden overload ({activeInfo.studentsOverCap} over cap)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums">
            <span className="text-slate-400">
              Min <strong className="text-slate-200">{activeInfo.minStudentHours.toFixed(1)}h</strong>
            </span>
            <span className="text-slate-400">
              Med <strong className="text-slate-200">{activeInfo.batchMedianHours.toFixed(1)}h</strong>
            </span>
            <span className="text-slate-400">
              Avg <strong className="text-cyan-300">{activeInfo.batchAvgHours.toFixed(1)}h</strong>
            </span>
            <span className="text-slate-400">
              P90 <strong className="text-slate-100">{activeInfo.p90Hours.toFixed(1)}h</strong>
            </span>
            <span className="text-slate-400">
              Peak{' '}
              <strong
                className={
                  activeInfo.peakStudentHours > weeklyCapHours
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                }
              >
                {activeInfo.peakStudentHours.toFixed(1)}h
              </strong>
            </span>
            <span className="text-slate-500">
              Spread {(activeInfo.peakStudentHours - activeInfo.minStudentHours).toFixed(1)}h
            </span>
          </div>
        </div>
      )}

      {/* Horizontally scrollable on narrow phones to prevent label collision */}
      <div className="mt-3 overflow-x-auto">
        <div className="min-w-[600px] rounded-xl border border-slate-800/80 bg-[#020617] p-3">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-auto w-full select-none"
            role="img"
            aria-label="16-week workload spread chart showing minimum, median, average, 90th percentile, and peak student hours per week"
          >
            {/* Horizontal grid ticks */}
            {yTicks.map((tick) => {
              const y = toY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    stroke="#1e293b"
                    strokeOpacity="0.6"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {tick}h
                  </text>
                </g>
              );
            })}

            {/* Hidden crunch subtle column wash */}
            {weeks.map((w, i) => {
              const isFocus =
                hoveredWeek === w.weekIndex || selectedWeekIndex === w.weekIndex;
              if (!w.isHiddenCrunch && !isFocus) return null;
              return (
                <rect
                  key={`bg-${w.weekIndex}`}
                  x={padL + stepX * i + 2}
                  y={padT}
                  width={Math.max(0, stepX - 4)}
                  height={plotH}
                  rx={4}
                  fill={isFocus ? '#22d3ee' : '#f43f5e'}
                  fillOpacity={isFocus ? 0.08 : 0.07}
                />
              );
            })}

            {/* Weekly cap reference line */}
            <line
              x1={padL}
              x2={svgW - padR}
              y1={capY}
              y2={capY}
              stroke="#f43f5e"
              strokeOpacity="0.8"
              strokeWidth="1.25"
              strokeDasharray="5 4"
            />
            <text
              x={svgW - padR}
              y={capY - 5}
              textAnchor="end"
              fill="#fda4af"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {weeklyCapHours}h cap
            </text>

            {/* Batch average trendline */}
            <polyline
              fill="none"
              stroke="#22d3ee"
              strokeOpacity="0.6"
              strokeWidth="1.6"
              strokeLinejoin="round"
              points={avgLine}
            />

            {/* Per-week whiskers, median→P90 box, and peak markers */}
            {weeks.map((w, i) => {
              const cx = toX(i);
              const yMin = toY(w.minStudentHours);
              const yMed = toY(w.batchMedianHours);
              const yAvg = toY(w.batchAvgHours);
              const yP90 = toY(w.p90Hours);
              const yPeak = toY(w.peakStudentHours);
              const over = w.peakStudentHours > weeklyCapHours + 1e-4;
              const warn = !over && w.peakStudentHours >= weeklyCapHours * 0.8;
              const peakColor = over ? '#f43f5e' : warn ? '#f59e0b' : '#10b981';

              const beforePeak = beforeWeeks?.[i]?.peakStudentHours;
              const showBeforeGhost =
                beforePeak !== undefined && Math.abs(beforePeak - w.peakStudentHours) >= 0.3;

              const boxTop = Math.min(yP90, yMed);
              const boxH = Math.max(3, Math.abs(yMed - yP90));

              return (
                <g
                  key={w.weekIndex}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect Week ${w.weekIndex}: min ${w.minStudentHours.toFixed(1)}h, median ${w.batchMedianHours.toFixed(1)}h, avg ${w.batchAvgHours.toFixed(1)}h, P90 ${w.p90Hours.toFixed(1)}h, peak ${w.peakStudentHours.toFixed(1)}h`}
                  className="cursor-pointer outline-none"
                  onMouseEnter={() => setHoveredWeek(w.weekIndex)}
                  onMouseLeave={() => setHoveredWeek(null)}
                  onFocus={() => setHoveredWeek(w.weekIndex)}
                  onBlur={() => setHoveredWeek(null)}
                  onClick={() => onSelectWeek(w.weekIndex)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectWeek(w.weekIndex);
                    }
                  }}
                >
                  {/* Transparent hit column */}
                  <rect
                    x={padL + stepX * i}
                    y={padT}
                    width={stepX}
                    height={plotH + padB}
                    fill="transparent"
                  />

                  {/* Before-flatten ghost peak marker */}
                  {showBeforeGhost && beforePeak !== undefined && (
                    <g opacity="0.55">
                      <line
                        x1={cx}
                        x2={cx}
                        y1={toY(beforePeak)}
                        y2={yPeak}
                        stroke="#fda4af"
                        strokeDasharray="2 2"
                        strokeWidth="1.1"
                      />
                      <circle
                        cx={cx}
                        cy={toY(beforePeak)}
                        r={3}
                        fill="none"
                        stroke="#fda4af"
                        strokeWidth="1.2"
                      />
                    </g>
                  )}

                  {/* Full min-to-peak whisker */}
                  <line
                    x1={cx}
                    x2={cx}
                    y1={yMin}
                    y2={yPeak}
                    stroke={over ? '#f43f5e' : '#475569'}
                    strokeOpacity={over ? 0.65 : 0.85}
                    strokeWidth="1.5"
                  />

                  {/* Min horizontal cap */}
                  <line
                    x1={cx - 5}
                    x2={cx + 5}
                    y1={yMin}
                    y2={yMin}
                    stroke="#64748b"
                    strokeWidth="1.4"
                  />

                  {/* Median to P90 band */}
                  <rect
                    x={cx - 7}
                    y={boxTop}
                    width={14}
                    height={boxH}
                    rx={2.5}
                    fill={over ? '#f43f5e' : '#22d3ee'}
                    fillOpacity={over ? 0.22 : 0.24}
                    stroke={over ? '#fb7185' : '#22d3ee'}
                    strokeOpacity="0.65"
                    strokeWidth="1"
                  />

                  {/* Median horizontal bar */}
                  <line
                    x1={cx - 8}
                    x2={cx + 8}
                    y1={yMed}
                    y2={yMed}
                    stroke="#e2e8f0"
                    strokeWidth="1.6"
                  />

                  {/* Batch average dot */}
                  <circle
                    cx={cx}
                    cy={yAvg}
                    r={3.2}
                    fill="#020617"
                    stroke="#22d3ee"
                    strokeWidth="1.7"
                  />

                  {/* Peak diamond marker */}
                  <polygon
                    points={`${cx},${yPeak - 4.8} ${cx + 4.8},${yPeak} ${cx},${yPeak + 4.8} ${cx - 4.8},${yPeak}`}
                    fill={peakColor}
                    stroke="#020617"
                    strokeWidth="1.2"
                  />

                  {/* Week label */}
                  <text
                    x={cx}
                    y={svgH - 12}
                    textAnchor="middle"
                    fill={
                      selectedWeekIndex === w.weekIndex || hoveredWeek === w.weekIndex
                        ? '#67e8f9'
                        : w.isHiddenCrunch
                          ? '#fda4af'
                          : '#64748b'
                    }
                    fontSize="10"
                    fontWeight={w.isHiddenCrunch || selectedWeekIndex === w.weekIndex ? 600 : 400}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    W{w.weekIndex}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </section>
  );
}
