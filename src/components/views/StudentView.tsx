import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  Gauge,
  OctagonAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  CALIBRATION_CONFIG,
  TASK_TYPE_LABELS,
  calibrationKey,
  formatShortDate,
  formatWeekdayShort,
  getCalibrationFactor,
  getWeekIndex,
} from '../../engine';
import { useRadarStore } from '../../store/useRadarStore';
import { EmptyRadarState } from '../ui/StatePrimitives';

export function StudentView() {
  const {
    appMode,
    authUser,
    userProfile,
    liveBusy,
    students,
    courses,
    tasks,
    logs,
    settings,
    report,
    activeStudentId,
    setActiveStudentId,
    setActiveRole,
    setAppMode,
    logActualHours,
    logActualHoursLive,
    showToast,
  } = useRadarStore();

  const rawStudent =
    students.find((s) => s.id === activeStudentId) ?? students[0] ?? null;
  const summary = rawStudent ? report.students[rawStudent.id] : undefined;

  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number>(
    () => (summary?.peakWeekIndex ? summary.peakWeekIndex : 11),
  );
  const [hourInputs, setHourInputs] = useState<Record<string, string>>({});
  const [lastCalibrationDelta, setLastCalibrationDelta] = useState<{
    courseCode: string;
    taskType: string;
    beforeK: number;
    afterK: number;
    loggedHours: number;
    estimateHours: number;
  } | null>(null);

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses],
  );

  const enrolledSet = useMemo(
    () => new Set(rawStudent?.courseIds ?? []),
    [rawStudent?.courseIds],
  );

  const enrolledTasks = useMemo(
    () =>
      tasks
        .filter((t) => enrolledSet.has(t.courseId))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [tasks, enrolledSet],
  );

  const crunchDays = useMemo(() => {
    if (!summary) return [];
    const list: {
      date: string;
      weekIndex: number;
      hours: number;
      topTask: string;
    }[] = [];
    for (const wk of summary.weeks) {
      for (const d of wk.days) {
        if (d.overDailyCap) {
          const sorted = [...d.contributions].sort((a, b) => b.hours - a.hours);
          list.push({
            date: d.date,
            weekIndex: wk.weekIndex,
            hours: d.hours,
            topTask: sorted[0]?.title ?? 'Multiple tasks',
          });
        }
      }
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [summary]);

  const subjectBreakdown = useMemo(() => {
    if (!rawStudent) return [];
    const totals = new Map<
      string,
      { courseId: string; code: string; name: string; tasks: number; est: number; eff: number }
    >();
    for (const cid of rawStudent.courseIds) {
      const c = courseById.get(cid);
      totals.set(cid, {
        courseId: cid,
        code: c?.code ?? cid,
        name: c?.name ?? cid,
        tasks: 0,
        est: 0,
        eff: 0,
      });
    }
    for (const t of enrolledTasks) {
      const row = totals.get(t.courseId);
      if (!row) continue;
      row.tasks += 1;
      row.est += t.effortHours;
      row.eff += report.effectiveHoursByTask[t.id] ?? t.effortHours;
    }
    return Array.from(totals.values()).sort((a, b) => b.eff - a.eff);
  }, [rawStudent, courseById, enrolledTasks, report.effectiveHoursByTask]);

  if (!rawStudent || !summary) {
    const isUnlinkedStudent =
      appMode === 'live' && userProfile?.role === 'student' && !userProfile.linkedCode;
    return (
      <div className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-8 text-center space-y-3">
        <h1 className="text-xl font-semibold text-slate-50">
          {appMode === 'live' && !authUser
            ? 'Sign in to view your live student workload'
            : isUnlinkedStudent
              ? 'Your account is not linked to a student code yet'
              : 'No student records available in Live Data Mode'}
        </h1>
        <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-400">
          {appMode === 'live' && !authUser
            ? 'Use Sign In with Google in the bar above to access your personal live schedule.'
            : isUnlinkedStudent
              ? 'For privacy, students can only view workload records matching their assigned student code. Ask an HOD administrator to assign your code in Data & CSV → Database & Roles.'
              : 'Import a Students CSV (with Enrollments, Assignments, and Deadlines) or load the starter sample to inspect live individual curves.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {appMode === 'live' && userProfile?.role === 'hod' && (
            <button
              type="button"
              onClick={() => setActiveRole('data')}
              className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
            >
              Open CSV Importer
            </button>
          )}
          <button
            type="button"
            onClick={() => setAppMode('simulation')}
            className="rounded-xl border border-slate-700 bg-[#0b152a] px-4 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50"
          >
            Explore in Simulation Mode
          </button>
        </div>
      </div>
    );
  }

  const canLogHours =
    appMode === 'simulation' ||
    userProfile?.role === 'hod' ||
    (userProfile?.role === 'student' && userProfile.linkedCode === rawStudent.id);

  const activeWeek =
    summary.weeks[
      Math.max(0, Math.min(summary.weeks.length - 1, selectedWeekIdx - 1))
    ];
  const maxWeekH = Math.max(
    settings.weeklyCapHours * 1.45,
    ...summary.weeks.map((w) => w.hours),
  );
  const capPct = Math.min(92, (settings.weeklyCapHours / maxWeekH) * 100);

  const dailyScaleMax = Math.max(
    settings.dailyCapHours * 1.6,
    summary.peakDailyHours * 1.05,
    10,
  );
  const dailyCapTickPct = Math.min(
    94,
    (settings.dailyCapHours / dailyScaleMax) * 100,
  );

  const handleLog = async (taskId: string) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const rawVal = hourInputs[taskId] ?? String(task.effortHours);
    const val = Number(rawVal);
    if (!Number.isFinite(val) || val <= 0 || val > 100) {
      showToast('Enter a valid actual hours number between 0.5 and 100.', 'warning');
      return;
    }

    const beforeK = getCalibrationFactor(
      task.courseId,
      task.type,
      report.calibrations,
    );

    if (appMode === 'live') {
      const ok = await logActualHoursLive(task.id, rawStudent.id, val, 'completed');
      if (!ok) return;
    } else {
      logActualHours(task.id, rawStudent.id, val);
    }

    const updatedReport = useRadarStore.getState().report;
    const afterK = getCalibrationFactor(
      task.courseId,
      task.type,
      updatedReport.calibrations,
    );
    const courseCode = courseById.get(task.courseId)?.code ?? task.courseId;

    setLastCalibrationDelta({
      courseCode,
      taskType: TASK_TYPE_LABELS[task.type],
      beforeK,
      afterK,
      loggedHours: val,
      estimateHours: task.effortHours,
    });

    showToast(
      `Logged ${val}h on "${task.title}"${appMode === 'live' ? ' (saved to Firestore)' : ''}. ${courseCode} ${TASK_TYPE_LABELS[task.type]} factor recalibrated ${beforeK.toFixed(2)}× → ${afterK.toFixed(2)}×.`,
      'success',
    );
  };

  const activeCalibrations = Object.values(report.calibrations).sort(
    (a, b) => b.sampleCount - a.sampleCount || b.factor - a.factor,
  );

  const peakMeterMax = Math.max(settings.weeklyCapHours * 1.5, summary.peakWeeklyHours);
  const peakMeterPct = Math.min(100, (summary.peakWeeklyHours / peakMeterMax) * 100);
  const peakCapTickPct = Math.min(95, (settings.weeklyCapHours / peakMeterMax) * 100);
  const overloadedWeekPct = Math.min(
    100,
    (summary.overloadedWeeksCount / Math.max(1, settings.totalWeeks)) * 100,
  );
  const peakDayMeterPct = Math.min(
    100,
    (summary.peakDailyHours / dailyScaleMax) * 100,
  );
  const coreCount = rawStudent.courseIds.filter(
    (id) => !courseById.get(id)?.isElective,
  ).length;
  const electiveCount = rawStudent.courseIds.length - coreCount;

  return (
    <div className="space-y-7">
      {/* Header & Student demo account selector */}
      <div className="flex flex-col gap-5 border-b border-slate-800/70 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-400">
            Student Demo Account · {summary.batch} · {summary.electiveComboLabel}
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-slate-50 sm:text-[2.15rem] sm:leading-[1.12]">
            {summary.studentName}&rsquo;s Workload
          </h1>
        </div>

        <label className="flex flex-col gap-1.5 text-xs text-slate-400 sm:flex-row sm:items-center sm:gap-2.5">
          <span className="shrink-0 font-medium text-slate-400">Switch student</span>
          <select
            value={rawStudent.id}
            onChange={(e) => {
              setActiveStudentId(e.target.value);
              const next = report.students[e.target.value];
              if (next) setSelectedWeekIdx(next.peakWeekIndex);
            }}
            aria-label="Switch demo student account"
            className="cwr-input min-h-[40px] max-w-xs rounded-xl px-3.5 py-2 text-xs font-medium text-slate-100"
          >
            {report.studentList.map((s) => (
              <option key={s.studentId} value={s.studentId}>
                {s.studentName} ({s.studentId}) — {s.peakWeeklyHours.toFixed(0)}h peak
                {s.electiveComboKey === 'EL-ML+OE-FIN' ? ' · ML+FinEng' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Calibration feedback callout when student just logged hours */}
      {lastCalibrationDelta && (
        <div
          role="status"
          aria-live="polite"
          className="cwr-card-accent cwr-enter flex items-start justify-between gap-4 rounded-2xl px-5 py-4 text-xs text-slate-200"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-400/35 bg-cyan-500/12 text-cyan-300">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <p className="font-semibold text-slate-50">
                Effort calibration updated for {lastCalibrationDelta.courseCode} ({lastCalibrationDelta.taskType})
              </p>
              <p className="text-slate-300">
                Logged{' '}
                <span className="font-mono font-semibold text-slate-100">
                  {lastCalibrationDelta.loggedHours}h
                </span>{' '}
                vs{' '}
                <span className="font-mono text-slate-300">
                  {lastCalibrationDelta.estimateHours}h
                </span>{' '}
                estimate · Multiplier{' '}
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-cyan-300">
                  {lastCalibrationDelta.beforeK.toFixed(2)}×
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  {lastCalibrationDelta.afterK.toFixed(2)}×
                </span>{' '}
                <span className="text-slate-400">
                  (m = {CALIBRATION_CONFIG.shrinkageM}, clamped [0.5, 2.5])
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastCalibrationDelta(null)}
            aria-label="Dismiss calibration notice"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 4-column precision personal metric cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div
          className={`flex flex-col justify-between rounded-2xl p-5 ${
            summary.peakWeeklyHours > settings.weeklyCapHours
              ? 'cwr-card-danger-glow'
              : 'cwr-card-safe-glow'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Personal Peak Week</span>
            <Gauge
              className={`h-4 w-4 ${
                summary.peakWeeklyHours > settings.weeklyCapHours
                  ? 'text-rose-400'
                  : 'text-emerald-400'
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-3">
            <p
              className={`font-mono text-3xl font-semibold tracking-tight tabular-nums ${
                summary.peakWeeklyHours > settings.weeklyCapHours
                  ? 'text-rose-400'
                  : 'text-emerald-400'
              }`}
            >
              {summary.peakWeeklyHours.toFixed(1)}
              <span className="ml-0.5 text-base font-normal text-slate-400">h</span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Week {summary.peakWeekIndex} · cap {settings.weeklyCapHours}h
            </p>
          </div>
          <div className="relative mt-4 h-1.5 w-full rounded-full bg-slate-800/90">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                summary.peakWeeklyHours > settings.weeklyCapHours
                  ? 'bg-rose-500'
                  : 'bg-emerald-400'
              }`}
              style={{ width: `${peakMeterPct}%` }}
            />
            <span
              aria-hidden="true"
              className="absolute -top-0.5 h-2.5 w-0.5 bg-slate-200/80"
              style={{ left: `${peakCapTickPct}%` }}
            />
          </div>
        </div>

        <div
          className={`flex flex-col justify-between rounded-2xl p-5 ${
            summary.overloadedWeeksCount > 0
              ? 'cwr-card-danger-glow'
              : 'cwr-card-safe-glow'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Overloaded Weeks</span>
            {summary.overloadedWeeksCount > 0 ? (
              <OctagonAlert className="h-4 w-4 text-rose-400" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            )}
          </div>
          <div className="mt-3">
            <p
              className={`font-mono text-3xl font-semibold tracking-tight tabular-nums ${
                summary.overloadedWeeksCount > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {summary.overloadedWeeksCount}
              <span className="ml-1 text-base font-normal text-slate-500">
                / {settings.totalWeeks}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-400">
              +{summary.totalExcessWeeklyHours.toFixed(1)}h total excess
            </p>
          </div>
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                summary.overloadedWeeksCount > 0 ? 'bg-rose-500' : 'bg-emerald-400'
              }`}
              style={{ width: `${Math.max(summary.overloadedWeeksCount > 0 ? 8 : 0, overloadedWeekPct)}%` }}
            />
          </div>
        </div>

        <div className="cwr-card flex flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Overload Days (&gt; {settings.dailyCapHours}h)</span>
            <Flame
              className={`h-4 w-4 ${
                summary.overloadedDaysCount > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-3">
            <p
              className={`font-mono text-3xl font-semibold tracking-tight tabular-nums ${
                summary.overloadedDaysCount > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {summary.overloadedDaysCount}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Peak day {summary.peakDailyHours.toFixed(1)}h
            </p>
          </div>
          <div className="relative mt-4 h-1.5 w-full rounded-full bg-slate-800/90">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                summary.peakDailyHours > settings.dailyCapHours
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
              }`}
              style={{ width: `${peakDayMeterPct}%` }}
            />
            <span
              aria-hidden="true"
              className="absolute -top-0.5 h-2.5 w-0.5 bg-slate-200/75"
              style={{ left: `${dailyCapTickPct}%` }}
            />
          </div>
        </div>

        <div className="cwr-card flex flex-col justify-between rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Enrolled Courses</span>
            <BookOpen className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p className="font-mono text-3xl font-semibold tracking-tight tabular-nums text-slate-50">
              {rawStudent.courseIds.length}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {coreCount} core · {electiveCount} electives
            </p>
          </div>
          <div className="mt-4 flex h-1.5 w-full gap-1 overflow-hidden rounded-full">
            <div
              className="h-full rounded-l-full bg-slate-500/70"
              style={{
                width: `${(coreCount / Math.max(1, rawStudent.courseIds.length)) * 100}%`,
              }}
            />
            <div
              className="h-full rounded-r-full bg-cyan-400"
              style={{
                width: `${(electiveCount / Math.max(1, rawStudent.courseIds.length)) * 100}%`,
              }}
            />
          </div>
        </div>
      </section>

      {/* Week-by-week personal bar chart */}
      <section className="cwr-card rounded-2xl p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-50">
              Week-by-Week Personal Load
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Ramped lead-up effort across your enrolled courses. Select any week to inspect daily load.
            </p>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
            <span className="text-slate-400">
              Selected:{' '}
              <span className="font-semibold text-cyan-300">W{activeWeek.weekIndex}</span>
            </span>
            <span aria-hidden="true" className="text-slate-700">·</span>
            <span
              className={`font-semibold ${
                activeWeek.overWeeklyCap
                  ? 'text-rose-400'
                  : activeWeek.hours >= settings.weeklyCapHours * 0.8
                    ? 'text-amber-300'
                    : 'text-emerald-400'
              }`}
            >
              {activeWeek.hours.toFixed(1)}h / {settings.weeklyCapHours}h
            </span>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-[#020617]">
          <div className="min-w-[520px] px-3 pt-7 pb-4 sm:px-5">
            <div className="relative h-40">
              {/* Subtle horizontal guide lines aligned to exact plot height */}
              {[25, 50, 75].map((line) => (
                <div
                  key={line}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 border-t border-slate-800/45"
                  style={{ bottom: `${line}%` }}
                />
              ))}

              {/* Pixel-accurate weekly cap reference line */}
              <div
                className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-rose-400/80"
                style={{ bottom: `${capPct}%` }}
              >
                <span className="absolute -top-4 right-0 bg-[#020617] px-1.5 font-mono text-[10px] font-medium tabular-nums text-rose-300">
                  {settings.weeklyCapHours}h cap
                </span>
              </div>

              <div
                className="grid h-full items-end gap-1.5 sm:gap-2"
                style={{
                  gridTemplateColumns: `repeat(${summary.weeks.length}, minmax(0, 1fr))`,
                }}
              >
                {summary.weeks.map((w) => {
                  const pct = Math.max(2, Math.min(100, (w.hours / maxWeekH) * 100));
                  const isSel = w.weekIndex === activeWeek.weekIndex;
                  const styleClass = w.overWeeklyCap
                    ? 'pattern-danger border-rose-400/80 shadow-[0_0_20px_-8px_rgba(244,63,94,0.55)]'
                    : w.hours >= settings.weeklyCapHours * 0.8
                      ? 'pattern-warn border-amber-400/75'
                      : 'pattern-safe border-emerald-400/55';
                  return (
                    <button
                      key={w.weekIndex}
                      type="button"
                      onClick={() => setSelectedWeekIdx(w.weekIndex)}
                      className="group relative flex h-full w-full items-end"
                      aria-label={`Week ${w.weekIndex}: ${w.hours.toFixed(1)} hours${w.overWeeklyCap ? ', over cap' : ''}`}
                      aria-pressed={isSel}
                    >
                      <div
                        className={`relative w-full rounded-t-md border transition-all duration-300 group-hover:border-cyan-300 ${styleClass} ${
                          isSel
                            ? 'ring-2 ring-cyan-400/85 ring-offset-1 ring-offset-[#020617]'
                            : ''
                        }`}
                        style={{ height: `${pct}%` }}
                      >
                        <span
                          className={`pointer-events-none absolute -top-4.5 left-1/2 hidden -translate-x-1/2 font-mono text-[9px] tabular-nums transition-opacity duration-200 sm:block ${
                            isSel
                              ? 'font-semibold text-cyan-300 opacity-100'
                              : 'text-slate-300 opacity-0 group-hover:opacity-100'
                          }`}
                        >
                          {w.hours.toFixed(0)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aligned week labels */}
            <div
              className="mt-2 grid gap-1.5 text-center sm:gap-2"
              style={{
                gridTemplateColumns: `repeat(${summary.weeks.length}, minmax(0, 1fr))`,
              }}
            >
              {summary.weeks.map((w) => {
                const isSel = w.weekIndex === activeWeek.weekIndex;
                return (
                  <button
                    key={w.weekIndex}
                    type="button"
                    onClick={() => setSelectedWeekIdx(w.weekIndex)}
                    className="flex flex-col items-center"
                  >
                    <span
                      className={`font-mono text-[10px] tabular-nums transition-colors ${
                        isSel
                          ? 'font-semibold text-cyan-300'
                          : 'text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      W{w.weekIndex}
                    </span>
                    {isSel && (
                      <span
                        aria-hidden="true"
                        className="mt-0.5 h-0.5 w-3 rounded-full bg-cyan-400"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Two-column: Day-by-Day Selected Week + Upcoming Crunch Days */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <section className="cwr-card rounded-2xl p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-4">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-50">
                Week {activeWeek.weekIndex} Daily Breakdown
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {formatShortDate(activeWeek.startDate)} – {formatShortDate(activeWeek.endDate)} · Daily cap {settings.dailyCapHours}h
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums ${
                activeWeek.overWeeklyCap
                  ? 'text-rose-400'
                  : activeWeek.hours >= settings.weeklyCapHours * 0.8
                    ? 'text-amber-300'
                    : 'text-emerald-400'
              }`}
            >
              {activeWeek.overWeeklyCap ? (
                <OctagonAlert className="h-4 w-4" aria-hidden="true" />
              ) : activeWeek.hours >= settings.weeklyCapHours * 0.8 ? (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
              {activeWeek.hours.toFixed(1)}h total
            </span>
          </div>

          <ul className="mt-2 divide-y divide-slate-800/55">
            {activeWeek.days.map((d) => {
              const barPct = Math.min(100, (d.hours / dailyScaleMax) * 100);
              return (
                <li key={d.date} className="py-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium text-slate-200">
                      {formatWeekdayShort(d.date)}, {formatShortDate(d.date)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums ${
                        d.overDailyCap
                          ? 'text-rose-400'
                          : d.hours >= settings.dailyCapHours * 0.8
                            ? 'text-amber-300'
                            : d.hours > 0
                              ? 'text-slate-200'
                              : 'text-slate-500'
                      }`}
                    >
                      {d.overDailyCap && (
                        <OctagonAlert className="h-3.5 w-3.5" aria-label="Over daily cap" />
                      )}
                      {d.hours.toFixed(1)}h
                    </span>
                  </div>
                  <div className="relative mt-2 h-2 w-full rounded-full bg-[#020617] ring-1 ring-inset ring-slate-800/80">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        d.overDailyCap
                          ? 'bg-gradient-to-r from-rose-600 to-rose-400'
                          : d.hours >= settings.dailyCapHours * 0.8
                            ? 'bg-gradient-to-r from-amber-500 to-amber-400'
                            : 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                    <span
                      aria-hidden="true"
                      title={`${settings.dailyCapHours}h daily cap`}
                      className="absolute -top-0.5 h-3 w-px bg-rose-400/65"
                      style={{ left: `${dailyCapTickPct}%` }}
                    />
                  </div>
                  {d.contributions.length > 0 ? (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      {d.contributions
                        .map((c) => {
                          const code = courseById.get(c.courseId)?.code ?? c.courseId;
                          return `${code} ${c.hours.toFixed(1)}h`;
                        })
                        .join(' · ')}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[11px] text-slate-600">No ramped effort</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="cwr-card flex flex-col rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/70 pb-4">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-50">
                Upcoming Overload Days
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Days exceeding the {settings.dailyCapHours}h daily effort cap.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {crunchDays.length}
            </span>
          </div>

          {crunchDays.length === 0 ? (
            <EmptyRadarState
              compact
              tone="emerald"
              title="No overload days detected"
              description={`Every day across the semester stays at or below ${settings.dailyCapHours}h.`}
            />
          ) : (
            <ul className="mt-2 max-h-72 divide-y divide-slate-800/55 overflow-y-auto pr-1">
              {crunchDays.map((cd) => {
                const isSelectedWeek = cd.weekIndex === activeWeek.weekIndex;
                return (
                  <li key={cd.date}>
                    <button
                      type="button"
                      onClick={() => setSelectedWeekIdx(cd.weekIndex)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2.5 text-left text-xs transition-colors duration-200 ${
                        isSelectedWeek
                          ? 'bg-cyan-500/[0.08]'
                          : 'hover:bg-slate-800/45'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono font-medium text-slate-100">
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0 text-amber-400"
                            aria-hidden="true"
                          />
                          <span>
                            {formatWeekdayShort(cd.date)}, {formatShortDate(cd.date)}
                          </span>
                          <span className="text-slate-500">(W{cd.weekIndex})</span>
                        </div>
                        <p className="mt-0.5 truncate pl-5.5 text-[11px] text-slate-400">
                          Heaviest: {cd.topTask}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-rose-400">
                        {cd.hours.toFixed(1)}h
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Active calibration table summary */}
          <div className="mt-auto border-t border-slate-800/70 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-tight text-slate-200">
                Active Calibration Multipliers
              </h3>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {activeCalibrations.length}
              </span>
            </div>
            {activeCalibrations.length === 0 ? (
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                No actual-hour logs recorded yet. All tasks currently use k = 1.00×.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-1.5 font-mono text-[11px] tabular-nums text-slate-300">
                {activeCalibrations.slice(0, 6).map((cal) => {
                  const code = courseById.get(cal.courseId)?.code ?? cal.courseId;
                  return (
                    <li
                      key={cal.key}
                      className="flex items-center justify-between rounded-lg bg-[#040917] px-2.5 py-1.5 ring-1 ring-inset ring-slate-800/70"
                    >
                      <span className="truncate text-slate-400">
                        <span className="text-slate-200">{code}</span> ·{' '}
                        {TASK_TYPE_LABELS[cal.taskType]} (n={cal.sampleCount})
                      </span>
                      <span
                        className={
                          cal.factor > 1.05
                            ? 'font-semibold text-amber-300'
                            : cal.factor < 0.95
                              ? 'font-semibold text-emerald-400'
                              : 'text-slate-200'
                        }
                      >
                        {cal.factor.toFixed(2)}×
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Actual Effort Logging ("This took me X hours") */}
      <section className="cwr-card rounded-2xl p-6">
        <div className="border-b border-slate-800/70 pb-4">
          <h2 className="text-base font-semibold tracking-tight text-slate-50">
            Log Actual Effort — &ldquo;This took me X hours&rdquo;
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Logs recalibrate future estimates per course and task type via{' '}
            <span className="font-mono text-slate-300">
              k = (n · median(actual/est) + 3) / (n + 3)
            </span>
            , clamped to [0.5, 2.5].
          </p>
        </div>

        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/70 text-[11px] font-medium text-slate-400">
                <th className="py-3 pr-3 font-medium">Course</th>
                <th className="px-3 py-3 font-medium">Task</th>
                <th className="px-3 py-3 font-medium">Due</th>
                <th className="px-3 py-3 text-right font-medium">Est</th>
                <th className="px-3 py-3 text-right font-medium">Factor k</th>
                <th className="px-3 py-3 text-right font-medium">Effective</th>
                <th className="py-3 pl-3 text-right font-medium">Log Actual Hours</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/55">
              {enrolledTasks.map((t) => {
                const course = courseById.get(t.courseId);
                const calEntry = report.calibrations[calibrationKey(t.courseId, t.type)];
                const factor = calEntry?.factor ?? 1;
                const eff = report.effectiveHoursByTask[t.id] ?? t.effortHours;
                const myLogs = logs.filter(
                  (l) => l.taskId === t.id && l.studentId === rawStudent.id,
                );
                const wk = getWeekIndex(t.dueDate, settings.semesterStartDate);
                return (
                  <tr
                    key={t.id}
                    className="transition-colors duration-200 hover:bg-slate-800/35"
                  >
                    <td className="py-3 pr-3 font-mono font-medium text-slate-300">
                      {course?.code ?? t.courseId}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-100">{t.title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {TASK_TYPE_LABELS[t.type]}
                        {myLogs.length > 0 && (
                          <span className="ml-2 font-mono text-cyan-300">
                            · Last logged: {myLogs[myLogs.length - 1].hours}h
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-slate-400">
                      {formatShortDate(t.dueDate)}{' '}
                      <span className="text-slate-500">(W{wk})</span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">
                      {t.effortHours}h
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono tabular-nums ${
                        factor > 1.05
                          ? 'font-semibold text-amber-300'
                          : factor < 0.95
                            ? 'font-semibold text-emerald-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {factor.toFixed(2)}×
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-100">
                      {eff.toFixed(1)}h
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0.5}
                          max={100}
                          step={0.5}
                          aria-label={`Actual hours spent on ${t.title}`}
                          value={hourInputs[t.id] ?? ''}
                          placeholder={String(t.effortHours)}
                          onChange={(e) =>
                            setHourInputs((prev) => ({
                              ...prev,
                              [t.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleLog(t.id);
                            }
                          }}
                          className="cwr-input h-8 w-18 rounded-lg px-2.5 text-right font-mono text-xs tabular-nums placeholder:text-slate-600"
                        />
                        <button
                          type="button"
                          disabled={!canLogHours || liveBusy}
                          onClick={() => void handleLog(t.id)}
                          title={
                            canLogHours
                              ? 'Save actual effort hours'
                              : 'Only HOD or the matching linked student can log live hours'
                          }
                          className="cwr-btn-secondary inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-medium hover:border-cyan-400/60 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Clock className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                          {liveBusy && appMode === 'live' ? 'Saving…' : 'Log'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Subject-Wise Workload Breakdown */}
      {subjectBreakdown.length > 0 && (
        <section className="cwr-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-50">
                Subject-Wise Workload Breakdown
              </h2>
              <p className="text-xs text-slate-400">
                Total estimated vs. calibrated assessment hours across {rawStudent.name}&apos;s enrolled subjects.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {subjectBreakdown.length} subject{subjectBreakdown.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {subjectBreakdown.map((sub) => (
              <div
                key={sub.courseId}
                className="rounded-xl border border-slate-800/80 bg-[#040917] p-3.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-cyan-300">{sub.code}</span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {sub.tasks} task{sub.tasks === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-xs font-medium text-slate-200">
                  {sub.name}
                </div>
                <div className="mt-2 flex items-baseline justify-between font-mono text-xs tabular-nums">
                  <span className="text-slate-100 font-semibold">{sub.eff.toFixed(1)}h eff.</span>
                  <span className="text-[11px] text-slate-500">{sub.est.toFixed(1)}h est.</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
