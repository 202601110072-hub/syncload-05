import { useRef } from 'react';
import {
  ChevronRight,
  Edit3,
  Eye,
  Lock,
  OctagonAlert,
  X,
} from 'lucide-react';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import {
  TASK_TYPE_LABELS,
  formatShortDate,
  formatWeekdayShort,
  type Course,
  type SemesterLoadReport,
  type Task,
} from '../../engine';
import { EmptyRadarState } from '../ui/StatePrimitives';

interface WeekDrilldownDrawerProps {
  weekIndex: number | null;
  report: SemesterLoadReport;
  tasks: Task[];
  courses: Course[];
  weeklyCapHours: number;
  previewBanner?: string | null;
  onClose: () => void;
  onEditTask: (task: Task) => void;
  onSelectStudent: (studentId: string) => void;
}

export function WeekDrilldownDrawer({
  weekIndex,
  report,
  tasks,
  courses,
  weeklyCapHours,
  previewBanner,
  onClose,
  onEditTask,
  onSelectStudent,
}: WeekDrilldownDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogA11y(weekIndex !== null, onClose, panelRef);

  if (weekIndex === null) return null;
  const week = report.weeks[weekIndex - 1];
  if (!week) return null;

  const courseById = new Map(courses.map((c) => [c.id, c]));
  const dueSet = new Set(week.taskIdsDue);
  const contributingTasks = tasks
    .filter((t) => week.taskIdsContributing.includes(t.id))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const rankedStudents = report.studentList
    .map((s) => ({
      student: s,
      weekLoad: s.weeks[weekIndex - 1],
    }))
    .filter((item) => item.weekLoad && item.weekLoad.overWeeklyCap)
    .sort((a, b) => b.weekLoad.hours - a.weekLoad.hours);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#020617]/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="week-drawer-title"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="cwr-enter flex h-full w-full max-w-lg flex-col border-l border-slate-800/85 bg-[#040917] shadow-[inset_1px_0_0_rgba(248,250,252,0.05),-24px_0_64px_-24px_rgba(2,6,23,0.95)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-800/75 px-6 py-5">
          <div className="space-y-1">
            <p className="font-mono text-xs tabular-nums text-slate-400">
              {formatShortDate(week.startDate)} – {formatShortDate(week.endDate)} · {week.taskIdsDue.length} due · {contributingTasks.length} contributing
            </p>
            <h2
              id="week-drawer-title"
              className="text-xl font-semibold tracking-[-0.025em] text-slate-50"
            >
              Week {week.weekIndex} Drilldown
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-100"
            aria-label="Close week drilldown"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {previewBanner && (
            <div className="flex items-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3.5 py-2.5 text-xs text-cyan-200">
              <Eye className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
              <span>{previewBanner}</span>
            </div>
          )}
          {week.isHiddenCrunch && (
            <div className="cwr-card-danger-glow rounded-2xl p-4 text-xs text-rose-100">
              <div className="flex items-center gap-2 font-semibold text-rose-300">
                <OctagonAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                Hidden Elective Overload Detected
              </div>
              <p className="mt-1.5 leading-relaxed text-slate-300">
                Batch average is{' '}
                <span className="font-mono font-semibold text-slate-100">
                  {week.batchAvgHours.toFixed(1)}h
                </span>{' '}
                (below the {weeklyCapHours}h cap), yet{' '}
                <span className="font-mono font-semibold text-rose-300">
                  {week.studentsOverCap} students
                </span>{' '}
                peak at{' '}
                <span className="font-mono font-semibold text-rose-300">
                  {week.peakStudentHours.toFixed(1)}h
                </span>{' '}
                due to overlapping elective deadlines.
              </p>
            </div>
          )}

          {/* Summary figures */}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800/80 bg-[#070e20] p-3">
              <dt className="text-[11px] text-slate-400">Peak student</dt>
              <dd
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  week.peakStudentHours > weeklyCapHours ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {week.peakStudentHours.toFixed(1)}h
              </dd>
            </div>
            <div className="rounded-xl border border-slate-800/80 bg-[#070e20] p-3">
              <dt className="text-[11px] text-slate-400">Batch avg</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
                {week.batchAvgHours.toFixed(1)}h
              </dd>
            </div>
            <div className="rounded-xl border border-slate-800/80 bg-[#070e20] p-3">
              <dt className="text-[11px] text-slate-400">90th pct</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
                {week.p90Hours.toFixed(1)}h
              </dd>
            </div>
            <div className="rounded-xl border border-slate-800/80 bg-[#070e20] p-3">
              <dt className="text-[11px] text-slate-400">Over cap</dt>
              <dd
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  week.studentsOverCap > 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {week.studentsOverCap}
              </dd>
            </div>
          </dl>

          {/* Contributing deadlines */}
          <section>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold tracking-tight text-slate-50">
                Deadlines Contributing Load
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {contributingTasks.length}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Includes tasks due later whose lead-up ramp spills into Week {week.weekIndex}.
            </p>
            {contributingTasks.length === 0 ? (
              <div className="mt-3 rounded-xl border border-slate-800/75 bg-[#070e20]">
                <EmptyRadarState
                  compact
                  tone="neutral"
                  title="Quiet week"
                  description={`No tasks contribute workload to Week ${week.weekIndex}.`}
                />
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-slate-800/65 rounded-xl border border-slate-800/80 bg-[#070e20] px-4">
                {contributingTasks.map((t) => {
                  const course = courseById.get(t.courseId);
                  const eff = report.effectiveHoursByTask[t.id] ?? t.effortHours;
                  const isDueHere = dueSet.has(t.id);
                  return (
                    <li key={t.id} className="flex items-start justify-between gap-3 py-3.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-slate-100">
                          {!t.movable && (
                            <Lock
                              className="h-3.5 w-3.5 shrink-0 text-amber-400"
                              aria-label="Fixed deadline"
                            />
                          )}
                          <span className="truncate">{t.title}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                          <span className="font-mono text-slate-300">
                            {course?.code ?? t.courseId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{TASK_TYPE_LABELS[t.type]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            Due {formatWeekdayShort(t.dueDate)} {formatShortDate(t.dueDate)}
                          </span>
                          {!isDueHere && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-cyan-300">Lead-up overlap</span>
                            </>
                          )}
                        </div>
                        {!t.movable && t.lockedReason && (
                          <p className="mt-1 text-[11px] text-amber-300/90">
                            Locked: {t.lockedReason}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <div className="text-right font-mono text-xs tabular-nums">
                          <div className="font-semibold text-slate-100">{eff.toFixed(1)}h</div>
                          {Math.abs(eff - t.effortHours) > 0.05 && (
                            <div className="text-[10px] text-cyan-300/80">
                              est {t.effortHours}h
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onEditTask(t);
                          }}
                          className="cwr-btn-secondary inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:border-cyan-400/60 hover:text-cyan-300"
                          aria-label={`Edit ${t.title} in Faculty view`}
                          title="Edit in Faculty composer"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Overloaded students */}
          <section>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold tracking-tight text-slate-50">
                Overloaded Students
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {rankedStudents.length}
              </span>
            </div>
            {rankedStudents.length === 0 ? (
              <div className="mt-3 rounded-xl border border-slate-800/75 bg-[#070e20]">
                <EmptyRadarState
                  compact
                  tone="emerald"
                  title="All students under cap"
                  description={`Zero students exceed the ${weeklyCapHours}h weekly cap in Week ${week.weekIndex}.`}
                />
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-slate-800/60 rounded-xl border border-slate-800/80 bg-[#070e20] px-2">
                {rankedStudents.slice(0, 24).map(({ student, weekLoad }) => (
                  <li key={student.studentId}>
                    <button
                      type="button"
                      onClick={() => onSelectStudent(student.studentId)}
                      className="group flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2.5 text-left text-xs transition-colors duration-200 hover:bg-slate-800/45"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100">
                          {student.studentName}{' '}
                          <span className="font-mono text-slate-500">{student.studentId}</span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-400">
                          {student.electiveComboLabel}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                        <div className="text-right">
                          <span className="font-semibold text-rose-400">
                            {weekLoad.hours.toFixed(1)}h
                          </span>
                          <span className="ml-1.5 text-[11px] text-rose-300/80">
                            +{weekLoad.excessHours.toFixed(1)}h
                          </span>
                        </div>
                        <ChevronRight
                          className="h-3.5 w-3.5 text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-300"
                          aria-hidden="true"
                        />
                      </div>
                    </button>
                  </li>
                ))}
                {rankedStudents.length > 24 && (
                  <li className="py-3 text-center text-xs text-slate-400">
                    Showing top 24 of {rankedStudents.length} overloaded students.
                  </li>
                )}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
