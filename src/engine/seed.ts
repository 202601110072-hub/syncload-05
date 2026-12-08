import { DEFAULT_SETTINGS, DEPARTMENT_CONFIG } from './config';
import { addDays } from './dateUtils';
import { createPrng, shuffleDeterministic } from './prng';
import type {
  ActualLog,
  Course,
  DepartmentData,
  FacultyMember,
  Student,
  Task,
} from './types';

const FIRST_NAMES = [
  'Aarav', 'Ananya', 'Rohan', 'Diya', 'Kabir', 'Meera', 'Vikram', 'Isha',
  'Arjun', 'Sneha', 'Dev', 'Kavya', 'Siddharth', 'Priyanka', 'Aditya', 'Riya',
  'Nikhil', 'Tanvi', 'Pranav', 'Nandini', 'Karan', 'Shruti', 'Varun', 'Aisha',
  'Rahul', 'Pooja', 'Harsh', 'Aditi', 'Manav', 'Neha', 'Yash', 'Swati',
  'Ishaan', 'Sanya', 'Aryan', 'Bhavna', 'Rishabh', 'Tara', 'Kunal', 'Zoya',
  'Om', 'Gauri', 'Samarth', 'Simran', 'Vedant', 'Kritika', 'Akash', 'Chitra',
  'Tushar', 'Mitali', 'Parth', 'Radhika', 'Dhruv', 'Shreya', 'Neel', 'Pallavi',
  'Ayush', 'Lavanya', 'Rehan', 'Keerthi',
];

const LAST_NAMES = [
  'Sharma', 'Patel', 'Kulkarni', 'Nair', 'Deshmukh', 'Verma', 'Iyer', 'Rao',
  'Joshi', 'Reddy', 'Mehta', 'Singh', 'Menon', 'Gupta', 'Bhat', 'Kapoor',
  'Chavan', 'Bose', 'Pillai', 'Malhotra', 'Banerjee', 'Das', 'Sawant', 'Gokhale',
  'Agarwal', 'Choudhary', 'Kaur', 'Shetty', 'Trivedi', 'Mishra',
];

/**
 * Helper to compute date from 1-based semester week and 0-based weekday (0=Mon .. 4=Fri).
 */
function weekDay(startDate: string, weekIndex: number, dayOffset: number): string {
  return addDays(startDate, (weekIndex - 1) * 7 + dayOffset);
}

export function generateSeedData(seed: number = DEPARTMENT_CONFIG.seed): DepartmentData {
  const rng = createPrng(seed);
  const start = DEPARTMENT_CONFIG.semesterStartDate;

  const faculty: FacultyMember[] = [
    { id: 'FAC-1', name: 'Dr. Arvind Deshpande', title: 'Professor', department: 'CSE' },
    { id: 'FAC-2', name: 'Dr. Priya Nair', title: 'Associate Professor', department: 'CSE' },
    { id: 'FAC-3', name: 'Prof. Rajesh Kulkarni', title: 'Assistant Professor', department: 'CSE' },
    { id: 'FAC-4', name: 'Dr. Meenakshi Iyer', title: 'Professor', department: 'CSE' },
    { id: 'FAC-5', name: 'Prof. Vikramaditya Rao', title: 'Associate Professor', department: 'CSE' },
    { id: 'FAC-6', name: 'Dr. Sunita Joshi', title: 'Assistant Professor', department: 'CSE' },
    { id: 'FAC-7', name: 'Dr. Sameer Menon', title: 'Professor', department: 'AI & Data' },
    { id: 'FAC-8', name: 'Prof. Kavita Verma', title: 'Associate Professor', department: 'Systems' },
    { id: 'FAC-9', name: 'Dr. Anirudh Bose', title: 'Assistant Professor', department: 'Economics' },
  ];

  // 6 Core courses + 3 Dept Electives + 3 Open Electives
  // Each student enrolls in all 6 core courses + 1 dept elective + 1 open elective.
  const courses: Course[] = [
    { id: 'CS301', code: 'CS301', name: 'Design & Analysis of Algorithms', facultyId: 'FAC-1', isElective: false, electiveGroup: 'core' },
    { id: 'CS302', code: 'CS302', name: 'Operating Systems', facultyId: 'FAC-2', isElective: false, electiveGroup: 'core' },
    { id: 'CS303', code: 'CS303', name: 'Database Management Systems', facultyId: 'FAC-3', isElective: false, electiveGroup: 'core' },
    { id: 'CS304', code: 'CS304', name: 'Computer Networks', facultyId: 'FAC-4', isElective: false, electiveGroup: 'core' },
    { id: 'CS305', code: 'CS305', name: 'Software Engineering', facultyId: 'FAC-5', isElective: false, electiveGroup: 'core' },
    { id: 'CS306', code: 'CS306', name: 'Theory of Computation', facultyId: 'FAC-6', isElective: false, electiveGroup: 'core' },
    // 3 Department electives
    { id: 'EL-ML', code: 'CS351', name: 'Machine Learning', facultyId: 'FAC-7', isElective: true, electiveGroup: 'dept' },
    { id: 'EL-CLD', code: 'CS352', name: 'Cloud Infrastructure', facultyId: 'FAC-8', isElective: true, electiveGroup: 'dept' },
    { id: 'EL-GFX', code: 'CS353', name: 'Computer Graphics', facultyId: 'FAC-5', isElective: true, electiveGroup: 'dept' },
    // 3 Open electives
    { id: 'OE-FIN', code: 'OE311', name: 'Financial Engineering', facultyId: 'FAC-9', isElective: true, electiveGroup: 'open' },
    { id: 'OE-BIO', code: 'OE312', name: 'Bio-Informatics', facultyId: 'FAC-6', isElective: true, electiveGroup: 'open' },
    { id: 'OE-UX', code: 'OE313', name: 'Human-Centered Design', facultyId: 'FAC-3', isElective: true, electiveGroup: 'open' },
  ];

  const coreIds = courses.filter((c) => c.electiveGroup === 'core').map((c) => c.id);

  // Build exact elective distribution for 60 students:
  // Exactly 12 students take (EL-ML + OE-FIN) -> the hidden overloaded group.
  // Remaining 48 students are evenly balanced across the other 8 combinations (6 each).
  const comboAssignments: [string, string][] = [];
  for (let i = 0; i < DEPARTMENT_CONFIG.hiddenGroupSize; i++) {
    comboAssignments.push([
      DEPARTMENT_CONFIG.hiddenDeptElectiveId,
      DEPARTMENT_CONFIG.hiddenOpenElectiveId,
    ]);
  }
  const deptEls = ['EL-ML', 'EL-CLD', 'EL-GFX'];
  const openEls = ['OE-FIN', 'OE-BIO', 'OE-UX'];
  const otherCombos: [string, string][] = [];
  for (const d of deptEls) {
    for (const o of openEls) {
      if (d === DEPARTMENT_CONFIG.hiddenDeptElectiveId && o === DEPARTMENT_CONFIG.hiddenOpenElectiveId) {
        continue;
      }
      otherCombos.push([d, o]);
    }
  }
  const remaining = DEPARTMENT_CONFIG.studentCount - comboAssignments.length;
  for (let i = 0; i < remaining; i++) {
    comboAssignments.push(otherCombos[i % otherCombos.length]);
  }

  const shuffledFirst = shuffleDeterministic(rng, FIRST_NAMES);
  const students: Student[] = [];
  for (let i = 0; i < DEPARTMENT_CONFIG.studentCount; i++) {
    const first = shuffledFirst[i % shuffledFirst.length];
    const last = LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)];
    const [deptEl, openEl] = comboAssignments[i];
    const idNum = String(i + 1).padStart(2, '0');
    const batch = i < 30 ? 'CSE-5A' : 'CSE-5B';
    students.push({
      id: `STU-${idNum}`,
      name: `${first} ${last}`,
      batch,
      courseIds: [...coreIds, deptEl, openEl],
    });
  }

  // 36 tasks carefully structured across 16 weeks:
  // - Calm early weeks (Weeks 1-4)
  // - Crunch Week 6: heavy pile-up of core movable tasks (~30-35h for batch)
  // - Fixed Mid-Semester Exam in Week 8 (movable: false)
  // - Crunch Week 9: heavy pile-up of core movable tasks (~31-36h for batch)
  // - Hidden Elective Crunch in Week 11 & Week 12:
  //     Core load is light (~12h in Wk 11), so batch avg stays ~17-19h (looks green!),
  //     while EL-ML + OE-FIN stack heavy project + assignment + lab right in Wk 11,
  //     pushing ONLY those 12 students to ~31-33h!
  // - Week 13 intentionally sits right around ~20-23h so the Guided Demo's Faculty task
  //   addition causes ~12-18 students to cross the 25h cap and offers a clean suggested move!
  // - Fixed End-Semester Exam in Week 16 (movable: false)
  const tasks: Task[] = [
    // Week 2
    { id: 'T-01', courseId: 'CS301', title: 'Asymptotic Analysis Problem Set', type: 'assignment', effortHours: 4, dueDate: weekDay(start, 2, 3), movable: true },
    { id: 'T-02', courseId: 'CS302', title: 'POSIX Process Lab Record', type: 'labRecord', effortHours: 4, dueDate: weekDay(start, 2, 4), movable: true },
    { id: 'T-03', courseId: 'CS306', title: 'Finite Automata Quiz 1', type: 'quiz', effortHours: 3, dueDate: weekDay(start, 2, 2), movable: true },

    // Week 3
    { id: 'T-04', courseId: 'CS303', title: 'ER Modeling & Normalization Sheet', type: 'assignment', effortHours: 5, dueDate: weekDay(start, 3, 2), movable: true },
    { id: 'T-05', courseId: 'CS304', title: 'Wireshark Packet Trace Lab', type: 'labRecord', effortHours: 4, dueDate: weekDay(start, 3, 4), movable: true },
    { id: 'T-06', courseId: 'EL-CLD', title: 'Docker Containerization Lab', type: 'labRecord', effortHours: 4, dueDate: weekDay(start, 3, 3), movable: true },
    { id: 'T-07', courseId: 'OE-UX', title: 'User Interview Field Notes', type: 'assignment', effortHours: 4, dueDate: weekDay(start, 3, 4), movable: true },

    // Week 4 (light week — room for Wk 6 spillover if needed, plus gentle elective work)
    { id: 'T-08', courseId: 'CS305', title: 'SRS Architecture Document', type: 'assignment', effortHours: 5, dueDate: weekDay(start, 4, 2), movable: true },
    { id: 'T-09', courseId: 'EL-ML', title: 'Linear Regression Baseline', type: 'labRecord', effortHours: 4, dueDate: weekDay(start, 4, 3), movable: true },
    { id: 'T-10', courseId: 'EL-GFX', title: '2D Rasterizer Shader Lab', type: 'labRecord', effortHours: 4, dueDate: weekDay(start, 4, 4), movable: true },
    { id: 'T-11', courseId: 'OE-BIO', title: 'FASTA Sequence Parser', type: 'assignment', effortHours: 4, dueDate: weekDay(start, 4, 3), movable: true },

    // Week 5 (intentionally moderate so Wk 6 tasks can slide into Wk 5)
    { id: 'T-12', courseId: 'CS306', title: 'Context-Free Grammars Sheet', type: 'assignment', effortHours: 4, dueDate: weekDay(start, 5, 2), movable: true },
    { id: 'T-13', courseId: 'OE-FIN', title: 'Bond Pricing Quiz 1', type: 'quiz', effortHours: 3, dueDate: weekDay(start, 5, 3), movable: true },

    // Week 6 — MAJOR CRUNCH WEEK #1 (core pile-up, all movable)
    { id: 'T-14', courseId: 'CS301', title: 'Dynamic Programming Assignment', type: 'assignment', effortHours: 7, dueDate: weekDay(start, 6, 2), movable: true },
    { id: 'T-15', courseId: 'CS302', title: 'CPU Scheduler & Threads Lab', type: 'labRecord', effortHours: 6, dueDate: weekDay(start, 6, 3), movable: true },
    { id: 'T-16', courseId: 'CS303', title: 'SQL Indexing & Triggers Lab', type: 'labRecord', effortHours: 6, dueDate: weekDay(start, 6, 4), movable: true },
    { id: 'T-17', courseId: 'CS304', title: 'TCP Congestion Quiz', type: 'quiz', effortHours: 4, dueDate: weekDay(start, 6, 1), movable: true },
    { id: 'T-18', courseId: 'CS305', title: 'Sprint 1 Prototype Milestone', type: 'assignment', effortHours: 7, dueDate: weekDay(start, 6, 4), movable: true },
    { id: 'T-19', courseId: 'CS306', title: 'Pushdown Automata Problem Set', type: 'assignment', effortHours: 5, dueDate: weekDay(start, 6, 3), movable: true },

    // Week 7 (quiet buffer between Crunch Week 6 and Mid-Sem Exam Week 8)
    { id: 'T-20', courseId: 'EL-CLD', title: 'Kubernetes Deployment Quiz', type: 'quiz', effortHours: 3, dueDate: weekDay(start, 7, 2), movable: true },
    { id: 'T-21', courseId: 'EL-GFX', title: 'Ray-Plane Intersection Assignment', type: 'assignment', effortHours: 4, dueDate: weekDay(start, 7, 3), movable: true },

    // Week 8 — FIXED UNIVERSITY MID-SEMESTER EXAM
    {
      id: 'T-22',
      courseId: 'CS301',
      title: 'Mid-Semester University Exam (Core Block)',
      type: 'exam',
      effortHours: 14,
      dueDate: weekDay(start, 8, 3), // Thu (Fri Oct 2 is Gandhi Jayanti holiday)
      movable: false,
      lockedReason: 'Fixed university mid-semester examination timetable',
    },

    // Week 9 — MAJOR CRUNCH WEEK #2 (post-midsem avalanche)
    { id: 'T-23', courseId: 'CS302', title: 'Deadlock & Semaphore Simulation', type: 'assignment', effortHours: 7, dueDate: weekDay(start, 9, 2), movable: true },
    { id: 'T-24', courseId: 'CS303', title: 'Transaction Recovery Project Part 1', type: 'assignment', effortHours: 8, dueDate: weekDay(start, 9, 3), movable: true },
    { id: 'T-25', courseId: 'CS304', title: 'Socket Chat Server Lab Record', type: 'labRecord', effortHours: 6, dueDate: weekDay(start, 9, 4), movable: true },
    { id: 'T-26', courseId: 'CS305', title: 'Automated Testing & CI Assignment', type: 'assignment', effortHours: 6, dueDate: weekDay(start, 9, 3), movable: true },
    { id: 'T-27', courseId: 'CS301', title: 'Graph Shortest Paths Quiz', type: 'quiz', effortHours: 4, dueDate: weekDay(start, 9, 1), movable: true },
    { id: 'T-28', courseId: 'CS306', title: 'Turing Machine Design Assignment', type: 'assignment', effortHours: 5, dueDate: weekDay(start, 9, 4), movable: true },

    // Week 10 (quiet buffer — allows Week 9 to shift right and Week 11 hidden combo to shift left)
    { id: 'T-29', courseId: 'OE-BIO', title: 'Protein Folding Quiz', type: 'quiz', effortHours: 3, dueDate: weekDay(start, 10, 2), movable: true },
    { id: 'T-30', courseId: 'OE-UX', title: 'Wireframe Critique Deck', type: 'assignment', effortHours: 4, dueDate: weekDay(start, 10, 3), movable: true },

    // Week 11 — HIDDEN ELECTIVE CRUNCH WEEK
    // Core load = 6 + 6 = 12h (so batch avg stays ~17-19h, below 25h cap!)
    // Meanwhile EL-ML (10h) + OE-FIN (10h) = +20h -> 32h ONLY for the 12 students taking both!
    { id: 'T-31', courseId: 'CS304', title: 'Routing Protocols Problem Set', type: 'assignment', effortHours: 6, dueDate: weekDay(start, 11, 3), movable: true },
    { id: 'T-32', courseId: 'CS303', title: 'Query Optimizer Benchmark Lab', type: 'labRecord', effortHours: 6, dueDate: weekDay(start, 11, 4), movable: true },
    { id: 'T-33', courseId: 'EL-ML', title: 'Neural Network Backprop Project', type: 'assignment', effortHours: 10, dueDate: weekDay(start, 11, 3), movable: true },
    { id: 'T-34', courseId: 'OE-FIN', title: 'Monte Carlo Options Pricing Model', type: 'assignment', effortHours: 10, dueDate: weekDay(start, 11, 4), movable: true },

    // Week 12 (light elective submissions for non-hidden students)
    { id: 'T-35', courseId: 'EL-CLD', title: 'Terraform IaC Capstone', type: 'project', effortHours: 10, dueDate: weekDay(start, 12, 4), movable: true },
    { id: 'T-36', courseId: 'EL-GFX', title: 'PBR Lighting Scene Deliverable', type: 'project', effortHours: 10, dueDate: weekDay(start, 12, 4), movable: true },

    // Week 13 — Balanced week (~17h core, ~22h for EL-ML students so adding a Faculty 6-8h task
    // pushes specifically the ~12-24 heavier students over the 25h cap!)
    { id: 'T-37', courseId: 'CS301', title: 'NP-Completeness Reductions Sheet', type: 'assignment', effortHours: 6, dueDate: weekDay(start, 13, 2), movable: true },
    { id: 'T-38', courseId: 'CS305', title: 'Final Sprint Demo & Retrospective', type: 'project', effortHours: 11, dueDate: weekDay(start, 13, 4), movable: true },
    { id: 'T-39', courseId: 'EL-ML', title: 'Model Evaluation Critique', type: 'labRecord', effortHours: 5, dueDate: weekDay(start, 13, 3), movable: true },
    { id: 'T-40', courseId: 'OE-FIN', title: 'Portfolio VaR Lab Record', type: 'labRecord', effortHours: 4, dueDate: weekDay(start, 13, 4), movable: true },

    // Week 14 (light buffer after Week 13 for clash-check recommendation)
    { id: 'T-41', courseId: 'OE-BIO', title: 'Phylogenetic Tree Report', type: 'assignment', effortHours: 5, dueDate: weekDay(start, 14, 3), movable: true },
    { id: 'T-42', courseId: 'OE-UX', title: 'Usability Testing Report', type: 'assignment', effortHours: 5, dueDate: weekDay(start, 14, 4), movable: true },

    // Week 16 — FIXED UNIVERSITY END-SEMESTER EXAM
    {
      id: 'T-43',
      courseId: 'CS302',
      title: 'End-Semester University Exam (Core Block)',
      type: 'exam',
      effortHours: 16,
      dueDate: weekDay(start, 16, 4),
      movable: false,
      lockedReason: 'Fixed university end-semester examination timetable',
    },
  ];

  // Light initial actual-hour logs so calibration starts clean and realistic
  // (a couple of courses have early calibration samples; CS302 assignment starts at k=1.00 for clean demo logging)
  const logs: ActualLog[] = [
    { id: 'LOG-01', taskId: 'T-01', studentId: 'STU-01', hours: 4.5, loggedAt: weekDay(start, 2, 4) },
    { id: 'LOG-02', taskId: 'T-01', studentId: 'STU-14', hours: 4.0, loggedAt: weekDay(start, 2, 4) },
    { id: 'LOG-03', taskId: 'T-04', studentId: 'STU-02', hours: 6.0, loggedAt: weekDay(start, 3, 3) },
  ];

  return {
    departmentName: DEPARTMENT_CONFIG.departmentName,
    termLabel: DEPARTMENT_CONFIG.termLabel,
    seed,
    faculty,
    courses,
    students,
    tasks,
    logs,
    settings: {
      ...DEFAULT_SETTINGS,
      holidays: [...DEFAULT_SETTINGS.holidays],
      leadDays: { ...DEFAULT_SETTINGS.leadDays },
    },
  };
}
