import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ANALYTICS_FILTERS,
  ORDERED_IMPORT_ENTITIES,
  RISK_DISCLAIMER,
  adaptLiveDatasetToEngine,
  applyAnalyticsFilters,
  buildCompactStarterBundle,
  buildSimulationMetadata,
  computeAcademicAnalytics,
  computeDeadlineIntelligence,
  computeSemesterLoad,
  countLiveRecords,
  detectColumnMapping,
  emptyLiveDataset,
  extractCsvHeaders,
  extractFilterOptions,
  flattenPeaks,
  generateEntityCsvTemplate,
  generateSeedData,
  hasActiveAnalyticsFilters,
  validateEntityCsv,
  type DbAssignment,
  type DbDeadline,
  type DbEnrollment,
  type DbFaculty,
  type DbStudent,
  type DbSubject,
  type LiveDatasetBundle,
  type Task,
} from './index';

describe('SyncLoad — Live Data Adapter', () => {
  it('keeps the compact starter bundle strictly within <= 10 documents', () => {
    const starter = buildCompactStarterBundle();
    const counts = countLiveRecords(starter);
    expect(counts.total).toBeLessThanOrEqual(10);
    expect(counts.total).toBe(10);
    expect(counts.faculty).toBe(1);
    expect(counts.subjects).toBe(2);
    expect(counts.students).toBe(1);
    expect(counts.enrollments).toBe(2);
    expect(counts.assignments).toBe(2);
    expect(counts.deadlines).toBe(2);
  });

  it('joins 7 relational tables accurately and counts unscheduled assignments', () => {
    const bundle = buildCompactStarterBundle();
    bundle.assignments.push({
      assignmentCode: 'ASG-UNSCHED',
      subjectCode: 'CS301',
      facultyCode: 'FAC-01',
      title: 'Draft Without Deadline',
      assessmentType: 'quiz',
      estimatedHours: 2,
      difficulty: 2,
      movable: true,
      lockedReason: '',
    });
    bundle.workloadRecords.push({
      studentCode: 'STU-01',
      assignmentId: 'ASG-01',
      estimatedHours: 14,
      actualHours: 16,
      completionStatus: 'completed',
      weekNumber: 6,
    });

    const adapted = adaptLiveDatasetToEngine(bundle);
    expect(adapted.students).toHaveLength(1);
    expect(adapted.students[0].courseIds).toEqual(['CS301', 'CS302']);
    expect(adapted.courses).toHaveLength(2);
    expect(adapted.tasks).toHaveLength(2);
    expect(adapted.unscheduledAssignmentsCount).toBe(1);
    expect(adapted.logs).toHaveLength(1);
    expect(adapted.logs[0].hours).toBe(16);
    expect(adapted.meta.studentMeta['STU-01']).toEqual({
      department: 'CSE',
      semester: 5,
      section: 'A',
    });
  });

  it('produces clean empty adaptation for an empty live database', () => {
    const adapted = adaptLiveDatasetToEngine(emptyLiveDataset());
    expect(adapted.students).toHaveLength(0);
    expect(adapted.tasks).toHaveLength(0);
    expect(adapted.departmentLabel).toMatch(/empty/i);
  });
});

describe('SyncLoad — Multi-Table CSV Validation (7 Entities)', () => {
  it('round-trips every generated sample template in strict FK dependency order', () => {
    const db: LiveDatasetBundle = emptyLiveDataset();
    const seed = generateSeedData();

    for (const entity of ORDERED_IMPORT_ENTITIES) {
      const csv = generateEntityCsvTemplate(entity);
      const { headers, error } = extractCsvHeaders(csv);
      expect(error).toBeUndefined();
      const mapping = detectColumnMapping(entity, headers);
      const result = validateEntityCsv(entity, csv, mapping, db, {
        semesterStartDate: seed.settings.semesterStartDate,
        totalWeeks: seed.settings.totalWeeks,
        holidays: seed.settings.holidays,
      });

      expect(result.ok, `Expected ${entity} sample template to pass: ${JSON.stringify(result.errors)}`).toBe(true);
      expect(result.validRecords.length).toBeGreaterThan(0);

      if (entity === 'faculty') db.faculty = result.validRecords as DbFaculty[];
      if (entity === 'students') db.students = result.validRecords as DbStudent[];
      if (entity === 'subjects') db.subjects = result.validRecords as DbSubject[];
      if (entity === 'enrollments') db.enrollments = result.validRecords as DbEnrollment[];
      if (entity === 'assignments') db.assignments = result.validRecords as DbAssignment[];
      if (entity === 'deadlines') db.deadlines = result.validRecords as DbDeadline[];
    }
  });

  it('supports custom header names via explicit column mapping', () => {
    const csv = [
      'instr_id,instr_name,rank_title,dept_code',
      'FAC-99,Dr. Maya Rao,Professor,ECE',
    ].join('\n');
    const mapping = {
      faculty_code: 'instr_id',
      name: 'instr_name',
      title: 'rank_title',
      department: 'dept_code',
    };
    const res = validateEntityCsv('faculty', csv, mapping, emptyLiveDataset());
    expect(res.ok).toBe(true);
    expect(res.validRecords).toHaveLength(1);
    expect((res.validRecords[0] as DbFaculty).facultyCode).toBe('FAC-99');
  });

  it('flags in-file duplicates, DB duplicates, invalid calendar dates, missing fields, and FK violations with exact line numbers', () => {
    const existing = buildCompactStarterBundle();

    // 1. In-file + DB duplicate students + missing dept
    const studentCsv = [
      'student_code,name,department,semester,section', // line 1
      'STU-01,Existing Dup,CSE,5,A', // line 2 -> DB dup
      '', // line 3 blank
      'STU-50,New One,CSE,5,A', // line 4 ok
      'STU-50,Infile Dup,CSE,5,B', // line 5 -> in-file dup
      'STU-51,Missing Dept,,5,A', // line 6 -> missing field
    ].join('\n');
    const stuMap = detectColumnMapping('students', extractCsvHeaders(studentCsv).headers);
    const stuRes = validateEntityCsv('students', studentCsv, stuMap, existing);
    expect(stuRes.ok).toBe(false);
    expect(stuRes.duplicateInDbCount).toBe(1);
    expect(stuRes.duplicateInFileCount).toBe(1);
    expect(stuRes.missingFieldCount).toBeGreaterThanOrEqual(1);
    expect(stuRes.errors.some((e) => e.line === 2 && e.category === 'duplicate_in_db')).toBe(true);
    expect(stuRes.errors.some((e) => e.line === 5 && e.category === 'duplicate_in_file')).toBe(true);
    expect(stuRes.errors.some((e) => e.line === 6)).toBe(true);

    // allowUpdateExisting permits updating existing DB code
    const updateCsv = [
      'student_code,name,department,semester,section',
      'STU-01,Updated Label,CSE,5,B',
    ].join('\n');
    const updRes = validateEntityCsv('students', updateCsv, stuMap, existing, undefined, {
      allowUpdateExisting: true,
    });
    expect(updRes.ok).toBe(true);

    // 2. Deadlines: FK error + impossible calendar date
    const dlCsv = [
      'assignment_id,faculty_code,deadline_date,deadline_type,priority',
      'ASG-MISSING,FAC-01,2026-09-18,hard,high',
      'ASG-01,FAC-01,2026-02-30,hard,high',
    ].join('\n');
    const dlMap = detectColumnMapping('deadlines', extractCsvHeaders(dlCsv).headers);
    const dlRes = validateEntityCsv('deadlines', dlCsv, dlMap, existing, undefined, {
      allowUpdateExisting: true,
    });
    expect(dlRes.ok).toBe(false);
    expect(dlRes.foreignKeyErrorCount).toBeGreaterThanOrEqual(1);
    expect(dlRes.invalidDateCount).toBeGreaterThanOrEqual(1);
  });
});

describe('SyncLoad — Live Analytics & Multi-Facet Filters', () => {
  it('filters slices accurately and concentration bands sum to totalStudents', () => {
    const data = generateSeedData();
    const meta = buildSimulationMetadata(data.students, data.courses, data.tasks);
    const options = extractFilterOptions(
      data.students,
      data.faculty,
      data.courses,
      meta,
      data.settings.totalWeeks,
    );
    expect(options.departments.length).toBeGreaterThan(0);
    expect(options.subjects.length).toBe(data.courses.length);
    expect(hasActiveAnalyticsFilters(DEFAULT_ANALYTICS_FILTERS)).toBe(false);

    const singleCourseFilter = {
      ...DEFAULT_ANALYTICS_FILTERS,
      subjectId: data.courses[0].id,
    };
    expect(hasActiveAnalyticsFilters(singleCourseFilter)).toBe(true);
    const slice = applyAnalyticsFilters(
      data.students,
      data.courses,
      data.tasks,
      data.logs,
      data.settings,
      meta,
      singleCourseFilter,
      0,
    );
    expect(slice.courses).toHaveLength(1);
    expect(slice.tasks.every((t) => t.courseId === data.courses[0].id)).toBe(true);

    const fullReport = computeSemesterLoad(
      data.students,
      data.courses,
      data.tasks,
      data.logs,
      data.settings,
    );
    const summary = computeAcademicAnalytics(
      data.students,
      data.faculty,
      data.courses,
      data.tasks,
      fullReport,
      data.settings,
    );
    const bandSum = summary.concentrationBands.reduce((acc, b) => acc + b.count, 0);
    expect(bandSum).toBe(summary.totalStudents);
    expect(summary.facultyDistribution.length).toBeGreaterThan(0);
    const shareSum = summary.facultyDistribution.reduce((acc, f) => acc + f.sharePct, 0);
    expect(Math.round(shareSum)).toBe(100);
  });
});

describe('SyncLoad — 4-Tier Deadline Intelligence', () => {
  it('classifies seeded crunch weeks into transparent risk tiers with disclaimer', () => {
    const data = generateSeedData();
    const report = computeSemesterLoad(
      data.students,
      data.courses,
      data.tasks,
      data.logs,
      data.settings,
    );
    const intel = computeDeadlineIntelligence(
      report,
      data.tasks,
      data.courses,
      data.faculty,
      data.settings,
    );
    expect(intel.disclaimer).toBe(RISK_DISCLAIMER);
    expect(intel.weeks).toHaveLength(data.settings.totalWeeks);
    const totalClassified =
      intel.countsByTier.low +
      intel.countsByTier.moderate +
      intel.countsByTier.high +
      intel.countsByTier.critical;
    expect(totalClassified).toBe(data.settings.totalWeeks);
    expect(['high', 'critical']).toContain(intel.overallRisk);
    expect(intel.topAlerts.length).toBeGreaterThan(0);
    expect(intel.topAlerts[0].factors.length).toBeGreaterThan(0);
  });

  it('reports Low risk across all weeks when no tasks are scheduled', () => {
    const data = generateSeedData();
    const emptyReport = computeSemesterLoad(
      data.students,
      data.courses,
      [],
      [],
      data.settings,
    );
    const intel = computeDeadlineIntelligence(
      emptyReport,
      [],
      data.courses,
      data.faculty,
      data.settings,
    );
    expect(intel.overallRisk).toBe('low');
    expect(intel.countsByTier.low).toBe(data.settings.totalWeeks);
    expect(intel.topAlerts).toHaveLength(0);
  });
});

describe('SyncLoad — Explainable Flatten Peaks Constraints', () => {
  it('emits unresolvableConstraints honestly when all overloaded tasks are locked', () => {
    const data = generateSeedData();
    const allLocked: Task[] = [
      {
        id: 'FIX-1',
        courseId: 'CS301',
        title: 'Fixed Core Midterm 1',
        type: 'exam',
        effortHours: 14,
        dueDate: '2026-09-18',
        movable: false,
        lockedReason: 'University exam cell schedule',
      },
      {
        id: 'FIX-2',
        courseId: 'CS302',
        title: 'Fixed Core Midterm 2',
        type: 'exam',
        effortHours: 14,
        dueDate: '2026-09-18',
        movable: false,
        lockedReason: 'University exam cell schedule',
      },
    ];
    const res = flattenPeaks(allLocked, data.students, data.courses, [], data.settings);
    expect(res.improved).toBe(false);
    expect(res.moves).toHaveLength(0);
    expect(res.unresolvableConstraints).toBeDefined();
    expect(res.unresolvableConstraints!.length).toBeGreaterThan(0);
    expect(res.unresolvableConstraints!.some((c) => c.constraintType === 'locked')).toBe(true);
  });

  it('populates feasibility, constraintsChecked, and target week peak metadata on suggested moves', () => {
    const data = generateSeedData();
    const res = flattenPeaks(
      data.tasks,
      data.students,
      data.courses,
      data.logs,
      data.settings,
    );
    expect(res.improved).toBe(true);
    for (const m of res.moves) {
      expect(m.feasible).toBe(true);
      expect(typeof m.originalWeekPeakHours).toBe('number');
      expect(typeof m.proposedWeekPeakHours).toBe('number');
      expect(m.constraintsChecked && m.constraintsChecked.length).toBeGreaterThanOrEqual(3);
    }
  });
});
