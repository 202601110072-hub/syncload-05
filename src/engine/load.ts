import { computeCalibrations, computeMedian, getEffectiveHours } from './calibration';
import { addDays, getWeekBounds, getWeekIndex } from './dateUtils';
import { spreadTaskHours } from './spread';
import type {
  ActualLog,
  Course,
  ElectiveClusterSummary,
  SemesterLoadReport,
  Settings,
  Student,
  StudentDayLoad,
  StudentLoadSummary,
  StudentTaskDayContribution,
  StudentWeekLoad,
  Task,
  WeekAggregate,
} from './types';

export function getStudentElectiveCombo(
  student: Student,
  courseById: Map<string, Course>,
): { key: string; label: string; courseIds: string[] } {
  const electives = student.courseIds
    .map((id) => courseById.get(id))
    .filter((c): c is Course => Boolean(c && c.isElective))
    .sort((a, b) => {
      if (a.electiveGroup !== b.electiveGroup) {
        return a.electiveGroup === 'dept' ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

  if (electives.length === 0) {
    return { key: 'CORE-ONLY', label: 'Core Only', courseIds: [] };
  }
  return {
    key: electives.map((e) => e.id).join('+'),
    label: electives.map((e) => e.name).join(' + '),
    courseIds: electives.map((e) => e.id),
  };
}

function computePercentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1),
  );
  return sorted[idx];
}

/**
 * Full per-student, per-day, per-week, and elective-cluster load analysis for a semester.
 */
export function computeSemesterLoad(
  students: readonly Student[],
  courses: readonly Course[],
  tasks: readonly Task[],
  logs: readonly ActualLog[],
  settings: Settings,
): SemesterLoadReport {
  const totalWeeks = settings.totalWeeks;
  const startDate = settings.semesterStartDate;
  const courseById = new Map<string, Course>();
  for (const c of courses) {
    courseById.set(c.id, c);
  }

  const calibrations = computeCalibrations(tasks, logs);
  const effectiveHoursByTask: Record<string, number> = {};

  // Group daily spread contributions by courseId -> date -> contributions[]
  const courseDayMap = new Map<string, Map<string, StudentTaskDayContribution[]>>();
  const weekTasksDue: Set<string>[] = Array.from({ length: totalWeeks }, () => new Set());
  const weekTasksContributing: Set<string>[] = Array.from({ length: totalWeeks }, () => new Set());

  for (const task of tasks) {
    const eff = getEffectiveHours(task, calibrations);
    effectiveHoursByTask[task.id] = eff;

    const dueWeek = getWeekIndex(task.dueDate, startDate);
    if (dueWeek >= 1 && dueWeek <= totalWeeks) {
      weekTasksDue[dueWeek - 1].add(task.id);
    }

    const spread = spreadTaskHours(task, eff, settings);
    let dateMap = courseDayMap.get(task.courseId);
    if (!dateMap) {
      dateMap = new Map();
      courseDayMap.set(task.courseId, dateMap);
    }

    for (const pt of spread) {
      const wk = getWeekIndex(pt.date, startDate);
      if (wk < 1 || wk > totalWeeks) continue;
      weekTasksContributing[wk - 1].add(task.id);
      let list = dateMap.get(pt.date);
      if (!list) {
        list = [];
        dateMap.set(pt.date, list);
      }
      list.push({
        taskId: task.id,
        courseId: task.courseId,
        title: task.title,
        type: task.type,
        hours: pt.hours,
        dueDate: task.dueDate,
      });
    }
  }

  // Pre-generate week date slots once
  const weekSlots = Array.from({ length: totalWeeks }, (_, wIdx) => {
    const weekIndex = wIdx + 1;
    const { startDate: ws, endDate: we } = getWeekBounds(weekIndex, startDate);
    const dates = Array.from({ length: 7 }, (__, d) => addDays(ws, d));
    return { weekIndex, startDate: ws, endDate: we, dates };
  });

  const studentRecords: Record<string, StudentLoadSummary> = {};
  const studentList: StudentLoadSummary[] = [];
  const comboByStudentId = new Map<string, { key: string; label: string; courseIds: string[] }>();

  for (const student of students) {
    const combo = getStudentElectiveCombo(student, courseById);
    comboByStudentId.set(student.id, combo);
    const enrolled = Array.from(new Set(student.courseIds));
    const weeks: StudentWeekLoad[] = new Array(totalWeeks);

    let peakWeeklyHours = 0;
    let peakWeekIndex = 1;
    let peakDailyHours = 0;
    let overloadedWeeksCount = 0;
    let overloadedDaysCount = 0;
    let totalExcessWeeklyHours = 0;

    for (let wIdx = 0; wIdx < totalWeeks; wIdx++) {
      const slot = weekSlots[wIdx];
      const days: StudentDayLoad[] = new Array(7);
      let weekHours = 0;
      let weekPeakDay = 0;
      let crunchDays = 0;

      for (let d = 0; d < 7; d++) {
        const date = slot.dates[d];
        const contributions: StudentTaskDayContribution[] = [];
        let dayHours = 0;

        for (const cId of enrolled) {
          const cDay = courseDayMap.get(cId)?.get(date);
          if (!cDay) continue;
          for (const item of cDay) {
            contributions.push(item);
            dayHours += item.hours;
          }
        }

        const overDailyCap = dayHours > settings.dailyCapHours + 1e-9;
        if (overDailyCap) {
          crunchDays++;
          overloadedDaysCount++;
        }
        if (dayHours > weekPeakDay) weekPeakDay = dayHours;
        if (dayHours > peakDailyHours) peakDailyHours = dayHours;
        weekHours += dayHours;

        days[d] = {
          date,
          weekIndex: slot.weekIndex,
          hours: dayHours,
          overDailyCap,
          contributions,
        };
      }

      const overWeeklyCap = weekHours > settings.weeklyCapHours + 1e-9;
      const excessHours = overWeeklyCap ? weekHours - settings.weeklyCapHours : 0;
      if (overWeeklyCap) {
        overloadedWeeksCount++;
        totalExcessWeeklyHours += excessHours;
      }
      if (weekHours > peakWeeklyHours) {
        peakWeeklyHours = weekHours;
        peakWeekIndex = slot.weekIndex;
      }

      weeks[wIdx] = {
        weekIndex: slot.weekIndex,
        startDate: slot.startDate,
        endDate: slot.endDate,
        hours: weekHours,
        overWeeklyCap,
        excessHours,
        peakDayHours: weekPeakDay,
        crunchDaysCount: crunchDays,
        days,
      };
    }

    const summary: StudentLoadSummary = {
      studentId: student.id,
      studentName: student.name,
      batch: student.batch,
      electiveComboKey: combo.key,
      electiveComboLabel: combo.label,
      weeks,
      peakWeeklyHours,
      peakWeekIndex,
      peakDailyHours,
      overloadedWeeksCount,
      overloadedDaysCount,
      totalExcessWeeklyHours,
      isOverloadedAnyWeek: overloadedWeeksCount > 0,
    };

    studentRecords[student.id] = summary;
    studentList.push(summary);
  }

  // Aggregate per-week metrics across all students
  const weeks: WeekAggregate[] = weekSlots.map((slot, wIdx) => {
    if (studentList.length === 0) {
      return {
        weekIndex: slot.weekIndex,
        startDate: slot.startDate,
        endDate: slot.endDate,
        batchAvgHours: 0,
        batchMedianHours: 0,
        p90Hours: 0,
        peakStudentHours: 0,
        peakStudentId: '',
        minStudentHours: 0,
        studentsOverCap: 0,
        overloadedStudentIds: [],
        totalExcessHours: 0,
        studentDaysOverCap: 0,
        taskIdsDue: Array.from(weekTasksDue[wIdx]),
        taskIdsContributing: Array.from(weekTasksContributing[wIdx]),
        isHiddenCrunch: false,
        status: 'safe',
      };
    }

    const hrs: number[] = new Array(studentList.length);
    let sum = 0;
    let peak = -1;
    let peakId = studentList[0].studentId;
    let min = Infinity;
    const overloadedIds: string[] = [];
    let totalExcess = 0;
    let daysOver = 0;

    for (let i = 0; i < studentList.length; i++) {
      const s = studentList[i];
      const sw = s.weeks[wIdx];
      hrs[i] = sw.hours;
      sum += sw.hours;
      if (sw.hours > peak) {
        peak = sw.hours;
        peakId = s.studentId;
      }
      if (sw.hours < min) min = sw.hours;
      if (sw.overWeeklyCap) {
        overloadedIds.push(s.studentId);
        totalExcess += sw.excessHours;
      }
      daysOver += sw.crunchDaysCount;
    }

    const sorted = [...hrs].sort((a, b) => a - b);
    const batchAvgHours = sum / studentList.length;
    const batchMedianHours = computeMedian(sorted);
    const p90Hours = computePercentile(sorted, 0.9);
    const studentsOverCap = overloadedIds.length;
    const isHiddenCrunch =
      batchAvgHours <= settings.weeklyCapHours && studentsOverCap >= 3;

    const status: WeekAggregate['status'] =
      studentsOverCap > 0
        ? 'overload'
        : peak >= settings.weeklyCapHours * 0.8
          ? 'caution'
          : 'safe';

    return {
      weekIndex: slot.weekIndex,
      startDate: slot.startDate,
      endDate: slot.endDate,
      batchAvgHours,
      batchMedianHours,
      p90Hours,
      peakStudentHours: peak,
      peakStudentId: peakId,
      minStudentHours: min === Infinity ? 0 : min,
      studentsOverCap,
      overloadedStudentIds: overloadedIds,
      totalExcessHours: totalExcess,
      studentDaysOverCap: daysOver,
      taskIdsDue: Array.from(weekTasksDue[wIdx]),
      taskIdsContributing: Array.from(weekTasksContributing[wIdx]),
      isHiddenCrunch,
      status,
    };
  });

  // Aggregate elective combination clusters for the 3D Student Constellation
  const clusterMap = new Map<
    string,
    { label: string; courseIds: string[]; members: StudentLoadSummary[] }
  >();

  for (const s of studentList) {
    const combo = comboByStudentId.get(s.studentId) ?? {
      key: s.electiveComboKey,
      label: s.electiveComboLabel,
      courseIds: [],
    };
    let entry = clusterMap.get(combo.key);
    if (!entry) {
      entry = { label: combo.label, courseIds: combo.courseIds, members: [] };
      clusterMap.set(combo.key, entry);
    }
    entry.members.push(s);
  }

  const hiddenWeekSet = new Set(
    weeks.filter((w) => w.isHiddenCrunch).map((w) => w.weekIndex),
  );

  const clusters: ElectiveClusterSummary[] = Array.from(clusterMap.entries())
    .map(([comboKey, entry]) => {
      const count = entry.members.length;
      let maxWeekly = 0;
      let sumPeak = 0;
      let overloadedCount = 0;
      let worstWeek = 1;
      let hiddenMemberCount = 0;

      for (const m of entry.members) {
        sumPeak += m.peakWeeklyHours;
        if (m.peakWeeklyHours > maxWeekly) {
          maxWeekly = m.peakWeeklyHours;
          worstWeek = m.peakWeekIndex;
        }
        if (m.isOverloadedAnyWeek) overloadedCount++;
        if (m.weeks.some((w) => w.overWeeklyCap && hiddenWeekSet.has(w.weekIndex))) {
          hiddenMemberCount++;
        }
      }

      return {
        comboKey,
        label: entry.label,
        courseIds: entry.courseIds,
        studentIds: entry.members.map((m) => m.studentId),
        studentCount: count,
        overloadedStudentCount: overloadedCount,
        maxWeeklyHours: maxWeekly,
        avgPeakWeeklyHours: count > 0 ? sumPeak / count : 0,
        worstWeekIndex: worstWeek,
        isHiddenRiskGroup: hiddenMemberCount >= 3,
      };
    })
    .sort((a, b) => {
      if (b.isHiddenRiskGroup !== a.isHiddenRiskGroup) {
        return Number(b.isHiddenRiskGroup) - Number(a.isHiddenRiskGroup);
      }
      if (b.overloadedStudentCount !== a.overloadedStudentCount) {
        return b.overloadedStudentCount - a.overloadedStudentCount;
      }
      return b.maxWeeklyHours - a.maxWeeklyHours;
    });

  return {
    students: studentRecords,
    studentList,
    weeks,
    clusters,
    calibrations,
    effectiveHoursByTask,
  };
}
