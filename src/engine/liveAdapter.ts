import type {
  ActualLog,
  Course,
  ElectiveGroup,
  FacultyMember,
  Student,
  Task,
  TaskType,
} from './types';

export type AppMode = 'simulation' | 'live';
export type UserRbacRole = 'hod' | 'faculty' | 'student';
export type DeadlineType = 'soft' | 'hard' | 'milestone' | 'exam';
export type DeadlinePriority = 'low' | 'medium' | 'high' | 'critical';
export type CompletionStatus = 'not_started' | 'in_progress' | 'completed';

export interface DbStudent {
  studentCode: string;
  name: string;
  department: string;
  semester: number;
  section: string;
}

export interface DbFaculty {
  facultyCode: string;
  name: string;
  title: string;
  department: string;
}

export interface DbSubject {
  subjectCode: string;
  subjectName: string;
  credits: number;
  semester: number;
  department: string;
  isElective: boolean;
  electiveGroup: ElectiveGroup;
  facultyCode: string;
}

export interface DbEnrollment {
  studentCode: string;
  subjectCode: string;
}

export interface DbAssignment {
  assignmentCode: string;
  subjectCode: string;
  facultyCode: string;
  title: string;
  assessmentType: TaskType;
  estimatedHours: number;
  difficulty: number;
  movable: boolean;
  lockedReason: string;
}

export interface DbDeadline {
  assignmentId: string;
  facultyCode: string;
  deadlineDate: string; // YYYY-MM-DD
  deadlineType: DeadlineType;
  priority: DeadlinePriority;
}

export interface DbWorkloadRecord {
  studentCode: string;
  assignmentId: string;
  estimatedHours: number;
  actualHours: number;
  completionStatus: CompletionStatus;
  weekNumber: number;
}

export interface OptimizationAuditRecord {
  id: string;
  approvedByUid: string;
  moveCount: number;
  beforePeakHours: number;
  afterPeakHours: number;
  peakReductionPercent?: number;
  beforeStudentWeeksOver: number;
  afterStudentWeeksOver: number;
  summary: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'approved';
  createdAtIso: string;
  createdByName?: string;
  reviewedByName?: string;
  reviewedAtIso?: string;
  decisionNote?: string;
}

export interface LiveDatasetBundle {
  students: DbStudent[];
  faculty: DbFaculty[];
  subjects: DbSubject[];
  enrollments: DbEnrollment[];
  assignments: DbAssignment[];
  deadlines: DbDeadline[];
  workloadRecords: DbWorkloadRecord[];
}

export interface DatasetMetadataMaps {
  studentMeta: Record<string, { department: string; semester: number; section: string }>;
  subjectMeta: Record<string, { department: string; semester: number; credits: number }>;
  assignmentMeta: Record<
    string,
    { difficulty: number; deadlineType: DeadlineType; priority: DeadlinePriority }
  >;
}

export interface LiveTableCounts {
  students: number;
  faculty: number;
  subjects: number;
  enrollments: number;
  assignments: number;
  deadlines: number;
  workloadRecords: number;
  total: number;
}

export function emptyLiveDataset(): LiveDatasetBundle {
  return {
    students: [],
    faculty: [],
    subjects: [],
    enrollments: [],
    assignments: [],
    deadlines: [],
    workloadRecords: [],
  };
}

export function countLiveRecords(bundle: LiveDatasetBundle): LiveTableCounts {
  const students = bundle.students.length;
  const faculty = bundle.faculty.length;
  const subjects = bundle.subjects.length;
  const enrollments = bundle.enrollments.length;
  const assignments = bundle.assignments.length;
  const deadlines = bundle.deadlines.length;
  const workloadRecords = bundle.workloadRecords.length;
  return {
    students,
    faculty,
    subjects,
    enrollments,
    assignments,
    deadlines,
    workloadRecords,
    total:
      students +
      faculty +
      subjects +
      enrollments +
      assignments +
      deadlines +
      workloadRecords,
  };
}

/**
 * Pure adapter translating the 7 relational academic tables into the exact
 * structures consumed by the existing deterministic workload & optimizer engine.
 */
export function adaptLiveDatasetToEngine(bundle: LiveDatasetBundle): {
  students: Student[];
  faculty: FacultyMember[];
  courses: Course[];
  tasks: Task[];
  logs: ActualLog[];
  meta: DatasetMetadataMaps;
  unscheduledAssignmentsCount: number;
  departmentLabel: string;
  termLabel: string;
} {
  const enrollmentsByStudent = new Map<string, string[]>();
  const validSubjectCodes = new Set(bundle.subjects.map((s) => s.subjectCode));

  for (const enr of bundle.enrollments) {
    if (!validSubjectCodes.has(enr.subjectCode)) continue;
    const list = enrollmentsByStudent.get(enr.studentCode) ?? [];
    if (!list.includes(enr.subjectCode)) {
      list.push(enr.subjectCode);
    }
    enrollmentsByStudent.set(enr.studentCode, list);
  }

  const studentMeta: DatasetMetadataMaps['studentMeta'] = {};
  const students: Student[] = bundle.students.map((s) => {
    studentMeta[s.studentCode] = {
      department: s.department,
      semester: s.semester,
      section: s.section,
    };
    return {
      id: s.studentCode,
      name: s.name,
      batch: `${s.department}-${s.semester}${s.section}`,
      courseIds: enrollmentsByStudent.get(s.studentCode) ?? [],
    };
  });

  const faculty: FacultyMember[] = bundle.faculty.map((f) => ({
    id: f.facultyCode,
    name: f.name,
    title: f.title || 'Faculty',
    department: f.department,
  }));

  const subjectMeta: DatasetMetadataMaps['subjectMeta'] = {};
  const courses: Course[] = bundle.subjects.map((sub) => {
    subjectMeta[sub.subjectCode] = {
      department: sub.department,
      semester: sub.semester,
      credits: sub.credits,
    };
    return {
      id: sub.subjectCode,
      code: sub.subjectCode,
      name: sub.subjectName,
      facultyId: sub.facultyCode,
      isElective: sub.isElective,
      electiveGroup: sub.electiveGroup,
    };
  });

  const deadlineByAssignment = new Map<string, DbDeadline>();
  for (const dl of bundle.deadlines) {
    deadlineByAssignment.set(dl.assignmentId, dl);
  }

  const assignmentMeta: DatasetMetadataMaps['assignmentMeta'] = {};
  const tasks: Task[] = [];
  let unscheduledAssignmentsCount = 0;

  for (const asg of bundle.assignments) {
    const dl = deadlineByAssignment.get(asg.assignmentCode);
    if (!dl) {
      unscheduledAssignmentsCount += 1;
      continue;
    }
    assignmentMeta[asg.assignmentCode] = {
      difficulty: asg.difficulty,
      deadlineType: dl.deadlineType,
      priority: dl.priority,
    };
    tasks.push({
      id: asg.assignmentCode,
      courseId: asg.subjectCode,
      title: asg.title,
      type: asg.assessmentType,
      effortHours: asg.estimatedHours,
      dueDate: dl.deadlineDate,
      movable: asg.movable,
      ...(asg.lockedReason.trim().length > 0 ? { lockedReason: asg.lockedReason.trim() } : {}),
    });
  }

  const validTaskIds = new Set(tasks.map((t) => t.id));
  const logs: ActualLog[] = [];
  for (const wr of bundle.workloadRecords) {
    if (wr.actualHours > 0 && validTaskIds.has(wr.assignmentId)) {
      logs.push({
        id: `${wr.studentCode}__${wr.assignmentId}`,
        taskId: wr.assignmentId,
        studentId: wr.studentCode,
        hours: wr.actualHours,
      });
    }
  }

  const depts = Array.from(
    new Set([
      ...bundle.students.map((s) => s.department),
      ...bundle.subjects.map((s) => s.department),
    ]),
  ).sort();
  const sems = Array.from(
    new Set([
      ...bundle.students.map((s) => s.semester),
      ...bundle.subjects.map((s) => s.semester),
    ]),
  ).sort((a, b) => a - b);

  const departmentLabel =
    depts.length === 0
      ? 'Live Database (Empty)'
      : depts.length === 1
        ? `${depts[0]}${sems.length === 1 ? ` Semester ${sems[0]}` : ''}`
        : `${depts.length} Departments (${depts.slice(0, 3).join(', ')})`;

  const termLabel =
    sems.length === 0
      ? 'Connected Workspace'
      : sems.length === 1
        ? `Semester ${sems[0]} · Live`
        : `Semesters ${sems.join(', ')} · Live`;

  return {
    students,
    faculty,
    courses,
    tasks,
    logs,
    meta: { studentMeta, subjectMeta, assignmentMeta },
    unscheduledAssignmentsCount,
    departmentLabel,
    termLabel,
  };
}

/**
 * Compact 10-document synthetic starter bundle for explicit one-click initialization
 * in Live Data Mode (stays strictly within the <= 10 docs starter seeding budget).
 */
export function buildCompactStarterBundle(): LiveDatasetBundle {
  return {
    faculty: [
      { facultyCode: 'FAC-01', name: 'Dr. Aarav Kulkarni', title: 'Professor', department: 'CSE' },
    ],
    subjects: [
      {
        subjectCode: 'CS301',
        subjectName: 'Algorithms',
        credits: 4,
        semester: 5,
        department: 'CSE',
        isElective: false,
        electiveGroup: 'core',
        facultyCode: 'FAC-01',
      },
      {
        subjectCode: 'CS302',
        subjectName: 'Operating Systems',
        credits: 4,
        semester: 5,
        department: 'CSE',
        isElective: false,
        electiveGroup: 'core',
        facultyCode: 'FAC-01',
      },
    ],
    students: [
      { studentCode: 'STU-01', name: 'Synthetic Student 01', department: 'CSE', semester: 5, section: 'A' },
    ],
    enrollments: [
      { studentCode: 'STU-01', subjectCode: 'CS301' },
      { studentCode: 'STU-01', subjectCode: 'CS302' },
    ],
    assignments: [
      {
        assignmentCode: 'ASG-01',
        subjectCode: 'CS301',
        facultyCode: 'FAC-01',
        title: 'Graph Algorithms Problem Set',
        assessmentType: 'assignment',
        estimatedHours: 14,
        difficulty: 4,
        movable: true,
        lockedReason: '',
      },
      {
        assignmentCode: 'ASG-02',
        subjectCode: 'CS302',
        facultyCode: 'FAC-01',
        title: 'Kernel Threads Lab Record',
        assessmentType: 'labRecord',
        estimatedHours: 14,
        difficulty: 4,
        movable: true,
        lockedReason: '',
      },
    ],
    deadlines: [
      {
        assignmentId: 'ASG-01',
        facultyCode: 'FAC-01',
        deadlineDate: '2026-09-18',
        deadlineType: 'hard',
        priority: 'high',
      },
      {
        assignmentId: 'ASG-02',
        facultyCode: 'FAC-01',
        deadlineDate: '2026-09-18',
        deadlineType: 'hard',
        priority: 'high',
      },
    ],
    workloadRecords: [],
  };
}

/**
 * Derive metadata maps from the existing Simulation Mode seed dataset
 * so multi-facet filters work seamlessly across both Simulation and Live modes.
 */
export function buildSimulationMetadata(
  students: readonly Student[],
  courses: readonly Course[],
  tasks: readonly Task[],
): DatasetMetadataMaps {
  const studentMeta: DatasetMetadataMaps['studentMeta'] = {};
  for (const s of students) {
    const m = /^([A-Za-z]+)-(\d+)([A-Za-z]*)$/.exec(s.batch);
    studentMeta[s.id] = {
      department: m?.[1] ?? 'CSE',
      semester: m ? Number(m[2]) : 5,
      section: m?.[3] || 'A',
    };
  }
  const subjectMeta: DatasetMetadataMaps['subjectMeta'] = {};
  for (const c of courses) {
    subjectMeta[c.id] = {
      department: c.electiveGroup === 'open' ? 'OE' : 'CSE',
      semester: 5,
      credits: c.isElective ? 3 : 4,
    };
  }
  const assignmentMeta: DatasetMetadataMaps['assignmentMeta'] = {};
  for (const t of tasks) {
    assignmentMeta[t.id] = {
      difficulty: t.type === 'exam' ? 5 : t.type === 'project' ? 4 : t.type === 'assignment' ? 3 : 2,
      deadlineType: t.type === 'exam' ? 'exam' : t.type === 'project' ? 'milestone' : 'hard',
      priority: !t.movable ? 'critical' : t.effortHours >= 8 ? 'high' : t.effortHours >= 4 ? 'medium' : 'low',
    };
  }
  return { studentMeta, subjectMeta, assignmentMeta };
}
