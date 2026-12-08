import type { HeadlineMetrics, SemesterLoadReport } from './types';

/**
 * Computes all headline impact metrics purely from a SemesterLoadReport.
 * Nothing is hardcoded.
 */
export function computeHeadlineMetrics(
  report: SemesterLoadReport,
  tasksMoved: number = 0,
): HeadlineMetrics {
  let peakWeeklyLoad = 0;
  let peakWeekIndex = 1;
  let studentWeeksOverCap = 0;
  let crunchWeeksCount = 0;
  let hiddenCrunchWeeksCount = 0;
  let totalExcessHours = 0;
  let studentDaysOverCap = 0;
  let avgBatchPeakLoad = 0;

  const hiddenStudentIds = new Set<string>();

  for (const w of report.weeks) {
    if (w.peakStudentHours > peakWeeklyLoad) {
      peakWeeklyLoad = w.peakStudentHours;
      peakWeekIndex = w.weekIndex;
    }
    if (w.batchAvgHours > avgBatchPeakLoad) {
      avgBatchPeakLoad = w.batchAvgHours;
    }
    studentWeeksOverCap += w.studentsOverCap;
    if (w.studentsOverCap > 0) {
      crunchWeeksCount++;
    }
    if (w.isHiddenCrunch) {
      hiddenCrunchWeeksCount++;
      for (const sid of w.overloadedStudentIds) {
        hiddenStudentIds.add(sid);
      }
    }
    totalExcessHours += w.totalExcessHours;
    studentDaysOverCap += w.studentDaysOverCap;
  }

  let studentsOverCapUnique = 0;
  for (const s of report.studentList) {
    if (s.isOverloadedAnyWeek) studentsOverCapUnique++;
  }

  return {
    peakWeeklyLoad: round2(peakWeeklyLoad),
    peakWeekIndex,
    studentsOverCapUnique,
    studentWeeksOverCap,
    crunchWeeksCount,
    hiddenCrunchWeeksCount,
    hiddenOverloadedStudentsCount: hiddenStudentIds.size,
    totalExcessHours: round2(totalExcessHours),
    studentDaysOverCap,
    avgBatchPeakLoad: round2(avgBatchPeakLoad),
    tasksMoved,
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
