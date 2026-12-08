import { CALIBRATION_CONFIG, DEFAULT_LEAD_DAYS } from './config';
import { addDays } from './dateUtils';
import type { DailySpreadPoint, Settings, Task, TaskType } from './types';

/**
 * Computes normalized ramp weights of length N where weight_i is proportional to (i + 1)^1.5.
 * Index 0 is the earliest lead-up day and index N - 1 is the due date (heaviest day).
 */
export function computeRampWeights(
  leadDays: number,
  exponent: number = CALIBRATION_CONFIG.rampExponent,
): number[] {
  const n = Math.max(1, Math.round(leadDays));
  const raw: number[] = new Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.pow(i + 1, exponent);
    raw[i] = w;
    total += w;
  }
  return raw.map((w) => w / total);
}

/**
 * Resolves the lead-up window length N for a task type from settings or defaults.
 */
export function getLeadDaysForType(type: TaskType, settings?: Partial<Settings>): number {
  const configured = settings?.leadDays?.[type];
  if (typeof configured === 'number' && Number.isFinite(configured) && configured >= 1) {
    return Math.round(configured);
  }
  return DEFAULT_LEAD_DAYS[type];
}

/**
 * Spreads a task's effectiveHours across the N calendar days ending on dueDate (inclusive).
 * The sum of returned daily hours equals effectiveHours (to floating-point precision).
 */
export function spreadTaskHours(
  task: Pick<Task, 'type' | 'dueDate' | 'effortHours'>,
  effectiveHours: number = task.effortHours,
  settings?: Partial<Settings>,
): DailySpreadPoint[] {
  const n = getLeadDaysForType(task.type, settings);
  const weights = computeRampWeights(n);
  const safeHours = Number.isFinite(effectiveHours) && effectiveHours > 0 ? effectiveHours : 0;

  const points: DailySpreadPoint[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const offsetFromDue = i - (n - 1); // -(N-1) .. 0
    const date = addDays(task.dueDate, offsetFromDue);
    points[i] = {
      date,
      hours: safeHours * weights[i],
      weight: weights[i],
      dayIndex: i,
    };
  }
  return points;
}
