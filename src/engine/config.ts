import type { Settings, TaskType } from './types';

export const DEPARTMENT_CONFIG = {
  departmentName: 'CSE Semester 5',
  batchCode: 'CSE-5',
  termLabel: 'Autumn 2026',
  seed: 20260501,
  studentCount: 60,
  coreCourseCount: 6,
  deptElectiveCount: 3,
  openElectiveCount: 3,
  hiddenGroupSize: 12,
  hiddenDeptElectiveId: 'EL-ML',
  hiddenOpenElectiveId: 'OE-FIN',
  totalWeeks: 16,
  semesterStartDate: '2026-08-10', // Monday of Week 1
  referenceDate: '2026-08-10', // Deterministic start reference for past-date filtering
} as const;

export const DEFAULT_LEAD_DAYS: Record<TaskType, number> = {
  assignment: 5,
  labRecord: 4,
  project: 10,
  quiz: 3,
  exam: 7,
};

export const CALIBRATION_CONFIG = {
  shrinkageM: 3,
  minFactor: 0.5,
  maxFactor: 2.5,
  rampExponent: 1.5,
} as const;

export const OPTIMIZER_CONFIG = {
  maxMoves: 12,
} as const;

export const DEFAULT_HOLIDAYS: string[] = [
  '2026-08-15', // Independence Day (Sat)
  '2026-09-07', // Mid-term Campus Holiday (Mon, Wk 5)
  '2026-10-02', // Gandhi Jayanti (Fri, Wk 8)
  '2026-10-20', // Autumn Recess Day (Tue, Wk 11)
  '2026-11-09', // Festival Holiday (Mon, Wk 14)
];

export const DEFAULT_SETTINGS: Settings = {
  dailyCapHours: 6,
  weeklyCapHours: 25,
  holidays: [...DEFAULT_HOLIDAYS],
  moveWindowDays: 5,
  semesterStartDate: DEPARTMENT_CONFIG.semesterStartDate,
  totalWeeks: DEPARTMENT_CONFIG.totalWeeks,
  referenceDate: DEPARTMENT_CONFIG.referenceDate,
  leadDays: { ...DEFAULT_LEAD_DAYS },
};

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  assignment: 'Assignment',
  labRecord: 'Lab Record',
  project: 'Project',
  quiz: 'Quiz',
  exam: 'Exam',
};

export const STORAGE_VERSION = 'cwr_state_v1';
