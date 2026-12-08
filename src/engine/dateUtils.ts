const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

/**
 * Parse an ISO YYYY-MM-DD string into a UTC timestamp (ms at 00:00:00Z).
 * Validates real calendar dates (e.g., rejects 2026-02-30).
 */
export function parseIsoDateUtc(iso: string): number {
  if (!ISO_DATE_RE.test(iso)) {
    throw new Error(`Invalid ISO date format: "${iso}" (expected YYYY-MM-DD)`);
  }
  const [yStr, mStr, dStr] = iso.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: "${iso}"`);
  }
  return ms;
}

export function isValidIsoDate(iso: string): boolean {
  try {
    parseIsoDateUtc(iso);
    return true;
  } catch {
    return false;
  }
}

export function formatIsoDateUtc(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(iso: string, deltaDays: number): string {
  return formatIsoDateUtc(parseIsoDateUtc(iso) + deltaDays * MS_PER_DAY);
}

export function diffDays(aIso: string, bIso: string): number {
  return Math.round((parseIsoDateUtc(aIso) - parseIsoDateUtc(bIso)) / MS_PER_DAY);
}

/**
 * Returns 0 = Sunday, 1 = Monday, ..., 6 = Saturday in UTC.
 */
export function getDayOfWeek(iso: string): number {
  return new Date(parseIsoDateUtc(iso)).getUTCDay();
}

export function isWeekend(iso: string): boolean {
  const dow = getDayOfWeek(iso);
  return dow === 0 || dow === 6;
}

export function isHoliday(iso: string, holidays: readonly string[]): boolean {
  return holidays.includes(iso);
}

export function isPastDate(iso: string, referenceDate: string): boolean {
  return diffDays(iso, referenceDate) < 0;
}

/**
 * Returns 1-based semester week index for a date relative to semesterStartDate.
 * Can return <= 0 or > totalWeeks if outside the semester window.
 */
export function getWeekIndex(iso: string, semesterStartDate: string): number {
  const delta = diffDays(iso, semesterStartDate);
  return Math.floor(delta / 7) + 1;
}

export function getWeekBounds(
  weekIndex: number,
  semesterStartDate: string,
): { startDate: string; endDate: string } {
  const startDate = addDays(semesterStartDate, (weekIndex - 1) * 7);
  const endDate = addDays(startDate, 6);
  return { startDate, endDate };
}

export function getSemesterEndDate(
  semesterStartDate: string,
  totalWeeks: number,
): string {
  return addDays(semesterStartDate, totalWeeks * 7 - 1);
}

export function isWithinSemester(
  iso: string,
  semesterStartDate: string,
  totalWeeks: number,
): boolean {
  const week = getWeekIndex(iso, semesterStartDate);
  return week >= 1 && week <= totalWeeks;
}

export function formatShortDate(iso: string): string {
  if (!isValidIsoDate(iso)) return iso;
  const dt = new Date(parseIsoDateUtc(iso));
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${months[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
}

export function formatWeekdayShort(iso: string): string {
  if (!isValidIsoDate(iso)) return '';
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days[getDayOfWeek(iso)];
}
