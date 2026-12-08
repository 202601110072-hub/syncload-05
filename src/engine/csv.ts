import { z } from 'zod';
import {
  isHoliday,
  isValidIsoDate,
  isWeekend,
  isWithinSemester,
} from './dateUtils';
import type { Course, CsvImportResult, Settings, Task } from './types';

export const MAX_CSV_ROWS = 2000;

export const CSV_HEADERS = [
  'id',
  'courseId',
  'title',
  'type',
  'effortHours',
  'dueDate',
  'movable',
  'lockedReason',
] as const;

export function generateCsvTemplate(): string {
  return [
    CSV_HEADERS.join(','),
    'T-101,CS301,Algorithms Problem Set 1,assignment,6,2026-09-11,true,',
    'T-102,CS302,OS Scheduling Lab Record,labRecord,4,2026-09-18,true,',
    'T-103,CS303,Mid-Semester Written Exam,exam,12,2026-09-25,false,University exam timetable',
  ].join('\n');
}

const taskTypeSchema = z.enum([
  'assignment',
  'labRecord',
  'project',
  'quiz',
  'exam',
]);

const booleanStringSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => v === 'true' || v === 'false' || v === '1' || v === '0' || v === 'yes' || v === 'no', {
    message: 'movable must be true or false',
  })
  .transform((v) => v === 'true' || v === '1' || v === 'yes');

const csvRowSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, 'id is required')
    .max(40, 'id must be at most 40 characters')
    .regex(/^[A-Za-z0-9_-]+$/, 'id may only contain letters, numbers, hyphens, and underscores'),
  courseId: z.string().trim().min(1, 'courseId is required'),
  title: z
    .string()
    .trim()
    .min(2, 'title must be at least 2 characters')
    .max(120, 'title must be at most 120 characters'),
  type: taskTypeSchema,
  effortHours: z
    .string()
    .trim()
    .min(1, 'effortHours is required')
    .transform((v) => Number(v))
    .refine((n) => Number.isFinite(n) && n > 0 && n <= 80, {
      message: 'effortHours must be a number greater than 0 and at most 80',
    }),
  dueDate: z
    .string()
    .trim()
    .refine((v) => isValidIsoDate(v), {
      message: 'dueDate must be a valid calendar date in YYYY-MM-DD format',
    }),
  movable: booleanStringSchema,
  lockedReason: z.string().trim().max(160, 'lockedReason must be at most 160 characters').optional(),
});

export interface NumberedCsvRow {
  lineNumber: number; // 1-based physical line in source text
  cells: string[];
}

/**
 * RFC 4180 compliant CSV parser that retains each non-empty row's exact 1-based
 * physical starting line number even when blank spacer lines exist.
 */
export function parseCsvMatrixWithLines(raw: string): NumberedCsvRow[] {
  const input = raw.replace(/^\uFEFF/, ''); // strip UTF-8 BOM
  const rows: NumberedCsvRow[] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let currentLine = 1;
  let rowStartLine = 1;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        if (ch === '\r' && next === '\n') {
          field += '\r\n';
          i++;
          currentLine++;
        } else if (ch === '\n' || ch === '\r') {
          field += ch;
          currentLine++;
        } else {
          field += ch;
        }
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push({ lineNumber: rowStartLine, cells: row });
        row = [];
        field = '';
        i++;
        currentLine++;
        rowStartLine = currentLine;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        rows.push({ lineNumber: rowStartLine, cells: row });
        row = [];
        field = '';
        currentLine++;
        rowStartLine = currentLine;
      } else {
        field += ch;
      }
    }
  }

  if (inQuotes) {
    throw new Error(`Malformed CSV: unclosed quoted field starting near line ${rowStartLine}`);
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push({ lineNumber: rowStartLine, cells: row });
  }

  // Drop completely empty rows while preserving original physical line numbers
  return rows.filter((r) => r.cells.some((cell) => cell.trim().length > 0));
}

/**
 * RFC 4180 compliant CSV parser (handles quoted fields, escaped quotes, CRLF/LF).
 */
export function parseCsvMatrix(raw: string): string[][] {
  return parseCsvMatrixWithLines(raw).map((r) => r.cells);
}

function escapeCsvCell(value: string): string {
  // Defend against spreadsheet formula injection on export
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportTasksToCsv(tasks: readonly Task[]): string {
  const headerLine = CSV_HEADERS.join(',');
  const lines = tasks.map((t) =>
    [
      escapeCsvCell(t.id),
      escapeCsvCell(t.courseId),
      escapeCsvCell(t.title),
      escapeCsvCell(t.type),
      String(t.effortHours),
      escapeCsvCell(t.dueDate),
      String(t.movable),
      escapeCsvCell(t.lockedReason ?? ''),
    ].join(','),
  );
  return [headerLine, ...lines].join('\n');
}

export type CsvSemesterContext = Pick<
  Settings,
  'semesterStartDate' | 'totalWeeks' | 'holidays'
>;

/**
 * Validates and parses a deadline CSV string using strict Zod schemas.
 * Returns exact physical line-by-line errors and advisory warnings without rendering raw HTML.
 */
export function importTasksFromCsv(
  rawCsv: string,
  validCourses: readonly Course[],
  semesterContext?: CsvSemesterContext,
): CsvImportResult {
  const errors: { row: number; field?: string; message: string }[] = [];
  const warnings: string[] = [];

  if (!rawCsv || rawCsv.trim().length === 0) {
    return {
      ok: false,
      tasks: [],
      errors: [{ row: 1, message: 'CSV input is empty' }],
      warnings,
    };
  }

  let rows: NumberedCsvRow[];
  try {
    rows = parseCsvMatrixWithLines(rawCsv);
  } catch (err) {
    return {
      ok: false,
      tasks: [],
      errors: [
        {
          row: 1,
          message: err instanceof Error ? err.message : 'Failed to parse CSV',
        },
      ],
      warnings,
    };
  }

  if (rows.length < 2) {
    return {
      ok: false,
      tasks: [],
      errors: [
        {
          row: rows[0]?.lineNumber ?? 1,
          message: 'CSV must include a header row and at least one task row',
        },
      ],
      warnings,
    };
  }

  const dataRowCount = rows.length - 1;
  if (dataRowCount > MAX_CSV_ROWS) {
    return {
      ok: false,
      tasks: [],
      errors: [
        {
          row: rows[0].lineNumber,
          message: `CSV has ${dataRowCount} data rows, exceeding the ${MAX_CSV_ROWS}-row safety limit.`,
        },
      ],
      warnings,
    };
  }

  const headerLineNumber = rows[0].lineNumber;
  const headerRow = rows[0].cells.map((h) => h.trim());
  const requiredHeaders = ['id', 'courseId', 'title', 'type', 'effortHours', 'dueDate', 'movable'];
  const knownHeaders = new Set<string>(CSV_HEADERS);
  const headerIndex = new Map<string, number>();
  headerRow.forEach((h, idx) => {
    if (h.length > 0 && !headerIndex.has(h)) {
      headerIndex.set(h, idx);
    }
  });

  const missingHeaders = requiredHeaders.filter((req) => !headerIndex.has(req));
  if (missingHeaders.length > 0) {
    return {
      ok: false,
      tasks: [],
      errors: [
        {
          row: headerLineNumber,
          message: `Missing required header column(s): ${missingHeaders.join(', ')}`,
        },
      ],
      warnings,
    };
  }

  const extraHeaders = headerRow.filter((h) => h.length > 0 && !knownHeaders.has(h));
  if (extraHeaders.length > 0) {
    warnings.push(
      `Line ${headerLineNumber}: ignored unrecognized column(s): ${extraHeaders.join(', ')}.`,
    );
  }

  const validCourseIds = new Set(validCourses.map((c) => c.id));
  const seenTaskIds = new Set<string>();
  const tasks: Task[] = [];

  for (let i = 1; i < rows.length; i++) {
    const rowNum = rows[i].lineNumber;
    const cells = rows[i].cells;

    const get = (col: string): string => {
      const idx = headerIndex.get(col);
      if (idx === undefined) return '';
      return cells[idx] ?? '';
    };

    const candidate = {
      id: get('id'),
      courseId: get('courseId'),
      title: get('title'),
      type: get('type').trim(),
      effortHours: get('effortHours'),
      dueDate: get('dueDate'),
      movable: get('movable'),
      lockedReason: get('lockedReason') || undefined,
    };

    const parsed = csvRowSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({
          row: rowNum,
          field: issue.path[0] ? String(issue.path[0]) : undefined,
          message: issue.message,
        });
      }
      continue;
    }

    const rowData = parsed.data;

    if (!validCourseIds.has(rowData.courseId)) {
      errors.push({
        row: rowNum,
        field: 'courseId',
        message: `Unknown courseId "${rowData.courseId}" (valid: ${Array.from(validCourseIds).join(', ')})`,
      });
      continue;
    }

    if (seenTaskIds.has(rowData.id)) {
      errors.push({
        row: rowNum,
        field: 'id',
        message: `Duplicate task id "${rowData.id}"`,
      });
      continue;
    }
    seenTaskIds.add(rowData.id);

    if (!rowData.movable && !rowData.lockedReason) {
      warnings.push(`Line ${rowNum} (${rowData.id}): fixed task has no lockedReason specified.`);
    }

    if (semesterContext) {
      if (
        !isWithinSemester(
          rowData.dueDate,
          semesterContext.semesterStartDate,
          semesterContext.totalWeeks,
        )
      ) {
        warnings.push(
          `Line ${rowNum} (${rowData.id}): dueDate ${rowData.dueDate} falls outside the ${semesterContext.totalWeeks}-week semester window and will not appear on the skyline.`,
        );
      } else if (isHoliday(rowData.dueDate, semesterContext.holidays)) {
        warnings.push(
          `Line ${rowNum} (${rowData.id}): dueDate ${rowData.dueDate} lands on a configured campus holiday.`,
        );
      } else if (isWeekend(rowData.dueDate)) {
        warnings.push(
          `Line ${rowNum} (${rowData.id}): dueDate ${rowData.dueDate} lands on a weekend.`,
        );
      }
    }

    tasks.push({
      id: rowData.id,
      courseId: rowData.courseId,
      title: rowData.title,
      type: rowData.type,
      effortHours: rowData.effortHours,
      dueDate: rowData.dueDate,
      movable: rowData.movable,
      ...(rowData.lockedReason ? { lockedReason: rowData.lockedReason } : {}),
    });
  }

  return {
    ok: errors.length === 0,
    tasks: errors.length === 0 ? tasks : [],
    errors,
    warnings,
  };
}
