import { getWeekIndex } from './dateUtils';
import { computeSemesterLoad } from './load';
import { computeHeadlineMetrics } from './metrics';
import type { DatasetMetadataMaps } from './liveAdapter';
import type {
  ActualLog,
  Course,
  FacultyMember,
  HeadlineMetrics,
  SemesterLoadReport,
  Settings,
  Student,
  Task,
} from './types';

export interface AnalyticsFilterState {
  department: string; // 'all' | code
  semester: string; // 'all' | '5'
  section: string; // 'all' | 'A'
  subjectId: string; // 'all' | course.id
  weekNumber: string; // 'all' | '1'..'16'
  facultyId: string; // 'all' | faculty.id
}

export const DEFAULT_ANALYTICS_FILTERS: AnalyticsFilterState = {
  department: 'all',
  semester: 'all',
  section: 'all',
  subjectId: 'all',
  weekNumber: 'all',
  facultyId: 'all',
};

export function hasActiveAnalyticsFilters(filters: AnalyticsFilterState): boolean {
  return (
    filters.department !== 'all' ||
    filters.semester !== 'all' ||
    filters.section !== 'all' ||
    filters.subjectId !== 'all' ||
    filters.weekNumber !== 'all' ||
    filters.facultyId !== 'all'
  );
}

export interface AnalyticsFilterOptions {
  departments: string[];
  semesters: number[];
  sections: string[];
  subjects: { id: string; code: string; name: string }[];
  faculty: { id: string; name: string }[];
  weeks: number[];
}

export function extractFilterOptions(
  students: readonly Student[],
  faculty: readonly FacultyMember[],
  courses: readonly Course[],
  meta: DatasetMetadataMaps,
  totalWeeks: number,
): AnalyticsFilterOptions {
  const deptSet = new Set<string>();
  const semSet = new Set<number>();
  const secSet = new Set<string>();

  for (const s of students) {
    const m = meta.studentMeta[s.id];
    if (m) {
      deptSet.add(m.department);
      semSet.add(m.semester);
      secSet.add(m.section);
    }
  }
  for (const c of courses) {
    const m = meta.subjectMeta[c.id];
    if (m) {
      deptSet.add(m.department);
      semSet.add(m.semester);
    }
  }
  for (const f of faculty) {
    if (f.department) deptSet.add(f.department);
  }

  return {
    departments: Array.from(deptSet).sort(),
    semesters: Array.from(semSet).sort((a, b) => a - b),
    sections: Array.from(secSet).sort(),
    subjects: [...courses]
      .map((c) => ({ id: c.id, code: c.code, name: c.name }))
      .sort((a, b) => a.code.localeCompare(b.code)),
    faculty: [...faculty]
      .map((f) => ({ id: f.id, name: f.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    weeks: Array.from({ length: totalWeeks }, (_, i) => i + 1),
  };
}

export interface FilteredSliceResult {
  students: Student[];
  courses: Course[];
  tasks: Task[];
  logs: ActualLog[];
  report: SemesterLoadReport;
  metrics: HeadlineMetrics;
  activeWeekNumber: number | null;
}

/**
 * Applies interactive academic filters strictly to the active dataset
 * and recomputes loads using the real deterministic engine (no approximations).
 */
export function applyAnalyticsFilters(
  allStudents: readonly Student[],
  allCourses: readonly Course[],
  allTasks: readonly Task[],
  allLogs: readonly ActualLog[],
  settings: Settings,
  meta: DatasetMetadataMaps,
  filters: AnalyticsFilterState,
  tasksMovedCount: number,
): FilteredSliceResult {
  const courses = allCourses.filter((c) => {
    const cm = meta.subjectMeta[c.id];
    if (filters.subjectId !== 'all' && c.id !== filters.subjectId) return false;
    if (filters.facultyId !== 'all' && c.facultyId !== filters.facultyId) return false;
    if (filters.semester !== 'all' && cm && String(cm.semester) !== filters.semester) {
      return false;
    }
    // Note: Open electives stay visible when filtering a student department unless user picks subject directly
    if (
      filters.department !== 'all' &&
      cm &&
      cm.department !== filters.department &&
      c.electiveGroup !== 'open'
    ) {
      return false;
    }
    return true;
  });

  const allowedCourseIds = new Set(courses.map((c) => c.id));

  const students = allStudents
    .filter((s) => {
      const sm = meta.studentMeta[s.id];
      if (filters.department !== 'all' && sm && sm.department !== filters.department) {
        return false;
      }
      if (filters.semester !== 'all' && sm && String(sm.semester) !== filters.semester) {
        return false;
      }
      if (filters.section !== 'all' && sm && sm.section !== filters.section) {
        return false;
      }
      if (filters.subjectId !== 'all' && !s.courseIds.includes(filters.subjectId)) {
        return false;
      }
      if (
        filters.facultyId !== 'all' &&
        !s.courseIds.some((cid) => allowedCourseIds.has(cid))
      ) {
        return false;
      }
      return true;
    })
    .map((s) => ({
      ...s,
      courseIds: s.courseIds.filter((cid) => allowedCourseIds.has(cid)),
    }));

  const weekNum =
    filters.weekNumber !== 'all' ? Number(filters.weekNumber) : null;

  const tasks = allTasks.filter((t) => {
    if (!allowedCourseIds.has(t.courseId)) return false;
    if (weekNum !== null && Number.isInteger(weekNum)) {
      const dueWk = getWeekIndex(t.dueDate, settings.semesterStartDate);
      // Keep tasks due in the target week or whose lead-up can spill into the target week
      if (dueWk < weekNum || dueWk > weekNum + 2) return false;
    }
    return true;
  });

  const allowedTaskIds = new Set(tasks.map((t) => t.id));
  const logs = allLogs.filter((l) => allowedTaskIds.has(l.taskId));

  const report = computeSemesterLoad(students, courses, tasks, logs, settings);
  const metrics = computeHeadlineMetrics(report, tasksMovedCount);

  return {
    students,
    courses,
    tasks,
    logs,
    report,
    metrics,
    activeWeekNumber: weekNum,
  };
}

export interface ConcentrationBand {
  id: string;
  label: string;
  tone: 'emerald' | 'cyan' | 'amber' | 'rose';
  count: number;
  pct: number;
}

export interface FacultyDistributionRow {
  facultyId: string;
  name: string;
  department: string;
  courseCount: number;
  taskCount: number;
  movableCount: number;
  lockedCount: number;
  estimatedHours: number;
  effectiveHours: number;
  sharePct: number;
  peakWeekDueCount: number;
}

export interface SubjectWorkloadRow {
  courseId: string;
  code: string;
  name: string;
  isElective: boolean;
  enrolledCount: number;
  taskCount: number;
  estimatedHours: number;
  effectiveHours: number;
}

export interface DeadlineCollisionRow {
  weekIndex: number;
  startDate: string;
  dueCount: number;
  contributingCount: number;
  courseCodes: string[];
  peakHours: number;
  studentsOverCap: number;
}

export interface AcademicAnalyticsSummary {
  totalStudents: number;
  totalFaculty: number;
  activeAssignments: number;
  upcomingDeadlines: number;
  totalEstimatedHours: number;
  totalEffectiveHours: number;
  highRiskWeeksCount: number;
  concentrationBands: ConcentrationBand[];
  facultyDistribution: FacultyDistributionRow[];
  subjectDistribution: SubjectWorkloadRow[];
  collisions: DeadlineCollisionRow[];
}

export function computeAcademicAnalytics(
  students: readonly Student[],
  faculty: readonly FacultyMember[],
  courses: readonly Course[],
  tasks: readonly Task[],
  report: SemesterLoadReport,
  settings: Settings,
): AcademicAnalyticsSummary {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const totalStudents = students.length;
  const activeAssignments = tasks.length;
  const upcomingDeadlines = tasks.filter(
    (t) => t.dueDate >= settings.referenceDate,
  ).length;

  let totalEstimatedHours = 0;
  let totalEffectiveHours = 0;
  for (const t of tasks) {
    totalEstimatedHours += t.effortHours;
    totalEffectiveHours += report.effectiveHoursByTask[t.id] ?? t.effortHours;
  }

  // Student peak workload concentration bands
  const cap = Math.max(1, settings.weeklyCapHours);
  let bLow = 0;
  let bMod = 0;
  let bNear = 0;
  let bOver = 0;
  let bSevere = 0;

  for (const st of report.studentList) {
    const ratio = st.peakWeeklyHours / cap;
    if (ratio > 1.25) bSevere += 1;
    else if (ratio > 1.0 + 1e-4) bOver += 1;
    else if (ratio >= 0.85) bNear += 1;
    else if (ratio >= 0.6) bMod += 1;
    else bLow += 1;
  }

  const pctOf = (n: number) =>
    totalStudents > 0 ? Math.round((n / totalStudents) * 100) : 0;

  const concentrationBands: ConcentrationBand[] = [
    { id: 'low', label: '< 60% cap', tone: 'emerald', count: bLow, pct: pctOf(bLow) },
    { id: 'mod', label: '60–85% cap', tone: 'cyan', count: bMod, pct: pctOf(bMod) },
    { id: 'near', label: '85–100% cap', tone: 'amber', count: bNear, pct: pctOf(bNear) },
    { id: 'over', label: '100–125% cap', tone: 'rose', count: bOver, pct: pctOf(bOver) },
    { id: 'severe', label: '> 125% cap', tone: 'rose', count: bSevere, pct: pctOf(bSevere) },
  ];

  // Faculty assessment distribution
  const facultyBuckets = new Map<
    string,
    {
      courseIds: Set<string>;
      taskCount: number;
      movableCount: number;
      lockedCount: number;
      estimatedHours: number;
      effectiveHours: number;
      dueByWeek: Map<number, number>;
    }
  >();

  for (const f of faculty) {
    facultyBuckets.set(f.id, {
      courseIds: new Set(),
      taskCount: 0,
      movableCount: 0,
      lockedCount: 0,
      estimatedHours: 0,
      effectiveHours: 0,
      dueByWeek: new Map(),
    });
  }
  for (const c of courses) {
    facultyBuckets.get(c.facultyId)?.courseIds.add(c.id);
  }
  for (const t of tasks) {
    const course = courseById.get(t.courseId);
    if (!course) continue;
    const b = facultyBuckets.get(course.facultyId);
    if (!b) continue;
    b.taskCount += 1;
    if (t.movable) b.movableCount += 1;
    else b.lockedCount += 1;
    b.estimatedHours += t.effortHours;
    b.effectiveHours += report.effectiveHoursByTask[t.id] ?? t.effortHours;
    const wk = getWeekIndex(t.dueDate, settings.semesterStartDate);
    b.dueByWeek.set(wk, (b.dueByWeek.get(wk) ?? 0) + 1);
  }

  const facultyDistribution: FacultyDistributionRow[] = faculty
    .map((f) => {
      const b = facultyBuckets.get(f.id)!;
      const peakWeekDueCount =
        b.dueByWeek.size > 0 ? Math.max(...b.dueByWeek.values()) : 0;
      return {
        facultyId: f.id,
        name: f.name,
        department: f.department,
        courseCount: b.courseIds.size,
        taskCount: b.taskCount,
        movableCount: b.movableCount,
        lockedCount: b.lockedCount,
        estimatedHours: Math.round(b.estimatedHours * 10) / 10,
        effectiveHours: Math.round(b.effectiveHours * 10) / 10,
        sharePct:
          totalEffectiveHours > 0
            ? Math.round((b.effectiveHours / totalEffectiveHours) * 100)
            : 0,
        peakWeekDueCount,
      };
    })
    .filter((r) => r.courseCount > 0 || r.taskCount > 0)
    .sort((a, b) => b.effectiveHours - a.effectiveHours || b.taskCount - a.taskCount);

  // Subject workload breakdown
  const enrolledCountByCourse = new Map<string, number>();
  for (const s of students) {
    for (const cid of s.courseIds) {
      enrolledCountByCourse.set(cid, (enrolledCountByCourse.get(cid) ?? 0) + 1);
    }
  }
  const subjectDistribution: SubjectWorkloadRow[] = courses
    .map((c) => {
      const cTasks = tasks.filter((t) => t.courseId === c.id);
      const est = cTasks.reduce((a, t) => a + t.effortHours, 0);
      const eff = cTasks.reduce(
        (a, t) => a + (report.effectiveHoursByTask[t.id] ?? t.effortHours),
        0,
      );
      return {
        courseId: c.id,
        code: c.code,
        name: c.name,
        isElective: c.isElective,
        enrolledCount: enrolledCountByCourse.get(c.id) ?? 0,
        taskCount: cTasks.length,
        estimatedHours: Math.round(est * 10) / 10,
        effectiveHours: Math.round(eff * 10) / 10,
      };
    })
    .sort((a, b) => b.effectiveHours - a.effectiveHours || a.code.localeCompare(b.code));

  // Deadline collision patterns
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const collisions: DeadlineCollisionRow[] = report.weeks
    .filter((w) => w.taskIdsDue.length >= 2 || w.studentsOverCap > 0)
    .map((w) => {
      const codes = Array.from(
        new Set(
          w.taskIdsDue
            .map((tid) => {
              const t = taskById.get(tid);
              return t ? courseById.get(t.courseId)?.code ?? t.courseId : tid;
            }),
        ),
      ).sort();
      return {
        weekIndex: w.weekIndex,
        startDate: w.startDate,
        dueCount: w.taskIdsDue.length,
        contributingCount: w.taskIdsContributing.length,
        courseCodes: codes,
        peakHours: Math.round(w.peakStudentHours * 10) / 10,
        studentsOverCap: w.studentsOverCap,
      };
    })
    .sort(
      (a, b) =>
        b.studentsOverCap - a.studentsOverCap ||
        b.dueCount - a.dueCount ||
        b.peakHours - a.peakHours,
    );

  const highRiskWeeksCount = report.weeks.filter(
    (w) => w.studentsOverCap > 0 || w.peakStudentHours >= cap * 0.9,
  ).length;

  return {
    totalStudents,
    totalFaculty: facultyDistribution.length || faculty.length,
    activeAssignments,
    upcomingDeadlines,
    totalEstimatedHours: Math.round(totalEstimatedHours * 10) / 10,
    totalEffectiveHours: Math.round(totalEffectiveHours * 10) / 10,
    highRiskWeeksCount,
    concentrationBands,
    facultyDistribution,
    subjectDistribution,
    collisions,
  };
}
