import {
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Filter,
  Info,
  RotateCcw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type {
  AcademicAnalyticsSummary,
  AnalyticsFilterOptions,
  AnalyticsFilterState,
  DeadlineIntelligenceReport,
  RiskTier,
} from '../../engine';
import { formatShortDate, hasActiveAnalyticsFilters } from '../../engine';

interface FilterBarProps {
  filters: AnalyticsFilterState;
  options: AnalyticsFilterOptions;
  onChange: (patch: Partial<AnalyticsFilterState>) => void;
  onReset: () => void;
  filteredStudentsCount: number;
  totalStudentsCount: number;
  filteredTasksCount: number;
  totalTasksCount: number;
}

export function AnalyticsFilterBar({
  filters,
  options,
  onChange,
  onReset,
  filteredStudentsCount,
  totalStudentsCount,
  filteredTasksCount,
  totalTasksCount,
}: FilterBarProps) {
  const active = hasActiveAnalyticsFilters(filters);

  return (
    <section
      aria-label="Academic workload filters"
      className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <Filter className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          Interactive Filters
          <span className="font-mono text-[11px] font-normal tabular-nums text-slate-400">
            · {filteredStudentsCount}/{totalStudentsCount} students · {filteredTasksCount}/{totalTasksCount} tasks
          </span>
        </div>
        {active && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0b152a] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Clear filters
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          Department
          <select
            value={filters.department}
            onChange={(e) => onChange({ department: e.target.value })}
            className="rounded-xl border border-slate-800 bg-[#030816] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
          >
            <option value="all">All departments</option>
            {options.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          Semester
          <select
            value={filters.semester}
            onChange={(e) => onChange({ semester: e.target.value })}
            className="rounded-xl border border-slate-800 bg-[#030816] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
          >
            <option value="all">All semesters</option>
            {options.semesters.map((s) => (
              <option key={s} value={String(s)}>
                Semester {s}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          Section
          <select
            value={filters.section}
            onChange={(e) => onChange({ section: e.target.value })}
            className="rounded-xl border border-slate-800 bg-[#030816] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
          >
            <option value="all">All sections</option>
            {options.sections.map((sec) => (
              <option key={sec} value={sec}>
                Section {sec}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          Subject
          <select
            value={filters.subjectId}
            onChange={(e) => onChange({ subjectId: e.target.value })}
            className="rounded-xl border border-slate-800 bg-[#030816] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
          >
            <option value="all">All subjects</option>
            {options.subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.code} · {sub.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          Academic Week
          <select
            value={filters.weekNumber}
            onChange={(e) => onChange({ weekNumber: e.target.value })}
            className="rounded-xl border border-slate-800 bg-[#030816] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
          >
            <option value="all">All weeks</option>
            {options.weeks.map((wk) => (
              <option key={wk} value={String(wk)}>
                Week {wk}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-400">
          Faculty
          <select
            value={filters.facultyId}
            onChange={(e) => onChange({ facultyId: e.target.value })}
            className="rounded-xl border border-slate-800 bg-[#030816] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
          >
            <option value="all">All faculty</option>
            {options.faculty.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

export function RiskTierIndicator({
  tier,
  label,
}: {
  tier: RiskTier;
  label: string;
}) {
  if (tier === 'critical') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-rose-300">
        <AlertOctagon className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
        {label}
      </span>
    );
  }
  if (tier === 'high') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-300">
        <ShieldAlert className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        {label}
      </span>
    );
  }
  if (tier === 'moderate') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cyan-300">
        <AlertTriangle className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-300">
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
      {label}
    </span>
  );
}

interface IntelligencePanelProps {
  intelligence: DeadlineIntelligenceReport;
  weeklyCapHours: number;
  onInspectWeek: (weekIndex: number) => void;
}

export function DeadlineIntelligencePanel({
  intelligence,
  weeklyCapHours,
  onInspectWeek,
}: IntelligencePanelProps) {
  return (
    <div className="space-y-5">
      {/* Summary Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-800/80 bg-[#040a18] p-3.5">
          <div className="text-[11px] font-medium text-slate-400">Overall Indicator</div>
          <div className="mt-1.5">
            <RiskTierIndicator
              tier={intelligence.overallRisk}
              label={intelligence.overallLabel}
            />
          </div>
        </div>
        <div className="rounded-xl border border-rose-500/25 bg-[#040a18] p-3.5">
          <div className="text-[11px] font-medium text-slate-400">Critical Weeks</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-rose-300">
            {intelligence.countsByTier.critical}
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/25 bg-[#040a18] p-3.5">
          <div className="text-[11px] font-medium text-slate-400">High Risk Weeks</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-amber-300">
            {intelligence.countsByTier.high}
          </div>
        </div>
        <div className="rounded-xl border border-cyan-500/25 bg-[#040a18] p-3.5">
          <div className="text-[11px] font-medium text-slate-400">Moderate Weeks</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-cyan-300">
            {intelligence.countsByTier.moderate}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-[#040a18] p-3.5">
          <div className="text-[11px] font-medium text-slate-400">Low Risk Weeks</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-300">
            {intelligence.countsByTier.low}
          </div>
        </div>
      </div>

      {/* Explicit Analytical Indicator Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-[#040a18] px-3.5 py-2.5 text-xs text-slate-400">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
        <p className="leading-relaxed">{intelligence.disclaimer}</p>
      </div>

      {/* Top Priority Week Alerts */}
      {intelligence.topAlerts.length === 0 ? (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-5 text-xs text-emerald-200">
          All academic weeks currently fall under the Low risk tier relative to the{' '}
          <span className="font-mono tabular-nums">{weeklyCapHours}h</span> weekly cap.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {intelligence.topAlerts.map((wk) => (
            <div
              key={wk.weekIndex}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#050c1d] p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-sm font-semibold text-slate-100">
                      Week {wk.weekIndex}
                    </span>
                    <span className="ml-2 text-xs text-slate-400">
                      {formatShortDate(wk.startDate)} – {formatShortDate(wk.endDate)}
                    </span>
                  </div>
                  <RiskTierIndicator tier={wk.riskTier} label={wk.riskLabel} />
                </div>

                <div className="mt-2.5 grid grid-cols-3 gap-2 border-y border-slate-800/70 py-2 text-[11px]">
                  <div>
                    <div className="text-slate-500">Peak Load</div>
                    <div className="font-mono font-semibold tabular-nums text-slate-100">
                      {wk.peakHours.toFixed(1)}h
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Over Cap</div>
                    <div className="font-mono font-semibold tabular-nums text-slate-100">
                      {wk.studentsOverCap} ({wk.overCapSharePct}%)
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Due / Ramp</div>
                    <div className="font-mono font-semibold tabular-nums text-slate-100">
                      {wk.dueCount} / {wk.contributingCount}
                    </div>
                  </div>
                </div>

                <ul className="mt-2.5 space-y-1 text-xs text-slate-300">
                  {wk.factors.map((f, idx) => (
                    <li key={idx} className="leading-relaxed text-slate-300">
                      · {f}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">
                  {wk.isHiddenCrunch ? 'Hidden elective spike detected' : `Cap: ${weeklyCapHours}h/wk`}
                </span>
                <button
                  type="button"
                  onClick={() => onInspectWeek(wk.weekIndex)}
                  className="rounded-lg border border-slate-700/80 bg-[#0b152a] px-2.5 py-1 text-[11px] font-medium text-cyan-300 transition-colors hover:border-cyan-400/50 hover:text-cyan-200"
                >
                  Inspect Week {wk.weekIndex}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface AcademicAnalyticsPanelProps {
  analytics: AcademicAnalyticsSummary;
  onInspectWeek: (weekIndex: number) => void;
}

const BAND_BAR_COLORS: Record<'emerald' | 'cyan' | 'amber' | 'rose', string> = {
  emerald: 'bg-emerald-400',
  cyan: 'bg-cyan-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
};

export function AcademicAnalyticsPanel({
  analytics,
  onInspectWeek,
}: AcademicAnalyticsPanelProps) {
  return (
    <div className="space-y-6">
      {/* Live Count Summary (zero hardcoded stats) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800/80 bg-[#040a18] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Users className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Students in Slice
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-50">
            {analytics.totalStudents}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#040a18] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <BookOpen className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Faculty
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-50">
            {analytics.totalFaculty}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#040a18] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <BarChart3 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Active Assessments
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-50">
            {analytics.activeAssignments}
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
            {analytics.totalEffectiveHours.toFixed(1)}h calibrated ({analytics.totalEstimatedHours.toFixed(1)}h est.)
          </div>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-[#040a18] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <CalendarClock className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Upcoming Deadlines
          </div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-50">
            {analytics.upcomingDeadlines}
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
            {analytics.highRiskWeeksCount} high-load week{analytics.highRiskWeeksCount === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Student Peak Concentration Bands + Deadline Collisions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800/80 bg-[#050c1d] p-4">
          <h4 className="text-xs font-semibold tracking-tight text-slate-100">
            Student Peak Workload Concentration
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Distribution of each student&apos;s worst academic week relative to the weekly cap.
          </p>
          <div className="mt-4 space-y-3">
            {analytics.concentrationBands.map((band) => (
              <div key={band.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">{band.label}</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {band.count} ({band.pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${BAND_BAR_COLORS[band.tone]}`}
                    style={{ width: `${Math.max(band.count > 0 ? 3 : 0, band.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-[#050c1d] p-4">
          <h4 className="text-xs font-semibold tracking-tight text-slate-100">
            Deadline Collision Patterns
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Weeks with multiple concurrent due dates or overlapping lead-up ramps.
          </p>
          {analytics.collisions.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No multi-assessment deadline collisions inside the current filter slice.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-3 font-medium">Week</th>
                    <th className="py-2 pr-3 font-medium">Due</th>
                    <th className="py-2 pr-3 font-medium">Subjects</th>
                    <th className="py-2 pr-3 text-right font-medium">Peak</th>
                    <th className="py-2 text-right font-medium">Over Cap</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {analytics.collisions.slice(0, 8).map((c) => (
                    <tr
                      key={c.weekIndex}
                      onClick={() => onInspectWeek(c.weekIndex)}
                      className="cursor-pointer transition-colors hover:bg-slate-800/35"
                    >
                      <td className="py-2 pr-3 font-mono font-medium text-cyan-300">
                        W{c.weekIndex}
                      </td>
                      <td className="py-2 pr-3 font-mono tabular-nums text-slate-200">
                        {c.dueCount}
                      </td>
                      <td className="max-w-[180px] truncate py-2 pr-3 text-slate-300">
                        {c.courseCodes.join(', ') || '—'}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-100">
                        {c.peakHours.toFixed(1)}h
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums text-rose-300">
                        {c.studentsOverCap}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Faculty Assessment Distribution Table */}
      <div className="rounded-xl border border-slate-800/80 bg-[#050c1d] p-4">
        <h4 className="text-xs font-semibold tracking-tight text-slate-100">
          Faculty Assessment Distribution
        </h4>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Computed strictly from the active dataset&apos;s subjects and scheduled assignments.
        </p>
        {analytics.facultyDistribution.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No faculty records in the current filter slice.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 pr-3 font-medium">Faculty</th>
                  <th className="py-2 pr-3 font-medium">Dept</th>
                  <th className="py-2 pr-3 text-right font-medium">Subjects</th>
                  <th className="py-2 pr-3 text-right font-medium">Tasks (Mov/Fix)</th>
                  <th className="py-2 pr-3 text-right font-medium">Est. / Eff. Hours</th>
                  <th className="py-2 text-right font-medium">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {analytics.facultyDistribution.map((row) => (
                  <tr key={row.facultyId} className="hover:bg-slate-800/25">
                    <td className="py-2 pr-3 font-medium text-slate-100">{row.name}</td>
                    <td className="py-2 pr-3 font-mono text-slate-400">{row.department}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-300">
                      {row.courseCount}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-200">
                      {row.taskCount}{' '}
                      <span className="text-slate-500">
                        ({row.movableCount}/{row.lockedCount})
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-200">
                      {row.estimatedHours.toFixed(1)}h / {row.effectiveHours.toFixed(1)}h
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-cyan-300">
                      {row.sharePct.toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
