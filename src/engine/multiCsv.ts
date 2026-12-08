import { z } from 'zod';
import { MAX_CSV_ROWS, parseCsvMatrixWithLines, type CsvSemesterContext } from './csv';
import { isHoliday, isValidIsoDate, isWeekend, isWithinSemester } from './dateUtils';
import type {
  DbAssignment,
  DbDeadline,
  DbEnrollment,
  DbFaculty,
  DbStudent,
  DbSubject,
  DbWorkloadRecord,
  LiveDatasetBundle,
} from './liveAdapter';

export type ImportEntityType =
  | 'students'
  | 'faculty'
  | 'subjects'
  | 'enrollments'
  | 'assignments'
  | 'deadlines'
  | 'workload_records';

export interface EntityFieldSpec {
  key: string;
  label: string;
  required: boolean;
  description: string;
  aliases: string[];
}

export interface EntityImportSpec {
  id: ImportEntityType;
  label: string;
  shortLabel: string;
  description: string;
  importOrder: number;
  dependsOn: ImportEntityType[];
  fields: EntityFieldSpec[];
  sampleCsv: string;
}

const CODE_REGEX = /^[a-zA-Z0-9_-]+$/;

function parseBoolFlexible(val: string): boolean | undefined {
  const low = val.trim().toLowerCase();
  if (low === 'true' || low === '1' || low === 'yes') return true;
  if (low === 'false' || low === '0' || low === 'no') return false;
  return undefined;
}

export const ENTITY_IMPORT_SPECS: Record<ImportEntityType, EntityImportSpec> = {
  faculty: {
    id: 'faculty',
    label: 'Faculty Directory',
    shortLabel: 'Faculty',
    description: 'Import instructors before subjects and assignments.',
    importOrder: 1,
    dependsOn: [],
    fields: [
      { key: 'faculty_code', label: 'Faculty Code', required: true, description: 'Unique code (e.g. FAC-01)', aliases: ['faculty_code', 'facultycode', 'faculty_id', 'id', 'code'] },
      { key: 'name', label: 'Full Name', required: false, description: 'Defaults to code if omitted', aliases: ['name', 'full_name', 'faculty_name'] },
      { key: 'title', label: 'Title', required: false, description: 'e.g. Professor', aliases: ['title', 'designation', 'rank'] },
      { key: 'department', label: 'Department', required: true, description: 'e.g. CSE', aliases: ['department', 'dept'] },
    ],
    sampleCsv: [
      'faculty_code,name,title,department',
      'FAC-01,Dr. Aarav Kulkarni,Professor,CSE',
      'FAC-02,Dr. Priya Nair,Associate Professor,CSE',
      'FAC-03,Prof. Rohan Deshmukh,Assistant Professor,CSE',
    ].join('\n'),
  },
  students: {
    id: 'students',
    label: 'Students Roster',
    shortLabel: 'Students',
    description: 'Use synthetic codes only — never upload real student PII without authorization.',
    importOrder: 2,
    dependsOn: [],
    fields: [
      { key: 'student_code', label: 'Student Code', required: true, description: 'Unique code (e.g. STU-01)', aliases: ['student_code', 'studentcode', 'student_id', 'id', 'roll_no'] },
      { key: 'name', label: 'Display Name', required: false, description: 'Synthetic label (defaults to code)', aliases: ['name', 'student_name', 'full_name'] },
      { key: 'department', label: 'Department', required: true, description: 'e.g. CSE', aliases: ['department', 'dept'] },
      { key: 'semester', label: 'Semester', required: true, description: 'Integer 1–12', aliases: ['semester', 'sem'] },
      { key: 'section', label: 'Section', required: true, description: 'e.g. A, B', aliases: ['section', 'sec', 'division', 'batch'] },
    ],
    sampleCsv: [
      'student_code,name,department,semester,section',
      'STU-01,Synthetic Student 01,CSE,5,A',
      'STU-02,Synthetic Student 02,CSE,5,A',
      'STU-03,Synthetic Student 03,CSE,5,B',
      'STU-04,Synthetic Student 04,CSE,5,B',
    ].join('\n'),
  },
  subjects: {
    id: 'subjects',
    label: 'Subjects / Courses',
    shortLabel: 'Subjects',
    description: 'Requires referenced faculty_code to exist in Faculty.',
    importOrder: 3,
    dependsOn: ['faculty'],
    fields: [
      { key: 'subject_code', label: 'Subject Code', required: true, description: 'Unique code (e.g. CS301)', aliases: ['subject_code', 'subjectcode', 'course_code', 'course_id', 'code', 'id'] },
      { key: 'subject_name', label: 'Subject Name', required: true, description: 'Course title', aliases: ['subject_name', 'subjectname', 'course_name', 'name', 'title'] },
      { key: 'credits', label: 'Credits', required: true, description: 'Number > 0 and <= 12', aliases: ['credits', 'credit'] },
      { key: 'semester', label: 'Semester', required: true, description: 'Integer 1–12', aliases: ['semester', 'sem'] },
      { key: 'department', label: 'Department', required: true, description: 'e.g. CSE', aliases: ['department', 'dept'] },
      { key: 'faculty_code', label: 'Faculty Code', required: true, description: 'Must exist in Faculty', aliases: ['faculty_code', 'facultycode', 'faculty_id', 'instructor'] },
      { key: 'is_elective', label: 'Is Elective', required: false, description: 'true / false (default false)', aliases: ['is_elective', 'iselective', 'elective'] },
      { key: 'elective_group', label: 'Elective Group', required: false, description: 'core | dept | open', aliases: ['elective_group', 'electivegroup', 'group'] },
    ],
    sampleCsv: [
      'subject_code,subject_name,credits,semester,department,faculty_code,is_elective,elective_group',
      'CS301,Algorithms,4,5,CSE,FAC-01,false,core',
      'CS302,Operating Systems,4,5,CSE,FAC-02,false,core',
      'CS351,Machine Learning,3,5,CSE,FAC-03,true,dept',
    ].join('\n'),
  },
  enrollments: {
    id: 'enrollments',
    label: 'Enrollments',
    shortLabel: 'Enrollments',
    description: 'Links students to subjects (checks both foreign keys and prevents duplicates).',
    importOrder: 4,
    dependsOn: ['students', 'subjects'],
    fields: [
      { key: 'student_code', label: 'Student Code', required: true, description: 'Must exist in Students', aliases: ['student_code', 'studentcode', 'student_id'] },
      { key: 'subject_code', label: 'Subject Code', required: true, description: 'Must exist in Subjects', aliases: ['subject_code', 'subjectcode', 'subject_id', 'course_code', 'course_id'] },
    ],
    sampleCsv: [
      'student_code,subject_code',
      'STU-01,CS301',
      'STU-01,CS302',
      'STU-01,CS351',
      'STU-02,CS301',
      'STU-02,CS302',
      'STU-03,CS301',
      'STU-03,CS302',
      'STU-04,CS301',
      'STU-04,CS351',
    ].join('\n'),
  },
  assignments: {
    id: 'assignments',
    label: 'Assignments',
    shortLabel: 'Assignments',
    description: 'Academic assessments linked to existing subjects and faculty.',
    importOrder: 5,
    dependsOn: ['subjects', 'faculty'],
    fields: [
      { key: 'assignment_code', label: 'Assignment Code', required: true, description: 'Unique code (e.g. ASG-01)', aliases: ['assignment_code', 'assignmentcode', 'assignment_id', 'id', 'code'] },
      { key: 'subject_code', label: 'Subject Code', required: true, description: 'Must exist in Subjects', aliases: ['subject_code', 'subjectcode', 'subject_id', 'course_id', 'course_code'] },
      { key: 'faculty_code', label: 'Faculty Code', required: true, description: 'Must exist in Faculty', aliases: ['faculty_code', 'facultycode', 'faculty_id'] },
      { key: 'title', label: 'Title', required: true, description: 'Assessment title (<= 160 chars)', aliases: ['title', 'name', 'assignment_title'] },
      { key: 'assessment_type', label: 'Assessment Type', required: true, description: 'assignment | labRecord | project | quiz | exam', aliases: ['assessment_type', 'assessmenttype', 'type'] },
      { key: 'estimated_hours', label: 'Estimated Hours', required: true, description: 'Number > 0 and <= 200', aliases: ['estimated_hours', 'estimatedhours', 'effort_hours', 'efforthours', 'hours'] },
      { key: 'difficulty', label: 'Difficulty (1–5)', required: false, description: 'Integer 1–5 (default 3)', aliases: ['difficulty', 'level'] },
      { key: 'movable', label: 'Movable', required: false, description: 'true / false (default true)', aliases: ['movable', 'is_movable', 'flexible'] },
      { key: 'locked_reason', label: 'Locked Reason', required: false, description: 'Reason when fixed', aliases: ['locked_reason', 'lockedreason', 'lock_reason'] },
    ],
    sampleCsv: [
      'assignment_code,subject_code,faculty_code,title,assessment_type,estimated_hours,difficulty,movable,locked_reason',
      'ASG-01,CS301,FAC-01,Dynamic Programming Problem Set,assignment,10,4,true,',
      'ASG-02,CS302,FAC-02,Virtual Memory Lab Record,labRecord,9,4,true,',
      'ASG-03,CS351,FAC-03,Neural Net Classification Mini-Project,project,12,5,true,',
      'ASG-04,CS301,FAC-01,Mid-Semester Algorithms Exam,exam,10,5,false,University centralized exam slot',
    ].join('\n'),
  },
  deadlines: {
    id: 'deadlines',
    label: 'Deadlines',
    shortLabel: 'Deadlines',
    description: 'Submission dates mapped to existing assignments.',
    importOrder: 6,
    dependsOn: ['assignments'],
    fields: [
      { key: 'assignment_id', label: 'Assignment Code', required: true, description: 'Must exist in Assignments', aliases: ['assignment_id', 'assignmentid', 'assignment_code', 'task_id'] },
      { key: 'deadline_date', label: 'Deadline Date', required: true, description: 'YYYY-MM-DD (valid calendar date)', aliases: ['deadline_date', 'deadlinedate', 'due_date', 'duedate', 'date'] },
      { key: 'deadline_type', label: 'Deadline Type', required: false, description: 'soft | hard | milestone | exam', aliases: ['deadline_type', 'deadlinetype', 'type'] },
      { key: 'priority', label: 'Priority', required: false, description: 'low | medium | high | critical', aliases: ['priority', 'severity'] },
    ],
    sampleCsv: [
      'assignment_id,deadline_date,deadline_type,priority',
      'ASG-01,2026-09-18,hard,high',
      'ASG-02,2026-09-18,hard,high',
      'ASG-03,2026-09-17,milestone,critical',
      'ASG-04,2026-10-01,exam,critical',
    ].join('\n'),
  },
  workload_records: {
    id: 'workload_records',
    label: 'Workload Records',
    shortLabel: 'Workload',
    description: 'Per-student tracking and optional actual completion hours for calibration.',
    importOrder: 7,
    dependsOn: ['students', 'assignments'],
    fields: [
      { key: 'student_code', label: 'Student Code', required: true, description: 'Must exist in Students', aliases: ['student_code', 'studentcode', 'student_id'] },
      { key: 'assignment_id', label: 'Assignment Code', required: true, description: 'Must exist in Assignments', aliases: ['assignment_id', 'assignmentid', 'assignment_code', 'task_id'] },
      { key: 'estimated_hours', label: 'Estimated Hours', required: true, description: 'Number 0–200', aliases: ['estimated_hours', 'estimatedhours', 'hours'] },
      { key: 'actual_hours', label: 'Actual Hours', required: false, description: 'Optional 0–200 for calibration', aliases: ['actual_hours', 'actualhours', 'logged_hours'] },
      { key: 'completion_status', label: 'Status', required: true, description: 'not_started | in_progress | completed', aliases: ['completion_status', 'completionstatus', 'status'] },
      { key: 'week_number', label: 'Week Number', required: true, description: 'Integer 1–26', aliases: ['week_number', 'weeknumber', 'week'] },
    ],
    sampleCsv: [
      'student_code,assignment_id,estimated_hours,actual_hours,completion_status,week_number',
      'STU-01,ASG-01,10,12,completed,6',
      'STU-01,ASG-02,9,0,in_progress,6',
      'STU-02,ASG-01,10,9.5,completed,6',
    ].join('\n'),
  },
};

export const ORDERED_IMPORT_ENTITIES: ImportEntityType[] = [
  'faculty',
  'students',
  'subjects',
  'enrollments',
  'assignments',
  'deadlines',
  'workload_records',
];

export type ValidationIssueCategory =
  | 'missing_field'
  | 'invalid_type'
  | 'invalid_date'
  | 'duplicate_in_file'
  | 'duplicate_in_db'
  | 'foreign_key'
  | 'structure';

export interface MultiCsvIssue {
  line: number;
  field?: string;
  category: ValidationIssueCategory;
  message: string;
}

export type ParsedEntityRecord =
  | DbStudent
  | DbFaculty
  | DbSubject
  | DbEnrollment
  | DbAssignment
  | DbDeadline
  | DbWorkloadRecord;

export interface MultiCsvValidationResult<T = ParsedEntityRecord> {
  entity: ImportEntityType;
  ok: boolean;
  headers: string[];
  totalRows: number;
  validRecords: T[];
  errors: MultiCsvIssue[];
  warnings: string[];
  duplicateInFileCount: number;
  duplicateInDbCount: number;
  foreignKeyErrorCount: number;
  invalidDateCount: number;
  missingFieldCount: number;
}

export function generateEntityCsvTemplate(entity: ImportEntityType): string {
  return ENTITY_IMPORT_SPECS[entity].sampleCsv;
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function extractCsvHeaders(rawCsv: string): { headers: string[]; error?: string } {
  if (!rawCsv || rawCsv.trim().length === 0) return { headers: [] };
  try {
    const rows = parseCsvMatrixWithLines(rawCsv);
    if (rows.length === 0) return { headers: [] };
    return { headers: rows[0].cells.map((c) => c.trim()) };
  } catch (err) {
    return {
      headers: [],
      error: err instanceof Error ? err.message : 'Unable to parse CSV header row.',
    };
  }
}

export function detectColumnMapping(
  entity: ImportEntityType,
  csvHeaders: readonly string[],
): Record<string, string> {
  const spec = ENTITY_IMPORT_SPECS[entity];
  const mapping: Record<string, string> = {};
  const usedHeaders = new Set<string>();

  for (const field of spec.fields) {
    const aliasSet = new Set(field.aliases.map(normalizeHeader));
    const exact = csvHeaders.find(
      (h) => h.length > 0 && !usedHeaders.has(h) && aliasSet.has(normalizeHeader(h)),
    );
    if (exact) {
      mapping[field.key] = exact;
      usedHeaders.add(exact);
    } else {
      mapping[field.key] = '';
    }
  }
  return mapping;
}

const codeSchema = z
  .string()
  .trim()
  .min(1, 'Required code is missing')
  .max(40, 'Must be at most 40 characters')
  .regex(CODE_REGEX, 'Use only letters, numbers, underscores, or hyphens');

const ASSESSMENT_TYPES = new Set(['assignment', 'labRecord', 'project', 'quiz', 'exam']);
const ELECTIVE_GROUPS = new Set(['core', 'dept', 'open']);
const DEADLINE_TYPES = new Set(['soft', 'hard', 'milestone', 'exam']);
const PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);
const COMPLETION_STATUSES = new Set(['not_started', 'in_progress', 'completed']);

/**
 * Pure strict CSV validator for all 7 academic tables with column mapping,
 * duplicate detection (in-file + existing DB), date validation, and FK consistency checks.
 * Never silently discards invalid rows: returns exact physical line-number issues.
 */
export function validateEntityCsv(
  entity: ImportEntityType,
  rawCsv: string,
  columnMapping: Record<string, string>,
  existing: LiveDatasetBundle,
  semesterContext?: CsvSemesterContext,
  options?: { allowUpdateExisting?: boolean },
): MultiCsvValidationResult {
  const spec = ENTITY_IMPORT_SPECS[entity];
  const errors: MultiCsvIssue[] = [];
  const warnings: string[] = [];
  const allowUpdateExisting = options?.allowUpdateExisting ?? false;

  const buildResult = (
    headers: string[],
    totalRows: number,
    validRecords: ParsedEntityRecord[],
  ): MultiCsvValidationResult => ({
    entity,
    ok: errors.length === 0 && validRecords.length > 0,
    headers,
    totalRows,
    validRecords,
    errors,
    warnings,
    duplicateInFileCount: errors.filter((e) => e.category === 'duplicate_in_file').length,
    duplicateInDbCount: errors.filter((e) => e.category === 'duplicate_in_db').length,
    foreignKeyErrorCount: errors.filter((e) => e.category === 'foreign_key').length,
    invalidDateCount: errors.filter((e) => e.category === 'invalid_date').length,
    missingFieldCount: errors.filter((e) => e.category === 'missing_field').length,
  });

  if (!rawCsv || rawCsv.trim().length === 0) {
    errors.push({ line: 1, category: 'structure', message: 'CSV input is empty.' });
    return buildResult([], 0, []);
  }

  let rows;
  try {
    rows = parseCsvMatrixWithLines(rawCsv);
  } catch (err) {
    errors.push({
      line: 1,
      category: 'structure',
      message: err instanceof Error ? err.message : 'Failed to parse CSV.',
    });
    return buildResult([], 0, []);
  }

  if (rows.length < 2) {
    errors.push({
      line: rows[0]?.lineNumber ?? 1,
      category: 'structure',
      message: 'CSV must include a header row and at least one data row.',
    });
    return buildResult(rows[0]?.cells.map((c) => c.trim()) ?? [], 0, []);
  }

  const totalRows = rows.length - 1;
  const headerLine = rows[0].lineNumber;
  const headers = rows[0].cells.map((c) => c.trim());

  if (totalRows > MAX_CSV_ROWS) {
    errors.push({
      line: headerLine,
      category: 'structure',
      message: `CSV has ${totalRows} data rows, exceeding the ${MAX_CSV_ROWS}-row safety limit.`,
    });
    return buildResult(headers, totalRows, []);
  }

  const headerIndex = new Map<string, number>();
  headers.forEach((h, idx) => {
    if (h.length > 0 && !headerIndex.has(h)) {
      headerIndex.set(h, idx);
    }
  });

  const missingMappings = spec.fields.filter(
    (f) => f.required && (!columnMapping[f.key] || !headerIndex.has(columnMapping[f.key])),
  );
  if (missingMappings.length > 0) {
    for (const mf of missingMappings) {
      errors.push({
        line: headerLine,
        field: mf.key,
        category: 'missing_field',
        message: `Required column "${mf.label}" is not mapped to any CSV header.`,
      });
    }
    return buildResult(headers, totalRows, []);
  }

  const existingFaculty = new Set(existing.faculty.map((f) => f.facultyCode));
  const existingStudents = new Set(existing.students.map((s) => s.studentCode));
  const existingSubjects = new Set(existing.subjects.map((s) => s.subjectCode));
  const existingEnrollments = new Set(
    existing.enrollments.map((e) => `${e.studentCode}__${e.subjectCode}`),
  );
  const existingAssignments = new Map(
    existing.assignments.map((a) => [a.assignmentCode, a]),
  );
  const existingDeadlines = new Set(existing.deadlines.map((d) => d.assignmentId));
  const existingWorkloads = new Set(
    existing.workloadRecords.map((w) => `${w.studentCode}__${w.assignmentId}`),
  );

  const seenKeys = new Set<string>();
  const validRecords: ParsedEntityRecord[] = [];

  const cellValue = (cells: string[], fieldKey: string): string => {
    const mapped = columnMapping[fieldKey];
    if (!mapped) return '';
    const idx = headerIndex.get(mapped);
    if (idx === undefined) return '';
    return (cells[idx] ?? '').trim();
  };

  for (let i = 1; i < rows.length; i++) {
    const line = rows[i].lineNumber;
    const cells = rows[i].cells;
    let rowFailed = false;

    const fail = (
      field: string,
      category: ValidationIssueCategory,
      message: string,
    ) => {
      rowFailed = true;
      errors.push({ line, field, category, message });
    };

    const requireCode = (field: string): string => {
      const raw = cellValue(cells, field);
      if (!raw) {
        fail(field, 'missing_field', `Missing required field "${field}".`);
        return '';
      }
      const parsed = codeSchema.safeParse(raw);
      if (!parsed.success) {
        fail(field, 'invalid_type', `${field}: ${parsed.error.issues[0]?.message ?? 'invalid code'}`);
        return '';
      }
      return parsed.data;
    };

    const requireText = (field: string, maxLen: number): string => {
      const raw = cellValue(cells, field);
      if (!raw) {
        fail(field, 'missing_field', `Missing required field "${field}".`);
        return '';
      }
      if (raw.length > maxLen) {
        fail(field, 'invalid_type', `${field} exceeds ${maxLen} characters.`);
        return '';
      }
      return raw;
    };

    const checkKeyUniqueness = (key: string, field: string, existsInDb: boolean) => {
      if (!key) return;
      if (seenKeys.has(key)) {
        fail(field, 'duplicate_in_file', `Duplicate record "${key}" appears more than once in this CSV.`);
      } else {
        seenKeys.add(key);
        if (existsInDb) {
          if (allowUpdateExisting) {
            warnings.push(`Line ${line}: "${key}" already exists in database and will be updated.`);
          } else {
            fail(
              field,
              'duplicate_in_db',
              `Record "${key}" already exists in the database (enable "Update existing records" to overwrite).`,
            );
          }
        }
      }
    };

    if (entity === 'faculty') {
      const facultyCode = requireCode('faculty_code');
      const department = requireText('department', 60);
      const rawName = cellValue(cells, 'name') || facultyCode;
      const rawTitle = cellValue(cells, 'title') || 'Faculty';
      if (rawName.length > 120) fail('name', 'invalid_type', 'name exceeds 120 characters.');
      if (rawTitle.length > 80) fail('title', 'invalid_type', 'title exceeds 80 characters.');
      checkKeyUniqueness(facultyCode, 'faculty_code', existingFaculty.has(facultyCode));
      if (!rowFailed) {
        validRecords.push({
          facultyCode,
          name: rawName,
          title: rawTitle,
          department,
        } satisfies DbFaculty);
      }
    } else if (entity === 'students') {
      const studentCode = requireCode('student_code');
      const department = requireText('department', 60);
      const section = requireText('section', 24);
      const rawSem = cellValue(cells, 'semester');
      const semester = Number(rawSem);
      if (!rawSem) {
        fail('semester', 'missing_field', 'Missing required field "semester".');
      } else if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
        fail('semester', 'invalid_type', `Invalid semester "${rawSem}" (must be integer 1–12).`);
      }
      const rawName = cellValue(cells, 'name') || `Student ${studentCode}`;
      if (rawName.length > 120) fail('name', 'invalid_type', 'name exceeds 120 characters.');
      checkKeyUniqueness(studentCode, 'student_code', existingStudents.has(studentCode));
      if (!rowFailed) {
        validRecords.push({
          studentCode,
          name: rawName,
          department,
          semester,
          section,
        } satisfies DbStudent);
      }
    } else if (entity === 'subjects') {
      const subjectCode = requireCode('subject_code');
      const subjectName = requireText('subject_name', 140);
      const department = requireText('department', 60);
      const facultyCode = requireCode('faculty_code');
      const rawCredits = cellValue(cells, 'credits');
      const credits = Number(rawCredits);
      if (!rawCredits) {
        fail('credits', 'missing_field', 'Missing required field "credits".');
      } else if (!Number.isFinite(credits) || credits <= 0 || credits > 12) {
        fail('credits', 'invalid_type', `Invalid credits "${rawCredits}" (must be > 0 and <= 12).`);
      }
      const rawSem = cellValue(cells, 'semester');
      const semester = Number(rawSem);
      if (!rawSem) {
        fail('semester', 'missing_field', 'Missing required field "semester".');
      } else if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
        fail('semester', 'invalid_type', `Invalid semester "${rawSem}" (must be integer 1–12).`);
      }
      const rawElective = cellValue(cells, 'is_elective');
      const parsedElective = rawElective ? parseBoolFlexible(rawElective) : false;
      if (parsedElective === undefined) {
        fail('is_elective', 'invalid_type', `Invalid boolean "${rawElective}" (use true/false).`);
      }
      const rawGroup = cellValue(cells, 'elective_group') || (parsedElective ? 'dept' : 'core');
      if (!ELECTIVE_GROUPS.has(rawGroup)) {
        fail('elective_group', 'invalid_type', `Invalid elective_group "${rawGroup}" (expected core, dept, or open).`);
      }
      if (facultyCode && !existingFaculty.has(facultyCode)) {
        fail('faculty_code', 'foreign_key', `Unknown faculty_code "${facultyCode}" — import Faculty first.`);
      }
      checkKeyUniqueness(subjectCode, 'subject_code', existingSubjects.has(subjectCode));
      if (!rowFailed) {
        validRecords.push({
          subjectCode,
          subjectName,
          credits: Math.round(credits * 10) / 10,
          semester,
          department,
          isElective: Boolean(parsedElective),
          electiveGroup: rawGroup as DbSubject['electiveGroup'],
          facultyCode,
        } satisfies DbSubject);
      }
    } else if (entity === 'enrollments') {
      const studentCode = requireCode('student_code');
      const subjectCode = requireCode('subject_code');
      if (studentCode && !existingStudents.has(studentCode)) {
        fail('student_code', 'foreign_key', `Unknown student_code "${studentCode}" — import Students first.`);
      }
      if (subjectCode && !existingSubjects.has(subjectCode)) {
        fail('subject_code', 'foreign_key', `Unknown subject_code "${subjectCode}" — import Subjects first.`);
      }
      const key = studentCode && subjectCode ? `${studentCode}__${subjectCode}` : '';
      checkKeyUniqueness(key, 'student_code', existingEnrollments.has(key));
      if (!rowFailed) {
        validRecords.push({ studentCode, subjectCode } satisfies DbEnrollment);
      }
    } else if (entity === 'assignments') {
      const assignmentCode = requireCode('assignment_code');
      const subjectCode = requireCode('subject_code');
      const facultyCode = requireCode('faculty_code');
      const title = requireText('title', 160);
      const assessmentType = cellValue(cells, 'assessment_type');
      if (!assessmentType) {
        fail('assessment_type', 'missing_field', 'Missing required field "assessment_type".');
      } else if (!ASSESSMENT_TYPES.has(assessmentType)) {
        fail(
          'assessment_type',
          'invalid_type',
          `Invalid assessment_type "${assessmentType}" (expected assignment, labRecord, project, quiz, or exam).`,
        );
      }
      const rawHours = cellValue(cells, 'estimated_hours');
      const estimatedHours = Number(rawHours);
      if (!rawHours) {
        fail('estimated_hours', 'missing_field', 'Missing required field "estimated_hours".');
      } else if (!Number.isFinite(estimatedHours) || estimatedHours <= 0 || estimatedHours > 200) {
        fail('estimated_hours', 'invalid_type', `Invalid estimated_hours "${rawHours}" (must be > 0 and <= 200).`);
      }
      const rawDiff = cellValue(cells, 'difficulty');
      const difficulty = rawDiff ? Number(rawDiff) : 3;
      if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
        fail('difficulty', 'invalid_type', `Invalid difficulty "${rawDiff}" (must be integer 1–5).`);
      }
      const rawMovable = cellValue(cells, 'movable');
      const movable = rawMovable ? parseBoolFlexible(rawMovable) : true;
      if (movable === undefined) {
        fail('movable', 'invalid_type', `Invalid movable flag "${rawMovable}" (use true/false).`);
      }
      const lockedReason = cellValue(cells, 'locked_reason');
      if (lockedReason.length > 160) {
        fail('locked_reason', 'invalid_type', 'locked_reason exceeds 160 characters.');
      }
      if (subjectCode && !existingSubjects.has(subjectCode)) {
        fail('subject_code', 'foreign_key', `Unknown subject_code "${subjectCode}" — import Subjects first.`);
      }
      if (facultyCode && !existingFaculty.has(facultyCode)) {
        fail('faculty_code', 'foreign_key', `Unknown faculty_code "${facultyCode}" — import Faculty first.`);
      }
      checkKeyUniqueness(assignmentCode, 'assignment_code', existingAssignments.has(assignmentCode));
      if (!rowFailed) {
        if (movable === false && !lockedReason) {
          warnings.push(`Line ${line} (${assignmentCode}): fixed assignment has no locked_reason.`);
        }
        validRecords.push({
          assignmentCode,
          subjectCode,
          facultyCode,
          title,
          assessmentType: assessmentType as DbAssignment['assessmentType'],
          estimatedHours: Math.round(estimatedHours * 100) / 100,
          difficulty,
          movable: Boolean(movable),
          lockedReason,
        } satisfies DbAssignment);
      }
    } else if (entity === 'deadlines') {
      const assignmentId = requireCode('assignment_id');
      const deadlineDate = cellValue(cells, 'deadline_date');
      if (!deadlineDate) {
        fail('deadline_date', 'missing_field', 'Missing required field "deadline_date".');
      } else if (!isValidIsoDate(deadlineDate)) {
        fail('deadline_date', 'invalid_date', `Invalid calendar date "${deadlineDate}" (expected YYYY-MM-DD).`);
      }
      const deadlineType = cellValue(cells, 'deadline_type') || 'hard';
      if (!DEADLINE_TYPES.has(deadlineType)) {
        fail('deadline_type', 'invalid_type', `Invalid deadline_type "${deadlineType}" (soft, hard, milestone, exam).`);
      }
      const priority = cellValue(cells, 'priority') || 'medium';
      if (!PRIORITIES.has(priority)) {
        fail('priority', 'invalid_type', `Invalid priority "${priority}" (low, medium, high, critical).`);
      }
      const parentAssignment = assignmentId ? existingAssignments.get(assignmentId) : undefined;
      if (assignmentId && !parentAssignment) {
        fail('assignment_id', 'foreign_key', `Unknown assignment_id "${assignmentId}" — import Assignments first.`);
      }
      checkKeyUniqueness(assignmentId, 'assignment_id', existingDeadlines.has(assignmentId));
      if (!rowFailed && parentAssignment) {
        if (semesterContext) {
          if (
            !isWithinSemester(
              deadlineDate,
              semesterContext.semesterStartDate,
              semesterContext.totalWeeks,
            )
          ) {
            warnings.push(
              `Line ${line} (${assignmentId}): deadline ${deadlineDate} is outside the ${semesterContext.totalWeeks}-week semester window.`,
            );
          } else if (isHoliday(deadlineDate, semesterContext.holidays)) {
            warnings.push(`Line ${line} (${assignmentId}): deadline ${deadlineDate} lands on a campus holiday.`);
          } else if (isWeekend(deadlineDate)) {
            warnings.push(`Line ${line} (${assignmentId}): deadline ${deadlineDate} lands on a weekend.`);
          }
        }
        validRecords.push({
          assignmentId,
          facultyCode: parentAssignment.facultyCode,
          deadlineDate,
          deadlineType: deadlineType as DbDeadline['deadlineType'],
          priority: priority as DbDeadline['priority'],
        } satisfies DbDeadline);
      }
    } else if (entity === 'workload_records') {
      const studentCode = requireCode('student_code');
      const assignmentId = requireCode('assignment_id');
      const rawEst = cellValue(cells, 'estimated_hours');
      const estimatedHours = Number(rawEst);
      if (!rawEst) {
        fail('estimated_hours', 'missing_field', 'Missing required field "estimated_hours".');
      } else if (!Number.isFinite(estimatedHours) || estimatedHours < 0 || estimatedHours > 200) {
        fail('estimated_hours', 'invalid_type', `Invalid estimated_hours "${rawEst}" (0–200).`);
      }
      const rawActual = cellValue(cells, 'actual_hours');
      const actualHours = rawActual ? Number(rawActual) : 0;
      if (rawActual && (!Number.isFinite(actualHours) || actualHours < 0 || actualHours > 200)) {
        fail('actual_hours', 'invalid_type', `Invalid actual_hours "${rawActual}" (0–200).`);
      }
      const completionStatus = cellValue(cells, 'completion_status');
      if (!completionStatus) {
        fail('completion_status', 'missing_field', 'Missing required field "completion_status".');
      } else if (!COMPLETION_STATUSES.has(completionStatus)) {
        fail(
          'completion_status',
          'invalid_type',
          `Invalid completion_status "${completionStatus}" (not_started, in_progress, completed).`,
        );
      }
      const rawWeek = cellValue(cells, 'week_number');
      const weekNumber = Number(rawWeek);
      if (!rawWeek) {
        fail('week_number', 'missing_field', 'Missing required field "week_number".');
      } else if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 26) {
        fail('week_number', 'invalid_type', `Invalid week_number "${rawWeek}" (integer 1–26).`);
      }
      if (studentCode && !existingStudents.has(studentCode)) {
        fail('student_code', 'foreign_key', `Unknown student_code "${studentCode}" — import Students first.`);
      }
      if (assignmentId && !existingAssignments.has(assignmentId)) {
        fail('assignment_id', 'foreign_key', `Unknown assignment_id "${assignmentId}" — import Assignments first.`);
      }
      const key = studentCode && assignmentId ? `${studentCode}__${assignmentId}` : '';
      checkKeyUniqueness(key, 'student_code', existingWorkloads.has(key));
      if (!rowFailed) {
        validRecords.push({
          studentCode,
          assignmentId,
          estimatedHours: Math.round(estimatedHours * 100) / 100,
          actualHours: Math.round(actualHours * 100) / 100,
          completionStatus: completionStatus as DbWorkloadRecord['completionStatus'],
          weekNumber,
        } satisfies DbWorkloadRecord);
      }
    }
  }

  return buildResult(headers, totalRows, validRecords);
}
