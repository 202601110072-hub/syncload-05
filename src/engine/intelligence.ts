import type {
  Course,
  FacultyMember,
  SemesterLoadReport,
  Settings,
  Task,
} from './types';

export type RiskTier = 'low' | 'moderate' | 'high' | 'critical';

export interface WeekRiskAssessment {
  weekIndex: number;
  startDate: string;
  endDate: string;
  riskTier: RiskTier;
  riskLabel: 'Low' | 'Moderate' | 'High' | 'Critical';
  peakHours: number;
  batchAvgHours: number;
  studentsOverCap: number;
  overCapSharePct: number;
  dueCount: number;
  contributingCount: number;
  studentDaysOverCap: number;
  isHiddenCrunch: boolean;
  subjectClusters: { courseCode: string; dueCount: number }[];
  facultyClusters: { facultyName: string; dueCount: number }[];
  factors: string[];
}

export interface DeadlineIntelligenceReport {
  overallRisk: RiskTier;
  overallLabel: 'Low' | 'Moderate' | 'High' | 'Critical';
  countsByTier: Record<RiskTier, number>;
  weeks: WeekRiskAssessment[];
  topAlerts: WeekRiskAssessment[];
  disclaimer: string;
}

export const RISK_DISCLAIMER =
  'Risk classifications are deterministic analytical indicators derived from estimated task effort, lead-up ramp overlap, and configured caps — not guaranteed outcome predictions.';

function tierLabel(tier: RiskTier): 'Low' | 'Moderate' | 'High' | 'Critical' {
  switch (tier) {
    case 'critical':
      return 'Critical';
    case 'high':
      return 'High';
    case 'moderate':
      return 'Moderate';
    case 'low':
      return 'Low';
  }
}

/**
 * Classifies every semester week into Low / Moderate / High / Critical risk
 * with transparent, auditable contributing factors covering:
 * - multiple submissions concentrated in the same week
 * - high workload periods relative to weekly cap
 * - subject-wise deadline clustering
 * - faculty assessment concentration
 * - individual student overload & hidden elective crunches
 */
export function computeDeadlineIntelligence(
  report: SemesterLoadReport,
  tasks: readonly Task[],
  courses: readonly Course[],
  faculty: readonly FacultyMember[],
  settings: Settings,
): DeadlineIntelligenceReport {
  const cap = Math.max(1, settings.weeklyCapHours);
  const totalStudents = report.studentList.length;
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const facultyById = new Map(faculty.map((f) => [f.id, f]));

  const countsByTier: Record<RiskTier, number> = {
    low: 0,
    moderate: 0,
    high: 0,
    critical: 0,
  };

  const weeks: WeekRiskAssessment[] = report.weeks.map((w) => {
    const peakRatio = w.peakStudentHours / cap;
    const overCapSharePct =
      totalStudents > 0 ? Math.round((w.studentsOverCap / totalStudents) * 100) : 0;

    // Subject & faculty concentration inside due tasks
    const dueBySubject = new Map<string, number>();
    const dueByFaculty = new Map<string, number>();
    for (const tid of w.taskIdsDue) {
      const t = taskById.get(tid);
      if (!t) continue;
      const course = courseById.get(t.courseId);
      const code = course?.code ?? t.courseId;
      dueBySubject.set(code, (dueBySubject.get(code) ?? 0) + 1);
      if (course) {
        const fname = facultyById.get(course.facultyId)?.name ?? course.facultyId;
        dueByFaculty.set(fname, (dueByFaculty.get(fname) ?? 0) + 1);
      }
    }

    const subjectClusters = Array.from(dueBySubject.entries())
      .filter(([, cnt]) => cnt >= 2)
      .map(([courseCode, dueCount]) => ({ courseCode, dueCount }))
      .sort((a, b) => b.dueCount - a.dueCount);

    const facultyClusters = Array.from(dueByFaculty.entries())
      .filter(([, cnt]) => cnt >= 2)
      .map(([facultyName, dueCount]) => ({ facultyName, dueCount }))
      .sort((a, b) => b.dueCount - a.dueCount);

    const factors: string[] = [];

    if (w.studentsOverCap > 0) {
      factors.push(
        `${w.studentsOverCap} of ${totalStudents} student${totalStudents === 1 ? '' : 's'} (${overCapSharePct}%) exceed the ${settings.weeklyCapHours}h weekly cap (peak ${w.peakStudentHours.toFixed(1)}h).`,
      );
    } else if (peakRatio >= 0.85) {
      factors.push(
        `Peak student load reaches ${w.peakStudentHours.toFixed(1)}h (${Math.round(peakRatio * 100)}% of ${settings.weeklyCapHours}h cap).`,
      );
    }

    if (w.isHiddenCrunch) {
      factors.push(
        `Hidden elective spike: cohort average looks safe (${w.batchAvgHours.toFixed(1)}h <= ${settings.weeklyCapHours}h) while ${w.studentsOverCap} elective students are overloaded.`,
      );
    }

    if (w.taskIdsDue.length >= 4) {
      factors.push(
        `${w.taskIdsDue.length} submissions concentrated due in this single week (${w.taskIdsContributing.length} overlapping lead-up ramps).`,
      );
    } else if (w.taskIdsDue.length >= 2) {
      factors.push(
        `${w.taskIdsDue.length} deadlines land in the same week (${w.taskIdsContributing.length} total tasks ramping).`,
      );
    } else if (w.taskIdsContributing.length >= 4) {
      factors.push(
        `${w.taskIdsContributing.length} tasks have overlapping lead-up ramp windows here even with ${w.taskIdsDue.length} direct due date${w.taskIdsDue.length === 1 ? '' : 's'}.`,
      );
    }

    for (const sc of subjectClusters) {
      factors.push(`Subject clustering: ${sc.courseCode} has ${sc.dueCount} deadlines due in the same week.`);
    }
    for (const fc of facultyClusters) {
      factors.push(`Faculty concentration: ${fc.facultyName} scheduled ${fc.dueCount} due dates in Week ${w.weekIndex}.`);
    }

    if (w.studentDaysOverCap > 0) {
      factors.push(
        `${w.studentDaysOverCap} student-day${w.studentDaysOverCap === 1 ? '' : 's'} exceed the ${settings.dailyCapHours}h daily cap.`,
      );
    }

    // Transparent rule-based 4-tier classification (no opaque score magic)
    let riskTier: RiskTier = 'low';
    if (
      peakRatio >= 1.25 ||
      overCapSharePct >= 50 ||
      (w.studentsOverCap > 0 && w.taskIdsDue.length >= 5)
    ) {
      riskTier = 'critical';
    } else if (
      w.studentsOverCap > 0 ||
      w.isHiddenCrunch ||
      peakRatio >= 1.0 + 1e-4
    ) {
      riskTier = 'high';
    } else if (
      peakRatio >= 0.8 ||
      w.taskIdsDue.length >= 3 ||
      subjectClusters.length > 0 ||
      facultyClusters.length > 0 ||
      w.studentDaysOverCap > 0
    ) {
      riskTier = 'moderate';
    }

    if (factors.length === 0) {
      factors.push(
        w.peakStudentHours > 0
          ? `Balanced load: peak ${w.peakStudentHours.toFixed(1)}h is well below the ${settings.weeklyCapHours}h weekly cap.`
          : 'No scheduled task effort in this week.',
      );
    }

    countsByTier[riskTier] += 1;

    return {
      weekIndex: w.weekIndex,
      startDate: w.startDate,
      endDate: w.endDate,
      riskTier,
      riskLabel: tierLabel(riskTier),
      peakHours: Math.round(w.peakStudentHours * 10) / 10,
      batchAvgHours: Math.round(w.batchAvgHours * 10) / 10,
      studentsOverCap: w.studentsOverCap,
      overCapSharePct,
      dueCount: w.taskIdsDue.length,
      contributingCount: w.taskIdsContributing.length,
      studentDaysOverCap: w.studentDaysOverCap,
      isHiddenCrunch: w.isHiddenCrunch,
      subjectClusters,
      facultyClusters,
      factors,
    };
  });

  const overallRisk: RiskTier =
    countsByTier.critical > 0
      ? 'critical'
      : countsByTier.high > 0
        ? 'high'
        : countsByTier.moderate > 0
          ? 'moderate'
          : 'low';

  const tierRank: Record<RiskTier, number> = {
    critical: 3,
    high: 2,
    moderate: 1,
    low: 0,
  };

  const topAlerts = weeks
    .filter((w) => w.riskTier !== 'low')
    .sort(
      (a, b) =>
        tierRank[b.riskTier] - tierRank[a.riskTier] ||
        b.studentsOverCap - a.studentsOverCap ||
        b.peakHours - a.peakHours,
    );

  return {
    overallRisk,
    overallLabel: tierLabel(overallRisk),
    countsByTier,
    weeks,
    topAlerts,
    disclaimer: RISK_DISCLAIMER,
  };
}
