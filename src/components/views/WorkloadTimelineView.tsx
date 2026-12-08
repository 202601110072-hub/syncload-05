import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Lock,
  OctagonAlert,
  Search,
} from 'lucide-react';
import {
  TASK_TYPE_LABELS,
  diffDays,
  formatShortDate,
  getLeadDaysForType,
  getWeekIndex,
  type Course,
  type SemesterLoadReport,
  type Settings,
  type Task,
} from '../../engine';
import { EmptyRadarState } from '../ui/StatePrimitives';

interface WorkloadTimelineViewProps {
  tasks: Task[];
  courses: Course[];
  report: SemesterLoadReport;
  settings: Settings;
  onSelectWeek: (weekIndex: number) => void;
  onEditTask: (task: Task) => void;
}

type TrackFilter = 'all' | 'core' | 'elective' | string;
type LockFilter = 'all' | 'movable' | 'locked';

/**
 * Interactive 16-week cross-course lead-up ramp timeline.
 * Renders each task as a tapered horizontal ramp bar ending at its due date,
 * visualizing how effort accumulates BEFORE a deadline across courses.
 */
export function WorkloadTimelineView({
  tasks,
  courses,
  report,
  settings,
  onSelectWeek,
  onEditTask,
}: WorkloadTimelineViewProps) {
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [lockFilter, setLockFilter] = useState<LockFilter>('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses],
  );

  const totalDays = Math.max(7, settings.totalWeeks * 7);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks
      .filter((t) => {
        const course = courseById.get(t.courseId);
        if (trackFilter === 'core' && course?.isElective) return false;
        if (trackFilter === 'elective' && !course?.isElective) return false;
        if (
          trackFilter !== 'all' &&
          trackFilter !== 'core' &&
          trackFilter !== 'elective' &&
          t.courseId !== trackFilter
        ) {
          return false;
        }
        if (lockFilter === 'movable' && !t.movable) return false;
        if (lockFilter === 'locked' && t.movable) return false;
        if (q) {
          const hay = `${t.title} ${course?.code ?? ''} ${course?.name ?? ''} ${TASK_TYPE_LABELS[t.type]}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.courseId.localeCompare(b.courseId));
  }, [tasks, courseById, trackFilter, lockFilter, query]);

  const visibleTasks = expanded ? filteredTasks : filteredTasks.slice(0, 14);

  return (
    <section
      aria-label="Cross-course deadline lead-up timeline"
      className="cwr-card rounded-2xl p-6"
    >
      <div className="flex flex-col gap-4 border-b border-slate-800/75 pb-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-[-0.02em] text-slate-50">
            Interactive Workload Timeline (Lead-Up Ramps)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Each tapered bar spans the task&rsquo;s pre-deadline ramp window ending on its due date. Highlighted columns flag weeks above the {settings.weeklyCapHours}h cap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tasks..."
              aria-label="Search timeline tasks"
              className="cwr-input w-40 rounded-xl py-1.5 pr-3 pl-8 text-xs placeholder:text-slate-500"
            />
          </div>

          <select
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value)}
            aria-label="Filter timeline by course or track"
            className="cwr-input rounded-xl px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All courses ({courses.length})</option>
            <option value="core">Core courses only</option>
            <option value="elective">Electives only</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>

          <select
            value={lockFilter}
            onChange={(e) => setLockFilter(e.target.value as LockFilter)}
            aria-label="Filter timeline by movability"
            className="cwr-input rounded-xl px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All tasks</option>
            <option value="movable">Movable only</option>
            <option value="locked">Fixed / locked</option>
          </select>
        </div>
      </div>

      {filteredTasks.length === 0 ? (
        <EmptyRadarState
          compact
          tone="neutral"
          title="No matching deadlines"
          description="Adjust the course, movability, or search filter to display tasks on the timeline."
          action={
            <button
              type="button"
              onClick={() => {
                setTrackFilter('all');
                setLockFilter('all');
                setQuery('');
              }}
              className="cwr-btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              Reset filters
            </button>
          }
        />
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[820px]">
              {/* Header week scale */}
              <div className="grid grid-cols-[240px_1fr_68px] items-center border-b border-slate-800/75 pb-2 text-[10px] font-medium text-slate-400">
                <div className="pr-3">Task · Course</div>
                <div
                  className="grid"
                  style={{ gridTemplateColumns: `repeat(${settings.totalWeeks}, minmax(0, 1fr))` }}
                >
                  {report.weeks.map((w) => (
                    <button
                      key={w.weekIndex}
                      type="button"
                      onClick={() => onSelectWeek(w.weekIndex)}
                      className={`py-0.5 text-center font-mono transition-colors hover:text-cyan-300 ${
                        w.status === 'overload'
                          ? 'font-semibold text-rose-300'
                          : w.status === 'caution'
                            ? 'text-amber-300'
                            : 'text-slate-500'
                      }`}
                      title={`Week ${w.weekIndex}: ${w.peakStudentHours.toFixed(1)}h peak (${w.studentsOverCap} over cap)`}
                    >
                      W{w.weekIndex}
                    </button>
                  ))}
                </div>
                <div className="pl-2 text-right font-mono">Eff.</div>
              </div>

              {/* Timeline rows */}
              <ul className="divide-y divide-slate-800/45">
                {visibleTasks.map((t) => {
                  const course = courseById.get(t.courseId);
                  const eff = report.effectiveHoursByTask[t.id] ?? t.effortHours;
                  const leadDays = getLeadDaysForType(t.type, settings);
                  const dueDayIdx = diffDays(t.dueDate, settings.semesterStartDate);
                  const startDayIdx = dueDayIdx - leadDays + 1;
                  const clampedStart = Math.max(0, startDayIdx);
                  const clampedEnd = Math.min(totalDays - 1, dueDayIdx);
                  const inWindow = clampedEnd >= 0 && clampedStart < totalDays && clampedEnd >= clampedStart;

                  const leftPct = inWindow ? (clampedStart / totalDays) * 100 : 0;
                  const widthPct = inWindow
                    ? Math.max(1.3, ((clampedEnd - clampedStart + 1) / totalDays) * 100)
                    : 0;

                  const dueWeekIdx = getWeekIndex(t.dueDate, settings.semesterStartDate);
                  const weekAgg =
                    dueWeekIdx >= 1 && dueWeekIdx <= report.weeks.length
                      ? report.weeks[dueWeekIdx - 1]
                      : null;
                  const severity = weekAgg?.status ?? 'safe';

                  const barGradient = !t.movable
                    ? 'linear-gradient(90deg, rgba(245,158,11,0.16) 0%, rgba(245,158,11,0.88) 100%)'
                    : severity === 'overload'
                      ? 'linear-gradient(90deg, rgba(244,63,94,0.14) 0%, rgba(244,63,94,0.9) 100%)'
                      : severity === 'caution'
                        ? 'linear-gradient(90deg, rgba(245,158,11,0.14) 0%, rgba(245,158,11,0.8) 100%)'
                        : 'linear-gradient(90deg, rgba(34,211,238,0.14) 0%, rgba(16,185,129,0.82) 100%)';

                  const dueDotColor = !t.movable
                    ? 'bg-amber-300'
                    : severity === 'overload'
                      ? 'bg-rose-300'
                      : severity === 'caution'
                        ? 'bg-amber-300'
                        : 'bg-emerald-300';

                  return (
                    <li
                      key={t.id}
                      className="group grid grid-cols-[240px_1fr_68px] items-center py-2 text-xs transition-colors hover:bg-slate-800/30"
                    >
                      {/* Left metadata */}
                      <div className="flex min-w-0 items-center justify-between gap-2 pr-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {!t.movable ? (
                              <Lock
                                className="h-3 w-3 shrink-0 text-amber-400"
                                aria-label="Fixed deadline"
                              />
                            ) : severity === 'overload' ? (
                              <OctagonAlert
                                className="h-3 w-3 shrink-0 text-rose-400"
                                aria-label="Due in overloaded week"
                              />
                            ) : severity === 'caution' ? (
                              <AlertTriangle
                                className="h-3 w-3 shrink-0 text-amber-400"
                                aria-label="Due in near-cap week"
                              />
                            ) : (
                              <CheckCircle2
                                className="h-3 w-3 shrink-0 text-emerald-400/80"
                                aria-label="Due in healthy week"
                              />
                            )}
                            <span className="truncate font-medium text-slate-200 group-hover:text-slate-50">
                              {t.title}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 pl-4.5 font-mono text-[10px] text-slate-400">
                            <span>{course?.code ?? t.courseId}</span>
                            {course?.isElective && (
                              <span className="text-cyan-400">EL</span>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{formatShortDate(t.dueDate)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{leadDays}d</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onEditTask(t)}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 opacity-0 transition-all hover:bg-slate-800 hover:text-cyan-300 focus:opacity-100 group-hover:opacity-100"
                          aria-label={`Edit ${t.title} in Faculty view`}
                          title="Edit in Faculty composer"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>

                      {/* 16-week horizontal ramp track */}
                      <button
                        type="button"
                        onClick={() => {
                          if (dueWeekIdx >= 1 && dueWeekIdx <= report.weeks.length) {
                            onSelectWeek(dueWeekIdx);
                          }
                        }}
                        className="relative h-7 w-full rounded-md bg-[#020617]/80 text-left"
                        title={`${t.title} (${course?.code ?? t.courseId}) · ${leadDays}-day ramp ending ${formatShortDate(t.dueDate)} (W${dueWeekIdx}) · ${eff.toFixed(1)}h effective`}
                      >
                        {/* Background week gridlines & overload column shading */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 grid"
                          style={{
                            gridTemplateColumns: `repeat(${settings.totalWeeks}, minmax(0, 1fr))`,
                          }}
                        >
                          {report.weeks.map((w) => (
                            <div
                              key={w.weekIndex}
                              className={`border-r border-slate-800/45 last:border-r-0 ${
                                w.status === 'overload'
                                  ? 'bg-rose-500/[0.06]'
                                  : ''
                              }`}
                            />
                          ))}
                        </div>

                        {inWindow ? (
                          <div
                            className="absolute top-1.5 bottom-1.5 flex items-center justify-end rounded-sm transition-all duration-300"
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              background: barGradient,
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-full w-[2.5px] rounded-r-sm ${dueDotColor}`}
                            />
                          </div>
                        ) : (
                          <span className="absolute inset-y-0 left-2 flex items-center font-mono text-[10px] text-amber-300">
                            Outside semester window ({t.dueDate})
                          </span>
                        )}
                      </button>

                      {/* Effective hours */}
                      <div className="pl-2 text-right font-mono text-[11px] tabular-nums text-slate-300">
                        {eff.toFixed(1)}h
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-3.5 text-xs text-slate-400">
            <span className="font-mono text-[11px] tabular-nums">
              Showing {visibleTasks.length} of {filteredTasks.length} deadline
              {filteredTasks.length === 1 ? '' : 's'}
            </span>
            {filteredTasks.length > 14 && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="font-medium text-cyan-400 transition-colors hover:text-cyan-300"
              >
                {expanded
                  ? 'Show compact view (14 tasks)'
                  : `Show all ${filteredTasks.length} deadlines`}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
