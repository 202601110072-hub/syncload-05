import { CALIBRATION_CONFIG } from './config';
import type { ActualLog, CalibrationEntry, Task, TaskType } from './types';

export function calibrationKey(courseId: string, taskType: TaskType): string {
  return `${courseId}::${taskType}`;
}

export function computeMedian(values: readonly number[]): number {
  if (values.length === 0) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function clampFactor(
  factor: number,
  min: number = CALIBRATION_CONFIG.minFactor,
  max: number = CALIBRATION_CONFIG.maxFactor,
): number {
  if (!Number.isFinite(factor)) return 1;
  return Math.min(max, Math.max(min, factor));
}

/**
 * Computes empirical-Bayes shrinkage calibration factors per (courseId, taskType):
 *   k = (n * median(actual / estimate) + m * 1) / (n + m), m = 3, clamped to [0.5, 2.5].
 * When there are no logs for a pair, k = 1.
 */
export function computeCalibrations(
  tasks: readonly Task[],
  logs: readonly ActualLog[],
  m: number = CALIBRATION_CONFIG.shrinkageM,
): Record<string, CalibrationEntry> {
  const taskById = new Map<string, Task>();
  for (const t of tasks) {
    taskById.set(t.id, t);
  }

  const ratiosByKey = new Map<
    string,
    { courseId: string; taskType: TaskType; ratios: number[] }
  >();

  for (const log of logs) {
    if (!Number.isFinite(log.hours) || log.hours <= 0) continue;
    const task = taskById.get(log.taskId);
    if (!task || !Number.isFinite(task.effortHours) || task.effortHours <= 0) continue;
    const key = calibrationKey(task.courseId, task.type);
    let bucket = ratiosByKey.get(key);
    if (!bucket) {
      bucket = { courseId: task.courseId, taskType: task.type, ratios: [] };
      ratiosByKey.set(key, bucket);
    }
    bucket.ratios.push(log.hours / task.effortHours);
  }

  const result: Record<string, CalibrationEntry> = {};
  for (const [key, bucket] of ratiosByKey.entries()) {
    const n = bucket.ratios.length;
    const medianRatio = computeMedian(bucket.ratios);
    const rawFactor = (n * medianRatio + m * 1) / (n + m);
    result[key] = {
      key,
      courseId: bucket.courseId,
      taskType: bucket.taskType,
      sampleCount: n,
      medianRatio,
      factor: clampFactor(rawFactor),
    };
  }

  return result;
}

export function getCalibrationFactor(
  courseId: string,
  taskType: TaskType,
  calibrations: Record<string, CalibrationEntry>,
): number {
  const entry = calibrations[calibrationKey(courseId, taskType)];
  return entry ? entry.factor : 1;
}

export function getEffectiveHours(
  task: Pick<Task, 'courseId' | 'type' | 'effortHours'>,
  calibrations: Record<string, CalibrationEntry>,
): number {
  const factor = getCalibrationFactor(task.courseId, task.type, calibrations);
  return task.effortHours * factor;
}
