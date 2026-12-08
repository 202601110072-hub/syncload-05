import { useRef } from 'react';
import { ArrowUpRight, Eye, X } from 'lucide-react';
import type { Course, Student, StudentLoadSummary } from '../../engine';
import { useDialogA11y } from '../../hooks/useDialogA11y';

interface StudentCurveModalProps {
  studentSummary: StudentLoadSummary | null;
  rawStudent: Student | null;
  courses: Course[];
  weeklyCapHours: number;
  dailyCapHours: number;
  previewBanner?: string | null;
  onClose: () => void;
  onOpenStudentView: (studentId: string) => void;
}

export function StudentCurveModal({
  studentSummary,
  rawStudent,
  courses,
  weeklyCapHours,
  dailyCapHours,
  previewBanner,
  onClose,
  onOpenStudentView,
}: StudentCurveModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(Boolean(studentSummary && rawStudent), onClose, panelRef);

  if (!studentSummary || !rawStudent) return null;

  const enrolledCourses = rawStudent.courseIds
    .map((id) => courses.find((c) => c.id === id))
    .filter((c): c is Course => Boolean(c));

  const maxH = Math.max(
    weeklyCapHours * 1.45,
    ...studentSummary.weeks.map((w) => w.hours),
  );
  const svgW = 640;
  const svgH = 216;
  const padL = 40;
  const padR = 16;
  const padT = 20;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const toX = (idx: number) =>
    padL + (idx / Math.max(1, studentSummary.weeks.length - 1)) * plotW;
  const toY = (hrs: number) => padT + plotH - (hrs / maxH) * plotH;

  const linePoints = studentSummary.weeks
    .map((w, i) => `${toX(i).toFixed(1)},${toY(w.hours).toFixed(1)}`)
    .join(' ');

  const areaPath = `M ${toX(0).toFixed(1)},${(padT + plotH).toFixed(1)} L ${studentSummary.weeks
    .map((w, i) => `${toX(i).toFixed(1)},${toY(w.hours).toFixed(1)}`)
    .join(' L ')} L ${toX(studentSummary.weeks.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const capY = toY(weeklyCapHours);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020617]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-curve-title"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="cwr-enter w-full max-w-2xl rounded-2xl border border-slate-700/70 bg-[#040917] p-6 shadow-[inset_0_1px_0_rgba(248,250,252,0.07),0_28px_72px_-20px_rgba(2,6,23,0.95)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800/75 pb-4">
          <div className="space-y-1">
            <p className="font-mono text-xs text-slate-400">
              {studentSummary.studentId} · {studentSummary.batch} · {studentSummary.electiveComboLabel}
            </p>
            <h2
              id="student-curve-title"
              className="text-xl font-semibold tracking-[-0.025em] text-slate-50"
            >
              {studentSummary.studentName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-100"
            aria-label="Close student load curve"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {previewBanner && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-200">
            <Eye className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
            <span>{previewBanner}</span>
          </div>
        )}

        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800/80 bg-[#070e20] p-3">
            <dt className="text-[11px] text-slate-400">Peak week</dt>
            <dd
              className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                studentSummary.peakWeeklyHours > weeklyCapHours
                  ? 'text-rose-400'
                  : 'text-emerald-400'
              }`}
            >
              {studentSummary.peakWeeklyHours.toFixed(1)}h{' '}
              <span className="text-xs font-normal text-slate-500">
                (W{studentSummary.peakWeekIndex})
              </span>
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-[#070e20] p-3">
            <dt className="text-[11px] text-slate-400">Overloaded wks</dt>
            <dd
              className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                studentSummary.overloadedWeeksCount > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {studentSummary.overloadedWeeksCount}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-[#070e20] p-3">
            <dt className="text-[11px] text-slate-400">Peak day</dt>
            <dd
              className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                studentSummary.peakDailyHours > dailyCapHours ? 'text-amber-400' : 'text-slate-100'
              }`}
            >
              {studentSummary.peakDailyHours.toFixed(1)}h
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-[#070e20] p-3">
            <dt className="text-[11px] text-slate-400">Excess hrs</dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
              {studentSummary.totalExcessWeeklyHours.toFixed(1)}h
            </dd>
          </div>
        </dl>

        {/* Crisp 16-week SVG load curve */}
        <div className="mt-5 rounded-xl border border-slate-800/80 bg-[#020617] p-3.5">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-auto w-full"
            role="img"
            aria-label={`16-week workload curve for ${studentSummary.studentName}`}
          >
            <defs>
              <linearGradient id="cwrAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {[0, 10, 20, 30, 40].map((tick) => {
              if (tick > maxH) return null;
              const y = toY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    stroke="#1e293b"
                    strokeOpacity="0.65"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Cap line */}
            <line
              x1={padL}
              x2={svgW - padR}
              y1={capY}
              y2={capY}
              stroke="#f43f5e"
              strokeOpacity="0.8"
              strokeWidth="1.4"
              strokeDasharray="5 4"
            />
            <text
              x={svgW - padR}
              y={capY - 6}
              textAnchor="end"
              fill="#fda4af"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {weeklyCapHours}h cap
            </text>

            <path d={areaPath} fill="url(#cwrAreaGrad)" />
            <polyline
              fill="none"
              stroke="#22d3ee"
              strokeWidth="2.2"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={linePoints}
            />

            {studentSummary.weeks.map((w, i) => {
              const cx = toX(i);
              const cy = toY(w.hours);
              const fill = w.overWeeklyCap
                ? '#f43f5e'
                : w.hours >= weeklyCapHours * 0.8
                  ? '#f59e0b'
                  : '#10b981';
              return (
                <g key={w.weekIndex}>
                  {w.overWeeklyCap && (
                    <circle cx={cx} cy={cy} r={8.5} fill="#f43f5e" fillOpacity="0.18" />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={w.overWeeklyCap ? 4.8 : 3.5}
                    fill={fill}
                    stroke="#020617"
                    strokeWidth="1.6"
                  >
                    <title>
                      Week {w.weekIndex}: {w.hours.toFixed(1)}h
                    </title>
                  </circle>
                  <text
                    x={cx}
                    y={svgH - 9}
                    textAnchor="middle"
                    fill={w.overWeeklyCap ? '#fda4af' : '#64748b'}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    W{w.weekIndex}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/75 pt-4">
          <p className="text-xs text-slate-400">
            Enrolled ({enrolledCourses.length}):{' '}
            <span className="font-mono text-slate-300">
              {enrolledCourses.map((c) => c.code).join(' · ')}
            </span>
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenStudentView(studentSummary.studentId);
            }}
            className="cwr-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold tracking-tight"
          >
            Open in Student View
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
