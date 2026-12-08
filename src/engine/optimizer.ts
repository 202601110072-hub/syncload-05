import { computeCalibrations, getEffectiveHours } from './calibration';
import { getValidCandidateDates } from './clash';
import { OPTIMIZER_CONFIG } from './config';
import { diffDays, formatShortDate, getWeekIndex } from './dateUtils';
import { computeSemesterLoad } from './load';
import { computeHeadlineMetrics, round2 } from './metrics';
import { spreadTaskHours } from './spread';
import type {
  ActualLog,
  Course,
  FlattenResult,
  HeadlineMetrics,
  OptimizerMove,
  SemesterLoadReport,
  Settings,
  Student,
  Task,
  UnresolvableConstraint,
  WeekAggregate,
} from './types';

const EPS = 1e-6;

interface ScheduleObjective {
  studentWeeksOverCap: number;
  peakWeeklyLoad: number;
  totalExcessHours: number;
  studentsOverCapUnique: number;
  studentDaysOverCap: number;
}

function getObjective(metrics: HeadlineMetrics): ScheduleObjective {
  return {
    studentWeeksOverCap: metrics.studentWeeksOverCap,
    peakWeeklyLoad: metrics.peakWeeklyLoad,
    totalExcessHours: metrics.totalExcessHours,
    studentsOverCapUnique: metrics.studentsOverCapUnique,
    studentDaysOverCap: metrics.studentDaysOverCap,
  };
}

/**
 * Returns < 0 if `a` is strictly better (less overload) than `b`.
 * Guarantees the greedy optimizer never accepts a move that increases overload.
 */
function compareObjectives(a: ScheduleObjective, b: ScheduleObjective): number {
  if (a.studentWeeksOverCap !== b.studentWeeksOverCap) {
    return a.studentWeeksOverCap - b.studentWeeksOverCap;
  }
  if (Math.abs(a.peakWeeklyLoad - b.peakWeeklyLoad) > EPS) {
    return a.peakWeeklyLoad - b.peakWeeklyLoad;
  }
  if (Math.abs(a.totalExcessHours - b.totalExcessHours) > EPS) {
    return a.totalExcessHours - b.totalExcessHours;
  }
  if (a.studentsOverCapUnique !== b.studentsOverCapUnique) {
    return a.studentsOverCapUnique - b.studentsOverCapUnique;
  }
  return a.studentDaysOverCap - b.studentDaysOverCap;
}

function rankWorstWeeks(weeks: readonly WeekAggregate[]): WeekAggregate[] {
  return [...weeks]
    .filter((w) => w.studentsOverCap > 0 || w.peakStudentHours > 0)
    .sort((a, b) => {
      if (b.studentsOverCap !== a.studentsOverCap) {
        return b.studentsOverCap - a.studentsOverCap;
      }
      if (Math.abs(b.peakStudentHours - a.peakStudentHours) > EPS) {
        return b.peakStudentHours - a.peakStudentHours;
      }
      if (Math.abs(b.totalExcessHours - a.totalExcessHours) > EPS) {
        return b.totalExcessHours - a.totalExcessHours;
      }
      return a.weekIndex - b.weekIndex;
    });
}

function buildMoveReason(
  courseCode: string,
  fromDate: string,
  toDate: string,
  fromWeek: number,
  toWeek: number,
  worstWeek: WeekAggregate,
  studentsRelieved: number,
  peakReduction: number,
  excessReduction: number,
): string {
  const direction = diffDays(toDate, fromDate) > 0 ? 'later' : 'earlier';
  const days = Math.abs(diffDays(toDate, fromDate));
  const weekPhrase =
    fromWeek === toWeek
      ? `within Week ${fromWeek}`
      : `from Week ${fromWeek} to Week ${toWeek}`;

  const impactParts: string[] = [];
  if (studentsRelieved > 0) {
    impactParts.push(
      `relieves ${studentsRelieved} overloaded student-week${studentsRelieved === 1 ? '' : 's'}`,
    );
  }
  if (peakReduction >= 0.1) {
    impactParts.push(`cuts peak load by ${peakReduction.toFixed(1)}h`);
  }
  if (excessReduction >= 0.1 && impactParts.length < 2) {
    impactParts.push(`removes ${excessReduction.toFixed(1)}h excess load`);
  }

  const impactText =
    impactParts.length > 0
      ? impactParts.join(' and ')
      : 'balances daily lead-up ramp across adjacent days';

  const context = worstWeek.isHiddenCrunch
    ? `hidden elective crunch in Week ${worstWeek.weekIndex}`
    : `Week ${worstWeek.weekIndex} peak`;

  return `Shifted ${courseCode} ${days}d ${direction} (${formatShortDate(fromDate)} → ${formatShortDate(toDate)}, ${weekPhrase}) to ease ${context}; ${impactText}.`;
}

interface TaskDeltaSlot {
  dayIdx: number;
  weekIdx: number;
  hours: number;
}

function buildTaskSlots(
  task: Pick<Task, 'type' | 'dueDate' | 'effortHours'>,
  effectiveHours: number,
  settings: Settings,
): TaskDeltaSlot[] {
  const totalDays = settings.totalWeeks * 7;
  const pts = spreadTaskHours(task, effectiveHours, settings);
  const out: TaskDeltaSlot[] = [];
  for (const pt of pts) {
    const dayIdx = diffDays(pt.date, settings.semesterStartDate);
    if (dayIdx < 0 || dayIdx >= totalDays) continue;
    out.push({
      dayIdx,
      weekIdx: Math.floor(dayIdx / 7),
      hours: pt.hours,
    });
  }
  return out;
}

/**
 * Fast, exact, allocation-light evaluation of the global objective after
 * tentatively shifting one task from `oldSlots` to `newSlots`.
 */
function evaluateFastSwap(
  studentCount: number,
  totalWeeks: number,
  totalDays: number,
  enrolledIndices: readonly number[],
  dayLoads: Float64Array,
  weekLoads: Float64Array,
  oldSlots: readonly TaskDeltaSlot[],
  newSlots: readonly TaskDeltaSlot[],
  weeklyCap: number,
  dailyCap: number,
): ScheduleObjective {
  // Apply delta in-place
  for (let i = 0; i < enrolledIndices.length; i++) {
    const s = enrolledIndices[i];
    const dBase = s * totalDays;
    const wBase = s * totalWeeks;
    for (let j = 0; j < oldSlots.length; j++) {
      const sl = oldSlots[j];
      dayLoads[dBase + sl.dayIdx] -= sl.hours;
      weekLoads[wBase + sl.weekIdx] -= sl.hours;
    }
    for (let j = 0; j < newSlots.length; j++) {
      const sl = newSlots[j];
      dayLoads[dBase + sl.dayIdx] += sl.hours;
      weekLoads[wBase + sl.weekIdx] += sl.hours;
    }
  }

  let studentWeeksOverCap = 0;
  let peakWeeklyLoad = 0;
  let totalExcessHours = 0;
  let studentsOverCapUnique = 0;
  let studentDaysOverCap = 0;

  const wCapTol = weeklyCap + 1e-9;
  const dCapTol = dailyCap + 1e-9;

  for (let s = 0; s < studentCount; s++) {
    const wBase = s * totalWeeks;
    let studentOver = false;
    for (let w = 0; w < totalWeeks; w++) {
      const h = weekLoads[wBase + w];
      if (h > peakWeeklyLoad) peakWeeklyLoad = h;
      if (h > wCapTol) {
        studentWeeksOverCap++;
        totalExcessHours += h - weeklyCap;
        studentOver = true;
      }
    }
    if (studentOver) studentsOverCapUnique++;

    const dBase = s * totalDays;
    for (let d = 0; d < totalDays; d++) {
      if (dayLoads[dBase + d] > dCapTol) {
        studentDaysOverCap++;
      }
    }
  }

  // Revert delta in-place
  for (let i = 0; i < enrolledIndices.length; i++) {
    const s = enrolledIndices[i];
    const dBase = s * totalDays;
    const wBase = s * totalWeeks;
    for (let j = 0; j < newSlots.length; j++) {
      const sl = newSlots[j];
      dayLoads[dBase + sl.dayIdx] -= sl.hours;
      weekLoads[wBase + sl.weekIdx] -= sl.hours;
    }
    for (let j = 0; j < oldSlots.length; j++) {
      const sl = oldSlots[j];
      dayLoads[dBase + sl.dayIdx] += sl.hours;
      weekLoads[wBase + sl.weekIdx] += sl.hours;
    }
  }

  return {
    studentWeeksOverCap,
    peakWeeklyLoad: round2(peakWeeklyLoad),
    totalExcessHours: round2(totalExcessHours),
    studentsOverCapUnique,
    studentDaysOverCap,
  };
}

/**
 * Greedy semester peak-flattening optimizer:
 * - Finds the worst overloaded week (falling back to next worst if no movable task improves it).
 * - Tries shifting each movable task contributing to that week to each valid candidate date
 *   within ±moveWindowDays (skipping weekends, holidays, past dates, and out-of-semester dates).
 * - Never moves tasks where `movable === false`.
 * - Accepts the move with the largest strict improvement.
 * - Stops when no move strictly improves the schedule or after `maxMoves` (default 12).
 */
export function flattenPeaks(
  tasks: readonly Task[],
  students: readonly Student[],
  courses: readonly Course[],
  logs: readonly ActualLog[],
  settings: Settings,
  maxMoves: number = OPTIMIZER_CONFIG.maxMoves,
): FlattenResult {
  const courseById = new Map<string, Course>();
  for (const c of courses) {
    courseById.set(c.id, c);
  }

  const beforeTasks = tasks.map((t) => ({ ...t }));
  const beforeReport = computeSemesterLoad(
    students,
    courses,
    beforeTasks,
    logs,
    settings,
  );
  const beforeMetrics = computeHeadlineMetrics(beforeReport, 0);

  // Calibrations depend on (courseId, taskType) and actual logs — invariant to dueDate shifts
  const calibrations = computeCalibrations(beforeTasks, logs);
  const effectiveByTaskId = new Map<string, number>();
  for (const t of beforeTasks) {
    effectiveByTaskId.set(t.id, getEffectiveHours(t, calibrations));
  }

  const totalWeeks = settings.totalWeeks;
  const totalDays = totalWeeks * 7;
  const studentCount = students.length;

  // Map courseId -> enrolled student indices
  const enrolledByCourse = new Map<string, number[]>();
  for (let s = 0; s < studentCount; s++) {
    const uniqueCourses = new Set(students[s].courseIds);
    for (const cId of uniqueCourses) {
      let arr = enrolledByCourse.get(cId);
      if (!arr) {
        arr = [];
        enrolledByCourse.set(cId, arr);
      }
      arr.push(s);
    }
  }

  // Flat typed arrays for sub-millisecond candidate evaluations
  const dayLoads = new Float64Array(studentCount * totalDays);
  const weekLoads = new Float64Array(studentCount * totalWeeks);
  const currentSlotsByTask = new Map<string, TaskDeltaSlot[]>();

  for (const t of beforeTasks) {
    const slots = buildTaskSlots(t, effectiveByTaskId.get(t.id) ?? t.effortHours, settings);
    currentSlotsByTask.set(t.id, slots);
    const enrolled = enrolledByCourse.get(t.courseId) ?? [];
    for (let i = 0; i < enrolled.length; i++) {
      const s = enrolled[i];
      const dBase = s * totalDays;
      const wBase = s * totalWeeks;
      for (let j = 0; j < slots.length; j++) {
        dayLoads[dBase + slots[j].dayIdx] += slots[j].hours;
        weekLoads[wBase + slots[j].weekIdx] += slots[j].hours;
      }
    }
  }

  let currentTasks = tasks.map((t) => ({ ...t }));
  let currentReport: SemesterLoadReport = beforeReport;
  let currentMetrics: HeadlineMetrics = beforeMetrics;
  let currentObj = getObjective(currentMetrics);

  const moves: OptimizerMove[] = [];
  const originalDueByTask = new Map<string, string>();
  const candidatesByTask = new Map<
    string,
    { date: string; slots: TaskDeltaSlot[] }[]
  >();

  for (const t of beforeTasks) {
    originalDueByTask.set(t.id, t.dueDate);
    if (t.movable) {
      const eff = effectiveByTaskId.get(t.id) ?? t.effortHours;
      const valid = getValidCandidateDates(t.dueDate, settings, true);
      candidatesByTask.set(
        t.id,
        valid.map((v) => ({
          date: v.date,
          slots: buildTaskSlots({ ...t, dueDate: v.date }, eff, settings),
        })),
      );
    }
  }

  const limit = Math.max(0, Math.round(maxMoves));

  for (let step = 1; step <= limit; step++) {
    const rankedWeeks = rankWorstWeeks(currentReport.weeks);
    if (rankedWeeks.length === 0) break;

    interface BestChoice {
      task: Task;
      toDate: string;
      toSlots: TaskDeltaSlot[];
      distanceFromCurrent: number;
      nextObj: ScheduleObjective;
      worstWeek: WeekAggregate;
    }

    const pickBestForStep = (): BestChoice | null => {
      let best: BestChoice | null = null;
      const candidateWeeks = rankedWeeks.filter((w) => w.studentsOverCap > 0);
      const weeksToInspect =
        candidateWeeks.length > 0 ? candidateWeeks : rankedWeeks.slice(0, 2);

      for (const worstWeek of weeksToInspect) {
        const contributingIds = new Set(worstWeek.taskIdsContributing);
        const movableTasks = currentTasks.filter(
          (t) => t.movable && contributingIds.has(t.id),
        );

        for (const task of movableTasks) {
          const oldSlots = currentSlotsByTask.get(task.id) ?? [];
          const enrolled = enrolledByCourse.get(task.courseId) ?? [];
          if (enrolled.length === 0) continue;
          const candidates = candidatesByTask.get(task.id) ?? [];

          for (const cand of candidates) {
            if (cand.date === task.dueDate) continue;

            const nextObj = evaluateFastSwap(
              studentCount,
              totalWeeks,
              totalDays,
              enrolled,
              dayLoads,
              weekLoads,
              oldSlots,
              cand.slots,
              settings.weeklyCapHours,
              settings.dailyCapHours,
            );

            if (compareObjectives(nextObj, currentObj) >= 0) continue;

            const dist = Math.abs(diffDays(cand.date, task.dueDate));
            if (best === null) {
              best = {
                task,
                toDate: cand.date,
                toSlots: cand.slots,
                distanceFromCurrent: dist,
                nextObj,
                worstWeek,
              };
            } else {
              const cmp = compareObjectives(nextObj, best.nextObj);
              if (
                cmp < 0 ||
                (cmp === 0 && dist < best.distanceFromCurrent) ||
                (cmp === 0 &&
                  dist === best.distanceFromCurrent &&
                  task.id.localeCompare(best.task.id) < 0)
              ) {
                best = {
                  task,
                  toDate: cand.date,
                  toSlots: cand.slots,
                  distanceFromCurrent: dist,
                  nextObj,
                  worstWeek,
                };
              }
            }
          }
        }

        if (best !== null) return best;
      }

      return best;
    };

    const chosen = pickBestForStep();
    if (chosen === null) break;

    currentSlotsByTask.set(chosen.task.id, chosen.toSlots);

    const nextTasks = currentTasks.map((t) =>
      t.id === chosen.task.id ? { ...t, dueDate: chosen.toDate } : t,
    );
    const nextReport = computeSemesterLoad(
      students,
      courses,
      nextTasks,
      logs,
      settings,
    );

    // Re-sync typed load arrays from the exact committed report to eliminate any
    // accumulated IEEE-754 drift across tentative add/subtract evaluations.
    for (let s = 0; s < studentCount; s++) {
      const summary = nextReport.studentList[s];
      const dBase = s * totalDays;
      const wBase = s * totalWeeks;
      for (let w = 0; w < totalWeeks; w++) {
        const sw = summary.weeks[w];
        weekLoads[wBase + w] = sw.hours;
        for (let d = 0; d < 7; d++) {
          dayLoads[dBase + w * 7 + d] = sw.days[d].hours;
        }
      }
    }

    const stepDistinctMoved = nextTasks.filter(
      (t) => t.dueDate !== originalDueByTask.get(t.id),
    ).length;
    const nextMetrics = computeHeadlineMetrics(nextReport, stepDistinctMoved);

    const course = courseById.get(chosen.task.courseId);
    const fromWeek = getWeekIndex(chosen.task.dueDate, settings.semesterStartDate);
    const toWeek = getWeekIndex(chosen.toDate, settings.semesterStartDate);
    const studentsRelieved =
      currentMetrics.studentWeeksOverCap - nextMetrics.studentWeeksOverCap;
    const peakReduction = round2(
      currentMetrics.peakWeeklyLoad - nextMetrics.peakWeeklyLoad,
    );
    const excessReduction = round2(
      currentMetrics.totalExcessHours - nextMetrics.totalExcessHours,
    );

    const courseCode = course?.code ?? chosen.task.courseId;
    const courseName = course?.name ?? chosen.task.courseId;

    const originalWorstWeekPeak = round2(chosen.worstWeek.peakStudentHours);
    const updatedTargetWeek = nextReport.weeks.find(
      (w) => w.weekIndex === chosen.worstWeek.weekIndex,
    );
    const proposedWorstWeekPeak = round2(
      updatedTargetWeek?.peakStudentHours ?? nextMetrics.peakWeeklyLoad,
    );

    moves.push({
      step,
      taskId: chosen.task.id,
      taskTitle: chosen.task.title,
      courseId: chosen.task.courseId,
      courseCode,
      courseName,
      taskType: chosen.task.type,
      fromDate: chosen.task.dueDate,
      toDate: chosen.toDate,
      fromWeek,
      toWeek,
      offsetDays: diffDays(chosen.toDate, chosen.task.dueDate),
      targetWorstWeek: chosen.worstWeek.weekIndex,
      studentsRelieved,
      peakReductionHours: peakReduction,
      excessReductionHours: excessReduction,
      reason: buildMoveReason(
        courseCode,
        chosen.task.dueDate,
        chosen.toDate,
        fromWeek,
        toWeek,
        chosen.worstWeek,
        studentsRelieved,
        peakReduction,
        excessReduction,
      ),
      metricsAfter: nextMetrics,
      originalWeekPeakHours: originalWorstWeekPeak,
      proposedWeekPeakHours: proposedWorstWeekPeak,
      constraintsChecked: [
        `±${settings.moveWindowDays}d move window`,
        'non-weekend & non-holiday',
        'within semester term',
        'movable assessment',
      ],
      feasible: true,
    });

    currentTasks = nextTasks;
    currentReport = nextReport;
    currentMetrics = nextMetrics;
    currentObj = getObjective(nextMetrics);
  }

  // Transparent diagnostics for any remaining overloaded weeks or locked tasks inside them
  const unresolvableConstraints: UnresolvableConstraint[] = [];
  const seenLockedTaskIds = new Set<string>();
  const taskByIdFinal = new Map(currentTasks.map((t) => [t.id, t]));
  const hitMoveBudget = limit > 0 && moves.length >= limit;

  const remainingOverloadedWeeks = currentReport.weeks.filter(
    (w) => w.studentsOverCap > 0 || w.peakStudentHours > settings.weeklyCapHours + EPS,
  );

  for (const wk of remainingOverloadedWeeks) {
    const contributingTasks = wk.taskIdsContributing
      .map((id) => taskByIdFinal.get(id))
      .filter((t): t is Task => Boolean(t));

    const lockedInWeek = contributingTasks.filter((t) => !t.movable);
    const movableInWeek = contributingTasks.filter((t) => t.movable);

    for (const lt of lockedInWeek) {
      if (seenLockedTaskIds.has(lt.id)) continue;
      seenLockedTaskIds.add(lt.id);
      const courseCode = courseById.get(lt.courseId)?.code ?? lt.courseId;
      unresolvableConstraints.push({
        scope: 'task',
        id: lt.id,
        label: `${courseCode} · ${lt.title} (W${wk.weekIndex})`,
        constraintType: 'locked',
        reason: lt.lockedReason
          ? `Fixed constraint: ${lt.lockedReason}. Excluded from rescheduling candidates.`
          : 'Marked as fixed/non-movable assessment. Excluded from rescheduling candidates.',
      });
    }

    if (hitMoveBudget) {
      unresolvableConstraints.push({
        scope: 'week',
        id: `week-${wk.weekIndex}`,
        label: `Week ${wk.weekIndex} (peak ${round2(wk.peakStudentHours)}h, ${wk.studentsOverCap} over cap)`,
        constraintType: 'move_budget_reached',
        reason: `Reached the configured limit of ${limit} move${limit === 1 ? '' : 's'} before this week could be brought below the ${settings.weeklyCapHours}h weekly cap.`,
      });
    } else if (movableInWeek.length === 0) {
      unresolvableConstraints.push({
        scope: 'week',
        id: `week-${wk.weekIndex}`,
        label: `Week ${wk.weekIndex} (peak ${round2(wk.peakStudentHours)}h, ${wk.studentsOverCap} over cap)`,
        constraintType: 'locked',
        reason: `All ${contributingTasks.length} contributing assessment${contributingTasks.length === 1 ? '' : 's'} in Week ${wk.weekIndex} are locked and cannot be shifted.`,
      });
    } else {
      const hasAnyAltDate = movableInWeek.some((t) =>
        (candidatesByTask.get(t.id) ?? []).some((c) => c.date !== t.dueDate),
      );
      if (!hasAnyAltDate) {
        unresolvableConstraints.push({
          scope: 'week',
          id: `week-${wk.weekIndex}`,
          label: `Week ${wk.weekIndex} (peak ${round2(wk.peakStudentHours)}h, ${wk.studentsOverCap} over cap)`,
          constraintType: 'window_exhausted',
          reason: `No valid weekday, non-holiday, in-term alternative dates exist within ±${settings.moveWindowDays} days for the movable tasks contributing to Week ${wk.weekIndex}.`,
        });
      } else {
        unresolvableConstraints.push({
          scope: 'week',
          id: `week-${wk.weekIndex}`,
          label: `Week ${wk.weekIndex} (peak ${round2(wk.peakStudentHours)}h, ${wk.studentsOverCap} over cap)`,
          constraintType: 'no_improving_slot',
          reason: `Every valid ±${settings.moveWindowDays}-day date shift for movable tasks in Week ${wk.weekIndex} would increase or tie global student-weeks over cap or peak overload elsewhere.`,
        });
      }
    }
  }

  const distinctMoved = currentTasks.filter(
    (t) => t.dueDate !== originalDueByTask.get(t.id),
  ).length;
  const finalMetrics: HeadlineMetrics = {
    ...currentMetrics,
    tasksMoved: distinctMoved,
  };

  return {
    moves,
    beforeMetrics,
    afterMetrics: finalMetrics,
    beforeTasks,
    afterTasks: currentTasks,
    beforeReport,
    afterReport: currentReport,
    improved: moves.length > 0,
    unresolvableConstraints,
  };
}
