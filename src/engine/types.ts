export type TaskType = 'assignment' | 'labRecord' | 'project' | 'quiz' | 'exam';

export type Role = 'hod' | 'faculty' | 'student' | 'data';

export type ElectiveGroup = 'core' | 'dept' | 'open';

export interface Student {
  id: string;
  name: string;
  batch: string;
  courseIds: string[];
}

export interface FacultyMember {
  id: string;
  name: string;
  title: string;
  department: string;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  facultyId: string;
  isElective: boolean;
  electiveGroup: ElectiveGroup;
}

export interface Task {
  id: string;
  courseId: string;
  title: string;
  type: TaskType;
  effortHours: number;
  dueDate: string; // ISO YYYY-MM-DD
  movable: boolean;
  lockedReason?: string;
}

export interface Settings {
  dailyCapHours: number;
  weeklyCapHours: number;
  holidays: string[]; // ISO YYYY-MM-DD
  moveWindowDays: number;
  semesterStartDate: string; // Monday of Week 1, ISO YYYY-MM-DD
  totalWeeks: number;
  referenceDate: string; // Earliest date considered "not in the past" for candidate shifts
  leadDays: Record<TaskType, number>;
}

export interface ActualLog {
  id?: string;
  taskId: string;
  studentId: string;
  hours: number;
  loggedAt?: string;
}

export interface CalibrationEntry {
  key: string; // `${courseId}::${taskType}`
  courseId: string;
  taskType: TaskType;
  sampleCount: number;
  medianRatio: number;
  factor: number; // clamped to [0.5, 2.5]
}

export interface DailySpreadPoint {
  date: string; // ISO YYYY-MM-DD
  hours: number;
  weight: number;
  dayIndex: number; // 0 = earliest lead day, N-1 = due date
}

export interface StudentTaskDayContribution {
  taskId: string;
  courseId: string;
  title: string;
  type: TaskType;
  hours: number;
  dueDate: string;
}

export interface StudentDayLoad {
  date: string;
  weekIndex: number; // 1-based (1..totalWeeks)
  hours: number;
  overDailyCap: boolean;
  contributions: StudentTaskDayContribution[];
}

export interface StudentWeekLoad {
  weekIndex: number; // 1-based
  startDate: string;
  endDate: string;
  hours: number;
  overWeeklyCap: boolean;
  excessHours: number;
  peakDayHours: number;
  crunchDaysCount: number;
  days: StudentDayLoad[];
}

export interface StudentLoadSummary {
  studentId: string;
  studentName: string;
  batch: string;
  electiveComboKey: string;
  electiveComboLabel: string;
  weeks: StudentWeekLoad[];
  peakWeeklyHours: number;
  peakWeekIndex: number;
  peakDailyHours: number;
  overloadedWeeksCount: number;
  overloadedDaysCount: number;
  totalExcessWeeklyHours: number;
  isOverloadedAnyWeek: boolean;
}

export interface WeekAggregate {
  weekIndex: number; // 1-based (1..totalWeeks)
  startDate: string;
  endDate: string;
  batchAvgHours: number;
  batchMedianHours: number;
  p90Hours: number;
  peakStudentHours: number;
  peakStudentId: string;
  minStudentHours: number;
  studentsOverCap: number;
  overloadedStudentIds: string[];
  totalExcessHours: number;
  studentDaysOverCap: number;
  taskIdsDue: string[];
  taskIdsContributing: string[];
  isHiddenCrunch: boolean; // batch avg <= cap while >= 3 students exceed cap
  status: 'safe' | 'caution' | 'overload';
}

export interface ElectiveClusterSummary {
  comboKey: string;
  label: string;
  courseIds: string[];
  studentIds: string[];
  studentCount: number;
  overloadedStudentCount: number;
  maxWeeklyHours: number;
  avgPeakWeeklyHours: number;
  worstWeekIndex: number;
  isHiddenRiskGroup: boolean;
}

export interface SemesterLoadReport {
  students: Record<string, StudentLoadSummary>;
  studentList: StudentLoadSummary[];
  weeks: WeekAggregate[];
  clusters: ElectiveClusterSummary[];
  calibrations: Record<string, CalibrationEntry>;
  effectiveHoursByTask: Record<string, number>;
}

export interface CandidateDateScore {
  date: string;
  weekIndex: number;
  distanceDays: number;
  signedOffsetDays: number;
  studentsOverCap: number;
  newlyCrossingCap: number;
  peakWeeklyLoad: number;
  totalExcessHours: number;
  deltaStudentsOverCap: number;
  deltaPeakHours: number;
  label: string;
}

export interface ClashCheckResult {
  originalDate: string;
  originalWeekIndex: number;
  effectiveHours: number;
  calibrationFactor: number;
  affectedStudentIds: string[];
  affectedStudentCount: number;
  baselineStudentsOverCap: number;
  resultingStudentsOverCap: number;
  newlyCrossingCapCount: number;
  newlyCrossingStudentIds: string[];
  resultingPeakWeeklyLoad: number;
  baselinePeakWeeklyLoad: number;
  totalExcessHours: number;
  baselineTotalExcessHours: number;
  affectedWeekIndices: number[];
  isWeekendOrHoliday: boolean;
  isPastDate: boolean;
  severity: 'safe' | 'caution' | 'overload';
  topAlternatives: CandidateDateScore[];
  proposedWeekAggregates: WeekAggregate[];
}

export interface HeadlineMetrics {
  peakWeeklyLoad: number;
  peakWeekIndex: number;
  studentsOverCapUnique: number;
  studentWeeksOverCap: number;
  crunchWeeksCount: number;
  hiddenCrunchWeeksCount: number;
  hiddenOverloadedStudentsCount: number;
  totalExcessHours: number;
  studentDaysOverCap: number;
  avgBatchPeakLoad: number;
  tasksMoved: number;
}

export interface OptimizerMove {
  step: number;
  taskId: string;
  taskTitle: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  taskType: TaskType;
  fromDate: string;
  toDate: string;
  fromWeek: number;
  toWeek: number;
  offsetDays: number;
  targetWorstWeek: number;
  studentsRelieved: number;
  peakReductionHours: number;
  excessReductionHours: number;
  reason: string;
  metricsAfter: HeadlineMetrics;
  originalWeekPeakHours?: number;
  proposedWeekPeakHours?: number;
  constraintsChecked?: string[];
  feasible?: boolean;
}

export interface UnresolvableConstraint {
  scope: 'task' | 'week';
  id: string;
  label: string;
  reason: string;
  constraintType:
    | 'locked'
    | 'window_exhausted'
    | 'no_improving_slot'
    | 'move_budget_reached';
}

export interface FlattenResult {
  moves: OptimizerMove[];
  beforeMetrics: HeadlineMetrics;
  afterMetrics: HeadlineMetrics;
  beforeTasks: Task[];
  afterTasks: Task[];
  beforeReport: SemesterLoadReport;
  afterReport: SemesterLoadReport;
  improved: boolean;
  unresolvableConstraints?: UnresolvableConstraint[];
}

export interface DepartmentData {
  departmentName: string;
  termLabel: string;
  seed: number;
  faculty: FacultyMember[];
  courses: Course[];
  students: Student[];
  tasks: Task[];
  logs: ActualLog[];
  settings: Settings;
}

export interface CsvImportResult {
  ok: boolean;
  tasks: Task[];
  errors: { row: number; field?: string; message: string }[];
  warnings: string[];
}
