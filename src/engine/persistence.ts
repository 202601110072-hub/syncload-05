import { z } from 'zod';
import { STORAGE_VERSION } from './config';
import { isValidIsoDate } from './dateUtils';
import type { ActualLog, Role, Settings, Task } from './types';

export type PersistedViewMode = '3d' | '2d';

export interface ValidatedPersistedPayload {
  version: string;
  tasks: Task[];
  logs: ActualLog[];
  settings: Settings;
  tasksMovedCount: number;
  activeRole: Role;
  activeFacultyId: string;
  activeStudentId: string;
  viewMode: PersistedViewMode;
}

const MAX_PERSISTED_TASKS = 2000;
const MAX_PERSISTED_LOGS = 10000;
const MAX_PERSISTED_HOLIDAYS = 120;

const isoDateSchema = z
  .string()
  .refine((v) => isValidIsoDate(v), { message: 'Invalid ISO date' });

const taskTypeSchema = z.enum([
  'assignment',
  'labRecord',
  'project',
  'quiz',
  'exam',
]);

const taskSchema = z.object({
  id: z.string().trim().min(1).max(60),
  courseId: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(160),
  type: taskTypeSchema,
  effortHours: z.number().finite().positive().max(200),
  dueDate: isoDateSchema,
  movable: z.boolean(),
  lockedReason: z.string().max(240).optional(),
});

const logSchema = z.object({
  id: z.string().max(80).optional(),
  taskId: z.string().trim().min(1).max(60),
  studentId: z.string().trim().min(1).max(40),
  hours: z.number().finite().positive().max(500),
  loggedAt: isoDateSchema.optional(),
});

const leadDaysSchema = z.object({
  assignment: z.number().int().min(1).max(21),
  labRecord: z.number().int().min(1).max(21),
  project: z.number().int().min(1).max(21),
  quiz: z.number().int().min(1).max(21),
  exam: z.number().int().min(1).max(21),
});

const settingsSchema = z.object({
  dailyCapHours: z.number().finite().min(1).max(24),
  weeklyCapHours: z.number().finite().min(1).max(120),
  holidays: z.array(isoDateSchema).max(MAX_PERSISTED_HOLIDAYS),
  moveWindowDays: z.number().int().min(1).max(21),
  semesterStartDate: isoDateSchema,
  totalWeeks: z.number().int().min(1).max(30),
  referenceDate: isoDateSchema,
  leadDays: leadDaysSchema,
});

const payloadSchema = z.object({
  version: z.literal(STORAGE_VERSION),
  tasks: z.array(taskSchema).max(MAX_PERSISTED_TASKS),
  logs: z.array(logSchema).max(MAX_PERSISTED_LOGS),
  settings: settingsSchema,
  tasksMovedCount: z.number().int().min(0).max(10000).optional(),
  activeRole: z.enum(['hod', 'faculty', 'student', 'data']).optional(),
  activeFacultyId: z.string().optional(),
  activeStudentId: z.string().optional(),
  viewMode: z.enum(['3d', '2d']).optional(),
});

export interface CatalogIds {
  courseIds: ReadonlySet<string>;
  facultyIds: ReadonlySet<string>;
  studentIds: ReadonlySet<string>;
  defaultFacultyId: string;
  defaultStudentId: string;
}

/**
 * Strictly validates parsed localStorage payloads before hydrating the store.
 * Returns null if any field is malformed so callers fall back safely to seed data.
 */
export function validatePersistedPayload(
  raw: unknown,
  catalog: CatalogIds,
): ValidatedPersistedPayload | null {
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) return null;

  const data = parsed.data;
  const seenTaskIds = new Set<string>();
  for (const t of data.tasks) {
    if (!catalog.courseIds.has(t.courseId)) return null;
    if (seenTaskIds.has(t.id)) return null;
    seenTaskIds.add(t.id);
  }

  // Drop orphaned logs safely rather than discarding the entire schedule
  const validLogs = data.logs.filter(
    (l) => seenTaskIds.has(l.taskId) && catalog.studentIds.has(l.studentId),
  );

  const activeFacultyId =
    data.activeFacultyId && catalog.facultyIds.has(data.activeFacultyId)
      ? data.activeFacultyId
      : catalog.defaultFacultyId;

  const activeStudentId =
    data.activeStudentId && catalog.studentIds.has(data.activeStudentId)
      ? data.activeStudentId
      : catalog.defaultStudentId;

  return {
    version: data.version,
    tasks: data.tasks,
    logs: validLogs,
    settings: data.settings,
    tasksMovedCount: data.tasksMovedCount ?? 0,
    activeRole: data.activeRole ?? 'hod',
    activeFacultyId,
    activeStudentId,
    viewMode: data.viewMode ?? '3d',
  };
}
