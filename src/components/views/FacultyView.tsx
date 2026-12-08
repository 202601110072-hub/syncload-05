import { Suspense, lazy, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Edit3,
  Lock,
  OctagonAlert,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  TASK_TYPE_LABELS,
  addDays,
  computeSemesterLoad,
  formatShortDate,
  formatWeekdayShort,
  getCalibrationFactor,
  getLeadDaysForType,
  getSemesterEndDate,
  getWeekIndex,
  isValidIsoDate,
  runClashCheck,
  spreadTaskHours,
  type Task,
  type TaskType,
} from '../../engine';
import { useRadarStore } from '../../store/useRadarStore';
import { ErrorBoundary } from '../ErrorBoundary';
import { EmptyRadarState } from '../ui/StatePrimitives';

const FacultyPreview3D = lazy(() =>
  import('../scene/FacultyPreview3D').then((m) => ({
    default: m.FacultyPreview3D,
  })),
);

const TASK_TYPES: TaskType[] = ['assignment', 'labRecord', 'project', 'quiz', 'exam'];
const EFFORT_PRESETS = [2, 4, 6, 8, 12];

export function FacultyView() {
  const {
    appMode,
    authUser,
    userProfile,
    liveBusy,
    faculty,
    courses,
    students,
    tasks,
    logs,
    settings,
    report,
    activeFacultyId,
    facultyDraft,
    setActiveFacultyId,
    setActiveRole,
    setAppMode,
    updateFacultyDraft,
    resetFacultyDraft,
    loadTaskIntoDraft,
    publishTask,
    publishTaskLive,
    deleteTask,
    deleteTaskLive,
    showToast,
  } = useRadarStore();

  const [formError, setFormError] = useState<string | null>(null);
  const [rejectedSuggestionNote, setRejectedSuggestionNote] = useState(false);

  const activeFaculty = faculty.find((f) => f.id === activeFacultyId) ?? faculty[0] ?? null;
  const facultyCourses = useMemo(
    () => (activeFaculty ? courses.filter((c) => c.facultyId === activeFaculty.id) : []),
    [courses, activeFaculty],
  );

  // Include selected draft course even if switched via Edit from HOD drilldown
  const selectableCourses = useMemo(() => {
    if (facultyCourses.some((c) => c.id === facultyDraft.courseId)) {
      return facultyCourses;
    }
    const extra = courses.find((c) => c.id === facultyDraft.courseId);
    return extra ? [extra, ...facultyCourses] : courses;
  }, [facultyCourses, courses, facultyDraft.courseId]);

  const semesterEnd = getSemesterEndDate(
    settings.semesterStartDate,
    settings.totalWeeks,
  );

  const validDraftDate = isValidIsoDate(facultyDraft.dueDate)
    ? facultyDraft.dueDate
    : addDays(settings.semesterStartDate, 12 * 7 + 4);

  const safeEffort =
    Number.isFinite(facultyDraft.effortHours) && facultyDraft.effortHours > 0
      ? Math.min(80, facultyDraft.effortHours)
      : 1;

  // Baseline report excluding the task being edited (so we don't double-count)
  const baselineReport = useMemo(() => {
    if (!facultyDraft.id) return report;
    const withoutEditing = tasks.filter((t) => t.id !== facultyDraft.id);
    return computeSemesterLoad(students, courses, withoutEditing, logs, settings);
  }, [facultyDraft.id, report, tasks, students, courses, logs, settings]);

  // Primary live clash check for the chosen dueDate
  const clash = useMemo(() => {
    const draftTask: Task = {
      id: facultyDraft.id ?? '__DRAFT__',
      courseId: facultyDraft.courseId,
      title: facultyDraft.title.trim() || 'Draft deadline',
      type: facultyDraft.type,
      effortHours: safeEffort,
      dueDate: validDraftDate,
      movable: facultyDraft.movable,
    };
    return runClashCheck(draftTask, tasks, students, courses, logs, settings);
  }, [
    facultyDraft.id,
    facultyDraft.courseId,
    facultyDraft.title,
    facultyDraft.type,
    facultyDraft.movable,
    safeEffort,
    validDraftDate,
    tasks,
    students,
    courses,
    logs,
    settings,
  ]);

  // If faculty hovers an alternative suggestion, animate the 3D mini skyline directly to that candidate date
  const previewDate = facultyDraft.hoveredAltDate ?? validDraftDate;
  const previewWeeks = useMemo(() => {
    if (!facultyDraft.hoveredAltDate) return clash.proposedWeekAggregates;
    const altTask: Task = {
      id: facultyDraft.id ?? '__DRAFT__',
      courseId: facultyDraft.courseId,
      title: facultyDraft.title.trim() || 'Draft deadline',
      type: facultyDraft.type,
      effortHours: safeEffort,
      dueDate: facultyDraft.hoveredAltDate,
      movable: facultyDraft.movable,
    };
    const without = tasks.filter((t) => t.id !== altTask.id);
    return computeSemesterLoad(
      students,
      courses,
      [...without, altTask],
      logs,
      settings,
    ).weeks;
  }, [
    facultyDraft.hoveredAltDate,
    facultyDraft.id,
    facultyDraft.courseId,
    facultyDraft.title,
    facultyDraft.type,
    facultyDraft.movable,
    safeEffort,
    clash.proposedWeekAggregates,
    tasks,
    students,
    courses,
    logs,
    settings,
  ]);

  const previewWeekIndex = Math.max(
    1,
    Math.min(
      settings.totalWeeks,
      getWeekIndex(previewDate, settings.semesterStartDate),
    ),
  );

  // Daily lead-up ramp preview for the selected task type & effective hours
  const calFactor = getCalibrationFactor(
    facultyDraft.courseId,
    facultyDraft.type,
    report.calibrations,
  );
  const leadDays = getLeadDaysForType(facultyDraft.type, settings);
  const effectiveHours = safeEffort * calFactor;
  const spreadPoints = useMemo(
    () =>
      spreadTaskHours(
        {
          type: facultyDraft.type,
          dueDate: previewDate,
          effortHours: safeEffort,
        },
        effectiveHours,
        settings,
      ),
    [facultyDraft.type, previewDate, safeEffort, effectiveHours, settings],
  );

  const courseTasks = useMemo(() => {
    const ownedIds = new Set(selectableCourses.map((c) => c.id));
    return tasks
      .filter((t) => ownedIds.has(t.courseId))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [tasks, selectableCourses]);

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses],
  );

  const selectedCourseObj = courseById.get(facultyDraft.courseId);
  const canPublishDraft =
    appMode === 'simulation' ||
    userProfile?.role === 'hod' ||
    (userProfile?.role === 'faculty' &&
      Boolean(userProfile.linkedCode) &&
      selectedCourseObj?.facultyId === userProfile.linkedCode);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = facultyDraft.title.trim();
    if (title.length < 2) {
      setFormError('Enter a deadline title (at least 2 characters).');
      return;
    }
    if (!isValidIsoDate(facultyDraft.dueDate)) {
      setFormError('Pick a valid calendar due date (YYYY-MM-DD).');
      return;
    }
    if (
      !Number.isFinite(facultyDraft.effortHours) ||
      facultyDraft.effortHours <= 0 ||
      facultyDraft.effortHours > 80
    ) {
      setFormError('Estimated effort must be between 0.5 and 80 hours.');
      return;
    }
    if (!canPublishDraft) {
      setFormError(
        'Read-only in Live Data Mode: only an HOD or the faculty account linked to this subject can publish deadlines.',
      );
      return;
    }
    setFormError(null);
    setRejectedSuggestionNote(false);

    const payload = {
      id: facultyDraft.id ?? undefined,
      courseId: facultyDraft.courseId,
      title,
      type: facultyDraft.type,
      effortHours: facultyDraft.effortHours,
      dueDate: facultyDraft.dueDate,
      movable: facultyDraft.movable,
      lockedReason: facultyDraft.movable
        ? undefined
        : facultyDraft.lockedReason || 'Locked by faculty',
    };

    const saved =
      appMode === 'live' ? await publishTaskLive(payload) : publishTask(payload);
    if (!saved) return;

    showToast(
      `${facultyDraft.id ? 'Updated' : 'Published'} "${saved.title}" due ${formatShortDate(saved.dueDate)} (Week ${getWeekIndex(saved.dueDate, settings.semesterStartDate)})${appMode === 'live' ? ' — saved to Firestore' : ''}.`,
      'success',
    );
  };

  const handleAcceptSuggestion = (date: string) => {
    updateFacultyDraft({ dueDate: date, hoveredAltDate: null });
    setRejectedSuggestionNote(false);
    showToast(
      `Shifted draft due date to ${formatWeekdayShort(date)}, ${formatShortDate(date)}.`,
      'info',
    );
  };

  if (!activeFaculty || courses.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-8 text-center space-y-3">
        <h1 className="text-xl font-semibold text-slate-50">
          {appMode === 'live' && !authUser
            ? 'Sign in to check and publish live deadlines'
            : 'No faculty or subjects loaded in Live Data Mode'}
        </h1>
        <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-400">
          {appMode === 'live' && !authUser
            ? 'Use Sign In with Google in the bar above to run clash checks against your live Firestore database.'
            : 'Import Faculty and Subjects CSVs (or load the 10-document starter sample) in Data & CSV before publishing deadlines.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {appMode === 'live' && authUser && (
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

  const maxSpread = Math.max(0.1, ...spreadPoints.map((p) => p.hours));
  const peakDelta = clash.resultingPeakWeeklyLoad - clash.baselinePeakWeeklyLoad;

  return (
    <div className="space-y-7">
      {/* Header & faculty account selector */}
      <div className="flex flex-col gap-5 border-b border-slate-800/70 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-400">
            {appMode === 'live'
              ? `Live Data Mode · Verified role: ${userProfile?.role ?? 'viewer'}${canPublishDraft ? ' · Can publish to selected subject' : ' · Read-only clash check for this subject'}`
              : 'Simulation Demo Account · Advisory live clash check before publishing'}
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-slate-50 sm:text-[2.15rem] sm:leading-[1.12]">
            Publish &amp; Check Deadlines
          </h1>
        </div>

        <label className="flex flex-col gap-1.5 text-xs text-slate-400 sm:flex-row sm:items-center sm:gap-2.5">
          <span className="shrink-0 font-medium text-slate-400">Signed in as</span>
          <select
            value={activeFaculty.id}
            onChange={(e) => setActiveFacultyId(e.target.value)}
            aria-label="Switch demo faculty account"
            className="cwr-input min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-medium text-slate-100"
          >
            {faculty.map((f) => {
              const owned = courses
                .filter((c) => c.facultyId === f.id)
                .map((c) => c.code)
                .join(', ');
              return (
                <option key={f.id} value={f.id}>
                  {f.name} ({owned})
                </option>
              );
            })}
          </select>
        </label>
      </div>

      {/* Main 2-column split: Composer + Live Clash Check */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left: Deadline composer form */}
        <form
          onSubmit={handlePublish}
          className="cwr-card flex flex-col justify-between gap-6 rounded-2xl p-6 lg:col-span-5"
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800/70 pb-3.5">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-slate-50">
                  {facultyDraft.id ? `Edit Deadline · ${facultyDraft.id}` : 'Deadline Composer'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Every keystroke updates student load across the semester.
                </p>
              </div>
              {facultyDraft.id && (
                <button
                  type="button"
                  onClick={() => resetFacultyDraft()}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-cyan-400 transition-colors hover:bg-cyan-500/10 hover:text-cyan-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                <OctagonAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="fac-course" className="block text-xs font-medium text-slate-300">
                Course
              </label>
              <select
                id="fac-course"
                value={facultyDraft.courseId}
                onChange={(e) =>
                  updateFacultyDraft({ courseId: e.target.value, hoveredAltDate: null })
                }
                className="cwr-input min-h-[42px] w-full rounded-xl px-3.5 py-2.5 text-sm"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name} {c.isElective ? '(Elective)' : '(Core)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fac-title" className="block text-xs font-medium text-slate-300">
                Task Title
              </label>
              <input
                id="fac-title"
                type="text"
                value={facultyDraft.title}
                onChange={(e) => updateFacultyDraft({ title: e.target.value })}
                placeholder="e.g. Virtual Memory Paging Assignment"
                className="cwr-input min-h-[42px] w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="fac-type" className="block text-xs font-medium text-slate-300">
                  Task Type
                </label>
                <select
                  id="fac-type"
                  value={facultyDraft.type}
                  onChange={(e) =>
                    updateFacultyDraft({
                      type: e.target.value as TaskType,
                      hoveredAltDate: null,
                    })
                  }
                  className="cwr-input min-h-[42px] w-full rounded-xl px-3.5 py-2.5 text-sm"
                >
                  {TASK_TYPES.map((tp) => (
                    <option key={tp} value={tp}>
                      {TASK_TYPE_LABELS[tp]} ({getLeadDaysForType(tp, settings)}d ramp)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="fac-hours" className="block text-xs font-medium text-slate-300">
                  Estimated Effort (hours)
                </label>
                <input
                  id="fac-hours"
                  type="number"
                  min={0.5}
                  max={80}
                  step={0.5}
                  value={facultyDraft.effortHours}
                  onChange={(e) =>
                    updateFacultyDraft({
                      effortHours: Number(e.target.value),
                      hoveredAltDate: null,
                    })
                  }
                  className="cwr-input min-h-[42px] w-full rounded-xl px-3.5 py-2.5 font-mono text-sm tabular-nums"
                />
              </div>
            </div>

            {/* Interactive effort quick presets */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Quick effort presets</span>
                <span className="font-mono tabular-nums text-slate-300">
                  k = {calFactor.toFixed(2)}× · Eff{' '}
                  <span className="font-semibold text-cyan-300">
                    {effectiveHours.toFixed(1)}h
                  </span>
                  {' '}over {leadDays}d
                </span>
              </div>
              <div
                role="group"
                aria-label="Effort hour presets"
                className="grid grid-cols-5 gap-1.5 rounded-xl border border-slate-800/80 bg-[#040917] p-1"
              >
                {EFFORT_PRESETS.map((hrs) => {
                  const isActive = Math.abs(facultyDraft.effortHours - hrs) < 0.01;
                  return (
                    <button
                      key={hrs}
                      type="button"
                      onClick={() =>
                        updateFacultyDraft({ effortHours: hrs, hoveredAltDate: null })
                      }
                      aria-pressed={isActive}
                      className={`min-h-[32px] rounded-lg font-mono text-xs font-medium tabular-nums transition-all duration-200 ${
                        isActive
                          ? 'bg-cyan-500/18 text-cyan-200 ring-1 ring-inset ring-cyan-400/45'
                          : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
                      }`}
                    >
                      {hrs}h
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="fac-date" className="text-xs font-medium text-slate-300">
                  Proposed Due Date
                </label>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  Week {clash.originalWeekIndex} · {formatWeekdayShort(validDraftDate)}
                </span>
              </div>
              <input
                id="fac-date"
                type="date"
                min={settings.semesterStartDate}
                max={semesterEnd}
                value={facultyDraft.dueDate}
                onChange={(e) =>
                  updateFacultyDraft({ dueDate: e.target.value, hoveredAltDate: null })
                }
                className="cwr-input min-h-[42px] w-full rounded-xl px-3.5 py-2.5 font-mono text-sm"
              />
              {clash.isWeekendOrHoliday && (
                <p className="flex items-center gap-1.5 pt-0.5 text-xs text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Selected date falls on a weekend or campus holiday.
                </p>
              )}
              {clash.isPastDate && (
                <p className="flex items-center gap-1.5 pt-0.5 text-xs text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Selected date is before the reference date ({settings.referenceDate}).
                </p>
              )}
            </div>

            <div className="space-y-2.5 border-t border-slate-800/70 pt-4">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={facultyDraft.movable}
                  onChange={(e) => updateFacultyDraft({ movable: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-600 bg-[#040917] accent-cyan-400"
                />
                <span>
                  Allow HOD optimizer to suggest moving this deadline (±{settings.moveWindowDays}d)
                </span>
              </label>

              {!facultyDraft.movable && (
                <input
                  type="text"
                  value={facultyDraft.lockedReason}
                  onChange={(e) => updateFacultyDraft({ lockedReason: e.target.value })}
                  placeholder="Reason locked (e.g. university exam timetable)"
                  className="cwr-input w-full rounded-xl px-3 py-2 text-xs placeholder:text-slate-500"
                />
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 pt-4">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setRejectedSuggestionNote(false);
                updateFacultyDraft({
                  courseId: 'CS302',
                  title: 'Virtual Memory Lab Assignment',
                  type: 'assignment',
                  effortHours: 6,
                  dueDate: addDays(settings.semesterStartDate, 12 * 7 + 4),
                  movable: true,
                  hoveredAltDate: null,
                });
              }}
              className="text-xs font-medium text-slate-400 underline-offset-4 transition-colors hover:text-cyan-300 hover:underline"
            >
              Load clash example (Wk 13)
            </button>

            <button
              type="submit"
              className="cwr-btn-primary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-semibold tracking-tight"
            >
              {facultyDraft.id ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Save Changes
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Publish Deadline
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right: Live Clash Check Verdict + 3D Mini Skyline + Ranked Alternatives */}
        <div className="cwr-card flex flex-col gap-5 rounded-2xl p-6 lg:col-span-7">
          {/* Verdict Banner with soft semantic glow */}
          <div
            role="status"
            aria-live="polite"
            className={`rounded-2xl p-4.5 transition-all duration-300 ${
              clash.severity === 'overload'
                ? 'cwr-card-danger-glow'
                : clash.severity === 'caution'
                  ? 'border border-amber-500/30 bg-[radial-gradient(ellipse_80%_65%_at_0%_0%,rgba(245,158,11,0.09),transparent_62%),linear-gradient(180deg,rgba(12,21,41,0.94)_0%,rgba(7,14,32,0.98)_100%)] shadow-[inset_0_1px_0_rgba(251,191,36,0.14)]'
                  : 'cwr-card-safe-glow'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                    clash.severity === 'overload'
                      ? 'border-rose-500/35 bg-rose-500/12 text-rose-400'
                      : clash.severity === 'caution'
                        ? 'border-amber-500/35 bg-amber-500/12 text-amber-400'
                        : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400'
                  }`}
                >
                  {clash.severity === 'overload' ? (
                    <OctagonAlert className="h-4 w-4" aria-hidden="true" />
                  ) : clash.severity === 'caution' ? (
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold tracking-tight text-slate-50">
                    {clash.severity === 'overload'
                      ? clash.newlyCrossingCapCount > 0
                        ? `Clash Warning: ${clash.newlyCrossingCapCount} student${clash.newlyCrossingCapCount === 1 ? '' : 's'} would cross the ${settings.weeklyCapHours}h cap`
                        : `Overload Warning: ${clash.resultingStudentsOverCap} enrolled students above ${settings.weeklyCapHours}h cap`
                      : clash.severity === 'caution'
                        ? clash.resultingPeakWeeklyLoad >= settings.weeklyCapHours * 0.8
                          ? `Near Cap: peak reaches ${clash.resultingPeakWeeklyLoad.toFixed(1)}h (cap ${settings.weeklyCapHours}h)`
                          : clash.isPastDate
                            ? `Past Reference Date: peak is ${clash.resultingPeakWeeklyLoad.toFixed(1)}h (review date)`
                            : `Non-Teaching Day: selected date falls on a weekend or holiday`
                        : `Clear Window: zero students cross the ${settings.weeklyCapHours}h cap`}
                  </h2>
                  <p className="text-xs text-slate-300">
                    {clash.affectedStudentCount} enrolled students · Week
                    {clash.affectedWeekIndices.length > 1 ? 's' : ''}{' '}
                    <span className="font-mono text-slate-200">
                      {clash.affectedWeekIndices.join(', ')}
                    </span>
                    {rejectedSuggestionNote && (
                      <span className="ml-2 font-medium text-amber-300">
                        · Advisory override active
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            {/* Compact precision impact readout row */}
            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-800/70 pt-3.5 text-xs">
              <div>
                <p className="text-[11px] text-slate-400">Peak Weekly Load</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                  <span className="text-slate-400">
                    {clash.baselinePeakWeeklyLoad.toFixed(1)}h
                  </span>
                  <ArrowRight className="h-3 w-3 text-slate-500" aria-hidden="true" />
                  <span
                    className={
                      clash.severity === 'overload'
                        ? 'text-rose-400'
                        : clash.severity === 'caution'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }
                  >
                    {clash.resultingPeakWeeklyLoad.toFixed(1)}h
                  </span>
                  {Math.abs(peakDelta) >= 0.05 && (
                    <span className="text-[11px] font-normal text-slate-400">
                      ({peakDelta > 0 ? '+' : ''}
                      {peakDelta.toFixed(1)})
                    </span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Over {settings.weeklyCapHours}h Cap</p>
                <p
                  className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                    clash.resultingStudentsOverCap > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {clash.resultingStudentsOverCap} student
                  {clash.resultingStudentsOverCap === 1 ? '' : 's'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Total Excess Effort</p>
                <p
                  className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                    clash.totalExcessHours > 0 ? 'text-rose-300' : 'text-emerald-400'
                  }`}
                >
                  {clash.totalExcessHours.toFixed(1)}h
                </p>
              </div>
            </div>
          </div>

          {/* Live 3D Mini Skyline */}
          <ErrorBoundary title="Mini 3D preview error">
            <Suspense
              fallback={
                <div
                  aria-hidden="true"
                  className="flex h-48 w-full items-center justify-center rounded-xl border border-slate-800/80 bg-[#020617]"
                >
                  <span className="font-mono text-[11px] text-slate-500">
                    Loading 3D clash preview...
                  </span>
                </div>
              }
            >
              <FacultyPreview3D
                baselineWeeks={baselineReport.weeks}
                proposedWeeks={previewWeeks}
                targetWeekIndex={previewWeekIndex}
                weeklyCapHours={settings.weeklyCapHours}
                isPreviewingAlternative={Boolean(facultyDraft.hoveredAltDate)}
              />
            </Suspense>
          </ErrorBoundary>

          {/* Ranked Top 3 Alternative Dates */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold tracking-tight text-slate-50">
                  Top 3 Suggested Dates (±{settings.moveWindowDays}d window)
                </h3>
                <p className="text-xs text-slate-400">
                  Hover any option to preview the 3D skyline. Skips weekends, holidays &amp; past dates.
                </p>
              </div>
              {clash.severity === 'overload' && (
                <button
                  type="button"
                  onClick={() => setRejectedSuggestionNote(true)}
                  className="text-xs font-medium text-slate-400 transition-colors hover:text-slate-200"
                >
                  Keep original date
                </button>
              )}
            </div>

            {clash.topAlternatives.length === 0 ? (
              <div className="rounded-xl border border-slate-800/80 bg-[#040917]">
                <EmptyRadarState
                  compact
                  tone="neutral"
                  title="No valid alternative dates"
                  description={`No weekday non-holiday dates exist inside ±${settings.moveWindowDays} days of ${formatShortDate(validDraftDate)}.`}
                />
              </div>
            ) : (
              <div className="space-y-2">
                {clash.topAlternatives.map((alt, idx) => {
                  const improves =
                    alt.deltaStudentsOverCap < 0 ||
                    alt.deltaPeakHours < -0.05;
                  const isHovered = facultyDraft.hoveredAltDate === alt.date;
                  return (
                    <div
                      key={alt.date}
                      onMouseEnter={() => updateFacultyDraft({ hoveredAltDate: alt.date })}
                      onMouseLeave={() => updateFacultyDraft({ hoveredAltDate: null })}
                      onFocus={() => updateFacultyDraft({ hoveredAltDate: alt.date })}
                      onBlur={() => updateFacultyDraft({ hoveredAltDate: null })}
                      className={`flex flex-col gap-3 rounded-xl border px-4 py-3 text-xs transition-all duration-200 sm:flex-row sm:items-center sm:justify-between ${
                        isHovered
                          ? 'border-cyan-400/50 bg-[#0a152b] shadow-[inset_0_1px_0_rgba(34,211,238,0.16)]'
                          : idx === 0 && improves
                            ? 'border-emerald-500/25 bg-[#040917] hover:border-cyan-400/45'
                            : 'border-slate-800/80 bg-[#040917] hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums ${
                              idx === 0 && improves ? 'text-cyan-400' : 'text-slate-400'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <span className="font-semibold text-slate-100">{alt.label}</span>
                          {idx === 0 && improves && (
                            <span className="text-[11px] font-medium text-emerald-400">
                              · Lowest impact
                            </span>
                          )}
                        </div>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-6 font-mono text-[11px] tabular-nums text-slate-400">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              alt.studentsOverCap === 0
                                ? 'text-emerald-400'
                                : alt.deltaStudentsOverCap < 0
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                            }`}
                          >
                            {alt.studentsOverCap === 0 ? (
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            )}
                            {alt.studentsOverCap} over cap
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Peak {alt.peakWeeklyLoad.toFixed(1)}h
                            {Math.abs(alt.deltaPeakHours) >= 0.05 && (
                              <span
                                className={
                                  alt.deltaPeakHours < 0
                                    ? ' text-emerald-400'
                                    : ' text-rose-400'
                                }
                              >
                                {' '}
                                ({alt.deltaPeakHours > 0 ? '+' : ''}
                                {alt.deltaPeakHours.toFixed(1)}h)
                              </span>
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{alt.totalExcessHours.toFixed(1)}h excess</span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAcceptSuggestion(alt.date)}
                        className={`inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                          idx === 0 && improves ? 'cwr-btn-primary' : 'cwr-btn-secondary'
                        }`}
                      >
                        <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Accept Date
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Daily lead-up ramp visualization */}
          <div className="rounded-xl border border-slate-800/80 bg-[#040917] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-300">
                Daily lead-up ramp · weight proportional to{' '}
                <span className="font-mono text-slate-400">(i + 1)^1.5</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-cyan-300">
                {effectiveHours.toFixed(1)}h over {leadDays}d
                {facultyDraft.hoveredAltDate ? ` · previewing ${formatShortDate(previewDate)}` : ''}
              </span>
            </div>
            <div className="mt-3 flex h-20 items-end gap-1.5">
              {spreadPoints.map((pt) => {
                const pct = Math.max(12, (pt.hours / maxSpread) * 100);
                const isDue = pt.date === previewDate;
                return (
                  <div
                    key={pt.date}
                    className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                    title={`${formatWeekdayShort(pt.date)}, ${formatShortDate(pt.date)}: ${pt.hours.toFixed(2)}h (${(pt.weight * 100).toFixed(0)}% of effort)`}
                  >
                    <span
                      className={`font-mono text-[10px] tabular-nums transition-colors ${
                        isDue
                          ? 'font-semibold text-cyan-300'
                          : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                    >
                      {pt.hours.toFixed(1)}
                    </span>
                    <div className="flex h-11 w-full items-end">
                      <div
                        className={`w-full rounded-t-md border-t transition-all duration-300 ${
                          isDue
                            ? 'border-cyan-200/80 bg-gradient-to-t from-cyan-600/85 to-cyan-400 shadow-[0_0_16px_-4px_rgba(34,211,238,0.65)]'
                            : 'border-cyan-400/35 bg-gradient-to-t from-cyan-500/20 to-cyan-400/45 group-hover:to-cyan-400/65'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span
                      className={`font-mono text-[9px] tabular-nums ${
                        isDue ? 'font-semibold text-cyan-300' : 'text-slate-500'
                      }`}
                    >
                      {formatWeekdayShort(pt.date).slice(0, 2)} {formatShortDate(pt.date).split(' ')[1]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Course Deadlines Table */}
      <section className="cwr-card rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 pb-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-50">
              {activeFaculty.name}&rsquo;s Scheduled Deadlines
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Select Edit on any deadline to test a reschedule with live clash checking.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-400">
            {courseTasks.length} task{courseTasks.length === 1 ? '' : 's'}
          </span>
        </div>

        {courseTasks.length === 0 ? (
          <EmptyRadarState
            tone="cyan"
            title="No deadlines scheduled"
            description="This faculty account has no scheduled tasks yet. Use the deadline composer above to publish one."
          />
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[660px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/70 text-[11px] font-medium text-slate-400">
                  <th className="py-3 pr-3 font-medium">Course</th>
                  <th className="px-3 py-3 font-medium">Title</th>
                  <th className="px-3 py-3 font-medium">Type</th>
                  <th className="px-3 py-3 font-medium">Due Date</th>
                  <th className="px-3 py-3 text-right font-medium">Est / Effective</th>
                  <th className="py-3 pl-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/55">
                {courseTasks.map((t) => {
                  const course = courseById.get(t.courseId);
                  const eff = report.effectiveHoursByTask[t.id] ?? t.effortHours;
                  const wk = getWeekIndex(t.dueDate, settings.semesterStartDate);
                  const isEditing = facultyDraft.id === t.id;
                  const isCalibrated = Math.abs(eff - t.effortHours) > 0.05;
                  return (
                    <tr
                      key={t.id}
                      className={`transition-colors duration-200 ${
                        isEditing ? 'bg-cyan-500/[0.07]' : 'hover:bg-slate-800/35'
                      }`}
                    >
                      <td className="py-3 pr-3 font-mono font-medium text-slate-300">
                        {course?.code ?? t.courseId}
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-100">
                        <span className="inline-flex items-center gap-2">
                          {!t.movable && (
                            <Lock
                              className="h-3.5 w-3.5 shrink-0 text-amber-400"
                              aria-label="Fixed deadline"
                            />
                          )}
                          <span>{t.title}</span>
                          {isEditing && (
                            <span className="font-mono text-[10px] font-semibold text-cyan-400">
                              · editing
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-400">
                        {TASK_TYPE_LABELS[t.type]}
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums text-slate-300">
                        {formatShortDate(t.dueDate)}{' '}
                        <span className="text-slate-500">(W{wk})</span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-200">
                        {t.effortHours}h{' '}
                        <span className="text-slate-600">/</span>{' '}
                        <span className={isCalibrated ? 'font-semibold text-cyan-300' : 'text-slate-400'}>
                          {eff.toFixed(1)}h
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => loadTaskIntoDraft(t)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-cyan-300"
                            aria-label={`Edit ${t.title}`}
                            title="Edit & check clashes"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              appMode === 'live'
                                ? void deleteTaskLive(t.id)
                                : deleteTask(t.id)
                            }
                            disabled={
                              liveBusy ||
                              (appMode === 'simulation'
                                ? !t.movable
                                : userProfile?.role === 'hod'
                                  ? false
                                  : !(
                                      userProfile?.role === 'faculty' &&
                                      Boolean(userProfile.linkedCode) &&
                                      course?.facultyId === userProfile.linkedCode &&
                                      t.movable
                                    ))
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-30"
                            aria-label={`Delete ${t.title}`}
                            title={
                              !t.movable && userProfile?.role !== 'hod'
                                ? 'Fixed assessment cannot be deleted'
                                : 'Delete task'
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
