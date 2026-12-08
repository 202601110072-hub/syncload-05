import { Fragment, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  OctagonAlert,
} from 'lucide-react';
import {
  formatShortDate,
  type ElectiveClusterSummary,
  type StudentLoadSummary,
  type WeekAggregate,
} from '../../engine';
import type { HodSceneTab, SkylineMetricMode } from '../../store/useRadarStore';

interface Heatmap2DViewProps {
  mode: HodSceneTab;
  weeks: WeekAggregate[];
  beforeWeeks?: WeekAggregate[] | null;
  clusters: ElectiveClusterSummary[];
  students: StudentLoadSummary[];
  weeklyCapHours: number;
  metricMode: SkylineMetricMode;
  selectedWeekIndex: number | null;
  onMetricModeChange: (mode: SkylineMetricMode) => void;
  onSelectWeek: (weekIndex: number) => void;
  onSelectStudent: (studentId: string) => void;
}

type SortKey =
  | 'weekIndex'
  | 'peakStudentHours'
  | 'batchAvgHours'
  | 'studentsOverCap'
  | 'totalExcessHours';

export function Heatmap2DView({
  mode,
  weeks,
  beforeWeeks,
  clusters,
  students,
  weeklyCapHours,
  metricMode,
  selectedWeekIndex,
  onMetricModeChange,
  onSelectWeek,
  onSelectStudent,
}: Heatmap2DViewProps) {
  const [sortKey, setSortKey] = useState<SortKey>('weekIndex');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [expandedCombo, setExpandedCombo] = useState<string | null>('EL-ML+OE-FIN');

  const sortedWeeks = useMemo(() => {
    const copy = [...weeks];
    copy.sort((a, b) => {
      const diff = a[sortKey] - b[sortKey];
      return sortAsc ? diff : -diff;
    });
    return copy;
  }, [weeks, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(key === 'weekIndex');
    }
  };

  const studentById = useMemo(
    () => new Map(students.map((s) => [s.studentId, s])),
    [students],
  );

  const membersByCombo = useMemo(() => {
    const map = new Map<string, StudentLoadSummary[]>();
    for (const s of students) {
      let arr = map.get(s.electiveComboKey);
      if (!arr) {
        arr = [];
        map.set(s.electiveComboKey, arr);
      }
      arr.push(s);
    }
    return map;
  }, [students]);

  const clusterWeekPeak = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const cl of clusters) {
      const arr = new Array<number>(weeks.length).fill(0);
      for (const sid of cl.studentIds) {
        const st = studentById.get(sid);
        if (!st) continue;
        for (let w = 0; w < weeks.length; w++) {
          const hrs = st.weeks[w]?.hours ?? 0;
          if (hrs > arr[w]) arr[w] = hrs;
        }
      }
      map.set(cl.comboKey, arr);
    }
    return map;
  }, [clusters, studentById, weeks.length]);

  if (mode === 'constellation') {
    return (
      <div className="cwr-card rounded-2xl p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold tracking-[-0.02em] text-slate-50">
              Elective Track × Week Heatmap
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Peak weekly hours per elective pairing. Cross-hatch cells exceed {weeklyCapHours}h. Click any pairing to reveal students.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-medium text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="pattern-safe inline-block h-3 w-4 rounded-sm border border-emerald-500/45" aria-hidden="true" />
              Healthy
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="pattern-warn inline-block h-3 w-4 rounded-sm border border-amber-500/50" aria-hidden="true" />
              80–100%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="pattern-danger inline-block h-3 w-4 rounded-sm border border-rose-500/60" aria-hidden="true" />
              Over cap
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 text-[11px] text-slate-400">
                <th className="min-w-[210px] py-2.5 pr-3 font-medium">Elective Combination</th>
                <th className="w-12 px-2 py-2.5 text-right font-medium">Size</th>
                {weeks.map((w) => (
                  <th key={w.weekIndex} className="w-10 px-0.5 py-2.5 text-center font-mono font-medium">
                    <button
                      type="button"
                      onClick={() => onSelectWeek(w.weekIndex)}
                      className="transition-colors hover:text-cyan-300"
                    >
                      W{String(w.weekIndex).padStart(2, '0')}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {clusters.map((cl) => {
                const rowVals = clusterWeekPeak.get(cl.comboKey) ?? [];
                const isOpen = expandedCombo === cl.comboKey;
                const members = membersByCombo.get(cl.comboKey) ?? [];
                return (
                  <Fragment key={cl.comboKey}>
                    <tr className="transition-colors hover:bg-slate-800/25">
                      <td className="py-1.5 pr-3">
                        <button
                          type="button"
                          onClick={() => setExpandedCombo(isOpen ? null : cl.comboKey)}
                          className="flex w-full items-center gap-2 py-1.5 text-left transition-colors hover:text-cyan-300"
                          aria-expanded={isOpen}
                        >
                          {cl.isHiddenRiskGroup ? (
                            <OctagonAlert className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-label="Hidden risk group" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400/75" aria-hidden="true" />
                          )}
                          <span className="truncate font-medium text-slate-200">{cl.label}</span>
                        </button>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-400">
                        {cl.studentCount}
                      </td>
                      {rowVals.map((val, wIdx) => {
                        const over = val > weeklyCapHours + 1e-4;
                        const warn = !over && val >= weeklyCapHours * 0.8;
                        const pattern = over
                          ? 'pattern-danger border-rose-500/55 text-rose-100 font-semibold'
                          : warn
                            ? 'pattern-warn border-amber-500/45 text-amber-100'
                            : val > 0.2
                              ? 'pattern-safe border-emerald-500/25 text-slate-200'
                              : 'bg-[#040917] border-slate-800/60 text-slate-600';
                        return (
                          <td key={wIdx} className="p-0.5 text-center">
                            <button
                              type="button"
                              onClick={() => onSelectWeek(wIdx + 1)}
                              className={`w-full rounded-md border py-1.5 text-center font-mono text-[11px] tabular-nums transition-all duration-150 hover:border-cyan-400 ${pattern}`}
                              title={`${cl.label} · Week ${wIdx + 1}: ${val.toFixed(1)}h peak`}
                            >
                              {val > 0.1 ? Math.round(val) : '·'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={2 + weeks.length} className="bg-[#040917] px-4 py-3">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                            <span className="text-slate-400">Enrolled students:</span>
                            {members.map((m) => (
                              <button
                                key={m.studentId}
                                type="button"
                                onClick={() => onSelectStudent(m.studentId)}
                                className="inline-flex items-center gap-1.5 font-medium text-slate-200 underline-offset-4 transition-colors hover:text-cyan-300 hover:underline"
                              >
                                <span>{m.studentName}</span>
                                <span
                                  className={`font-mono text-[11px] tabular-nums ${
                                    m.isOverloadedAnyWeek ? 'text-rose-400' : 'text-emerald-400'
                                  }`}
                                >
                                  {m.peakWeeklyHours.toFixed(1)}h
                                </span>
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const maxBar = Math.max(
    weeklyCapHours * 1.45,
    ...weeks.map((w) =>
      metricMode === 'overloaded'
        ? Math.max(1, students.length)
        : Math.max(w.peakStudentHours, w.batchAvgHours),
    ),
    ...(beforeWeeks?.map((w) =>
      metricMode === 'overloaded'
        ? Math.max(1, students.length)
        : Math.max(w.peakStudentHours, w.batchAvgHours),
    ) ?? [0]),
  );

  const capLinePercent =
    metricMode === 'overloaded' ? 0 : Math.min(95, (weeklyCapHours / maxBar) * 100);

  return (
    <div className="cwr-card space-y-6 rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold tracking-[-0.02em] text-slate-50">
            Semester Load Heatmap &amp; Table
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Color-blind-safe hatching with keyboard-accessible sorting. Select any week bar or row to inspect.
          </p>
        </div>

        <div
          className="flex items-center gap-0.5 rounded-xl border border-slate-800/80 bg-[#040917] p-1"
          role="group"
          aria-label="2D chart metric"
        >
          {(
            [
              { id: 'peak', label: 'Peak Student' },
              { id: 'average', label: 'Batch Avg' },
              { id: 'overloaded', label: 'Overloaded Count' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onMetricModeChange(item.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                metricMode === item.id
                  ? 'bg-gradient-to-b from-cyan-400 to-cyan-500 font-semibold text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* 16-week pattern-coded bar chart (scrollable on narrow mobile viewports) */}
      <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-[#020617]">
        <div className="min-w-[520px] px-4 pt-7 pb-4">
          <div className="relative h-44">
            {/* Subtle percentage guides inside exact bar frame */}
            {[25, 50, 75].map((line) => (
              <div
                key={line}
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 border-t border-slate-800/40"
                style={{ bottom: `${line}%` }}
              />
            ))}

            {/* Pixel-accurate weekly cap line */}
            {metricMode !== 'overloaded' && (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-rose-400/80"
                style={{ bottom: `${capLinePercent}%` }}
              >
                <span className="absolute -top-4 right-0 bg-[#020617] px-1 font-mono text-[10px] font-medium tabular-nums text-rose-300">
                  {weeklyCapHours}h weekly cap
                </span>
              </div>
            )}

            <div
              className="grid h-full items-end gap-1.5 sm:gap-2.5"
              style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}
            >
              {weeks.map((w, i) => {
                const val =
                  metricMode === 'peak'
                    ? w.peakStudentHours
                    : metricMode === 'average'
                      ? w.batchAvgHours
                      : w.studentsOverCap;
                const beforeVal = beforeWeeks
                  ? metricMode === 'peak'
                    ? beforeWeeks[i].peakStudentHours
                    : metricMode === 'average'
                      ? beforeWeeks[i].batchAvgHours
                      : beforeWeeks[i].studentsOverCap
                  : null;

                const pct = Math.max(2, Math.min(100, (val / maxBar) * 100));
                const beforePct =
                  beforeVal !== null
                    ? Math.max(2, Math.min(100, (beforeVal / maxBar) * 100))
                    : null;
                const over =
                  metricMode === 'overloaded'
                    ? w.studentsOverCap > 0
                    : val > weeklyCapHours + 1e-4;
                const warn =
                  metricMode !== 'overloaded' && !over && val >= weeklyCapHours * 0.8;
                const isSel = selectedWeekIndex === w.weekIndex;

                const barClass = over
                  ? 'pattern-danger border-rose-400/80'
                  : warn
                    ? 'pattern-warn border-amber-400/80'
                    : 'pattern-safe border-emerald-400/60';

                return (
                  <button
                    key={w.weekIndex}
                    type="button"
                    onClick={() => onSelectWeek(w.weekIndex)}
                    className="group relative flex h-full w-full items-end"
                    aria-label={`Week ${w.weekIndex}: ${val.toFixed(metricMode === 'overloaded' ? 0 : 1)}${metricMode === 'overloaded' ? ' students over cap' : ' hours'}`}
                    title={`Week ${w.weekIndex}: ${val.toFixed(metricMode === 'overloaded' ? 0 : 1)}${metricMode === 'overloaded' ? ' students over cap' : 'h'}`}
                  >
                    {beforePct !== null && beforePct > pct + 1 && (
                      <div
                        className="pointer-events-none absolute inset-x-0 bottom-0 rounded-t-md border border-dashed border-rose-400/50"
                        style={{ height: `${beforePct}%` }}
                      />
                    )}
                    <div
                      className={`relative w-full rounded-t-md border transition-all duration-500 group-hover:border-cyan-300 ${barClass} ${
                        isSel ? 'ring-2 ring-cyan-400' : ''
                      }`}
                      style={{ height: `${pct}%` }}
                    >
                      <span className="pointer-events-none absolute -top-4.5 left-1/2 hidden -translate-x-1/2 font-mono text-[10px] tabular-nums text-slate-300 opacity-0 transition-opacity duration-150 group-hover:opacity-100 sm:block">
                        {metricMode === 'overloaded' ? Math.round(val) : val.toFixed(0)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Separate x-axis week labels aligned with the grid above */}
          <div
            className="mt-2 grid gap-1.5 text-center sm:gap-2.5"
            style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}
          >
            {weeks.map((w) => {
              const isSel = selectedWeekIndex === w.weekIndex;
              return (
                <button
                  key={w.weekIndex}
                  type="button"
                  onClick={() => onSelectWeek(w.weekIndex)}
                  className={`font-mono text-[10px] tabular-nums transition-colors ${
                    isSel ? 'font-semibold text-cyan-300' : 'text-slate-500 hover:text-slate-200'
                  }`}
                >
                  W{w.weekIndex}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sortable week data table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800/80 text-[11px] text-slate-400">
              <th
                className="py-2.5 pr-3 font-medium"
                aria-sort={sortKey === 'weekIndex' ? (sortAsc ? 'ascending' : 'descending') : 'none'}
              >
                <button
                  type="button"
                  onClick={() => toggleSort('weekIndex')}
                  className="inline-flex items-center gap-1 transition-colors hover:text-slate-100"
                >
                  Week
                  <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th className="px-3 py-2.5 font-medium">Dates</th>
              <th
                className="px-3 py-2.5 text-right font-medium"
                aria-sort={
                  sortKey === 'peakStudentHours' ? (sortAsc ? 'ascending' : 'descending') : 'none'
                }
              >
                <button
                  type="button"
                  onClick={() => toggleSort('peakStudentHours')}
                  className="inline-flex items-center gap-1 transition-colors hover:text-slate-100"
                >
                  Peak Student
                  <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th
                className="px-3 py-2.5 text-right font-medium"
                aria-sort={
                  sortKey === 'batchAvgHours' ? (sortAsc ? 'ascending' : 'descending') : 'none'
                }
              >
                <button
                  type="button"
                  onClick={() => toggleSort('batchAvgHours')}
                  className="inline-flex items-center gap-1 transition-colors hover:text-slate-100"
                >
                  Batch Avg
                  <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th
                className="px-3 py-2.5 text-right font-medium"
                aria-sort={
                  sortKey === 'studentsOverCap' ? (sortAsc ? 'ascending' : 'descending') : 'none'
                }
              >
                <button
                  type="button"
                  onClick={() => toggleSort('studentsOverCap')}
                  className="inline-flex items-center gap-1 transition-colors hover:text-slate-100"
                >
                  Over Cap
                  <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th
                className="px-3 py-2.5 text-right font-medium"
                aria-sort={
                  sortKey === 'totalExcessHours' ? (sortAsc ? 'ascending' : 'descending') : 'none'
                }
              >
                <button
                  type="button"
                  onClick={() => toggleSort('totalExcessHours')}
                  className="inline-flex items-center gap-1 transition-colors hover:text-slate-100"
                >
                  Excess Hrs
                  <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-2.5 pl-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/55">
            {sortedWeeks.map((w) => {
              const isSel = selectedWeekIndex === w.weekIndex;
              return (
                <tr
                  key={w.weekIndex}
                  onClick={() => onSelectWeek(w.weekIndex)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectWeek(w.weekIndex);
                    }
                  }}
                  tabIndex={0}
                  className={`cursor-pointer transition-colors duration-150 hover:bg-slate-800/35 ${
                    isSel ? 'bg-cyan-400/10' : ''
                  }`}
                >
                  <td className="py-3 pr-3 font-mono font-semibold text-slate-100">
                    Week {String(w.weekIndex).padStart(2, '0')}
                  </td>
                  <td className="px-3 py-3 font-mono text-slate-400">
                    {formatShortDate(w.startDate)} – {formatShortDate(w.endDate)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-100">
                    {w.peakStudentHours.toFixed(1)}h
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                    {w.batchAvgHours.toFixed(1)}h
                  </td>
                  <td
                    className={`px-3 py-3 text-right font-mono tabular-nums ${
                      w.studentsOverCap > 0 ? 'font-semibold text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {w.studentsOverCap}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                    {w.totalExcessHours.toFixed(1)}h
                  </td>
                  <td className="py-3 pl-3">
                    {w.isHiddenCrunch ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-rose-300">
                        <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        Hidden elective spike
                      </span>
                    ) : w.status === 'overload' ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-rose-400">
                        <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        Over cap
                      </span>
                    ) : w.status === 'caution' ? (
                      <span className="inline-flex items-center gap-1.5 text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Near cap
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Healthy
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
