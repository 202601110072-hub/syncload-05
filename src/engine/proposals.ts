import { z } from 'zod';
import { getValidCandidateDates } from './clash';
import { diffDays, getWeekIndex, isValidIsoDate } from './dateUtils';
import { computeSemesterLoad } from './load';
import type { AppMode, UserRbacRole } from './liveAdapter';
import { computeHeadlineMetrics, round2 } from './metrics';
import type {
  ActualLog,
  Course,
  FacultyMember,
  FlattenResult,
  Settings,
  Student,
  Task,
  TaskType,
} from './types';

export type ProposalStoredStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
export type ProposalDisplayStatus = ProposalStoredStatus | 'STALE';

export const SIM_PROPOSALS_STORAGE_KEY = 'cwr_sim_proposals_v1';
export const MAX_STORED_PROPOSALS = 25;
export const MAX_DECISION_NOTE_LENGTH = 300;
const EPS = 1e-6;

export interface ProposalAssignmentChange {
  taskId: string;
  taskTitle: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  taskType: TaskType;
  facultyId: string;
  facultyName: string;
  affectedStudentCount: number;
  affectedGroups: string[];
  originalDate: string;
  proposedDate: string;
  originalWeek: number;
  proposedWeek: number;
  offsetDays: number;
  reason: string;
  constraintsChecked: string[];
  stepNumbers: number[];
}

export interface ProposalWeekDelta {
  weekIndex: number;
  startDate: string;
  beforePeakHours: number;
  afterPeakHours: number;
  deltaPeakHours: number;
  beforeStudentsOverCap: number;
  afterStudentsOverCap: number;
  direction: 'improved' | 'increased' | 'unchanged';
}

export interface ProposalAffectedSummary {
  subjects: { code: string; name: string }[];
  faculty: { id: string; name: string }[];
  studentGroups: string[];
  totalAffectedStudents: number;
}

export interface OptimizationProposalRecord {
  id: string;
  mode: AppMode;
  isSimulated: boolean;
  status: ProposalStoredStatus;
  createdAtIso: string;
  createdByUid: string;
  createdByName: string;
  scheduleFingerprint: string;
  moveCount: number;
  stepCount: number;
  beforePeakHours: number;
  afterPeakHours: number;
  peakReductionHours: number;
  peakReductionPercent: number;
  beforeStudentWeeksOver: number;
  afterStudentWeeksOver: number;
  beforeStudentsOverUnique: number;
  afterStudentsOverUnique: number;
  beforeTotalExcessHours: number;
  afterTotalExcessHours: number;
  summary: string;
  changes: ProposalAssignmentChange[];
  affected: ProposalAffectedSummary;
  weekDeltas: ProposalWeekDelta[];
  improvedWeeks: number[];
  increasedWeeks: number[];
  reviewedAtIso?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  decisionNote?: string;
  /** Optional in-memory full engine result for live 3D before/after preview & unresolvable diagnostics. */
  result?: FlattenResult;
}

export interface ProposalActorContext {
  mode: AppMode;
  uid: string;
  displayName: string;
  role: UserRbacRole | null;
  emailVerified: boolean;
}

export interface ProposalValidationResult {
  valid: boolean;
  isStale: boolean;
  displayStatus: ProposalDisplayStatus;
  reasons: string[];
  warnings: string[];
}

export interface CreateProposalParams {
  result: FlattenResult;
  mode: AppMode;
  courses: readonly Course[];
  faculty: readonly FacultyMember[];
  students: readonly Student[];
  logs: readonly ActualLog[];
  settings: Settings;
  createdByUid?: string;
  createdByName?: string;
  now?: Date;
  proposalId?: string;
}

/**
 * Generates a unique, human-readable, Firestore-safe proposal identifier
 * strictly matching ^[a-zA-Z0-9_\-]+$.
 */
export function generateProposalId(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const mo = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, '0');
  return `PROP_${y}${mo}${d}_${hh}${mm}${ss}_${rand}`;
}

/**
 * Deterministic dual-32-bit FNV-1a hash (16 hex chars) with zero Node crypto dependency.
 */
function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `FP_${p1}${p2}`.toUpperCase();
}

/**
 * Computes a deterministic fingerprint of the active schedule inputs that affect
 * Flatten Peaks validity and workload metrics. Any change to tasks, actual effort
 * logs, caps, move window, holidays, semester bounds, or lead days changes this hash,
 * automatically flagging existing PENDING_APPROVAL proposals as STALE.
 */
export function computeScheduleFingerprint(
  tasks: readonly Task[],
  logs: readonly ActualLog[],
  settings: Settings,
): string {
  const taskPart = [...tasks]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(
      (t) =>
        `${t.id}|${t.courseId}|${t.type}|${t.effortHours}|${t.dueDate}|${t.movable ? 1 : 0}`,
    )
    .join(';');

  const logPart = [...logs]
    .filter((l) => Number.isFinite(l.hours) && l.hours > 0)
    .sort((a, b) => `${a.studentId}|${a.taskId}`.localeCompare(`${b.studentId}|${b.taskId}`))
    .map((l) => `${l.studentId}|${l.taskId}|${round2(l.hours)}`)
    .join(';');

  const holidayPart = [...settings.holidays].sort().join(',');
  const leadPart = [
    settings.leadDays.quiz,
    settings.leadDays.labRecord,
    settings.leadDays.assignment,
    settings.leadDays.project,
    settings.leadDays.exam,
  ].join(',');

  const settingsPart = [
    settings.semesterStartDate,
    settings.totalWeeks,
    settings.referenceDate,
    settings.dailyCapHours,
    settings.weeklyCapHours,
    settings.moveWindowDays,
    holidayPart,
    leadPart,
  ].join('|');

  return fnv1a64Hex(`T[${taskPart}]#L[${logPart}]#S[${settingsPart}]`);
}

/**
 * Safe percentage reduction in peak weekly workload (0 when before <= 0).
 */
export function computePeakReductionPercent(
  beforePeakHours: number,
  afterPeakHours: number,
): number {
  if (!Number.isFinite(beforePeakHours) || beforePeakHours <= EPS) return 0;
  const pct = ((beforePeakHours - afterPeakHours) / beforePeakHours) * 100;
  return round2(Math.max(0, pct));
}

function buildStudentGroupLabel(
  student: Student,
  electiveCodeById: Map<string, string>,
): string {
  const electives = student.courseIds
    .map((cid) => electiveCodeById.get(cid))
    .filter((c): c is string => Boolean(c))
    .sort();
  if (electives.length === 0) return student.batch;
  return `${student.batch} (${electives.join(' + ')})`;
}

/**
 * Consolidates multi-step greedy optimizer moves into one clean net change per
 * distinct rescheduled assignment, enriched with faculty owner, impacted student
 * groups, and per-week workload deltas (improved vs. increased).
 */
export function consolidateProposalChanges(
  result: FlattenResult,
  courses: readonly Course[],
  faculty: readonly FacultyMember[],
  students: readonly Student[],
  settings: Settings,
): {
  changes: ProposalAssignmentChange[];
  affected: ProposalAffectedSummary;
  weekDeltas: ProposalWeekDelta[];
  improvedWeeks: number[];
  increasedWeeks: number[];
} {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const facultyById = new Map(faculty.map((f) => [f.id, f]));
  const electiveCodeById = new Map(
    courses.filter((c) => c.isElective).map((c) => [c.id, c.code]),
  );

  const beforeById = new Map(result.beforeTasks.map((t) => [t.id, t]));
  const stepsByTask = new Map<string, typeof result.moves>();
  for (const m of result.moves) {
    const arr = stepsByTask.get(m.taskId) ?? [];
    arr.push(m);
    stepsByTask.set(m.taskId, arr);
  }

  const subjectMap = new Map<string, { code: string; name: string }>();
  const facultyMap = new Map<string, { id: string; name: string }>();
  const allAffectedStudentIds = new Set<string>();
  const allAffectedGroups = new Set<string>();
  const changes: ProposalAssignmentChange[] = [];

  for (const afterTask of result.afterTasks) {
    const beforeTask = beforeById.get(afterTask.id);
    if (!beforeTask || beforeTask.dueDate === afterTask.dueDate) continue;

    const course = courseById.get(afterTask.courseId);
    const courseCode = course?.code ?? afterTask.courseId;
    const courseName = course?.name ?? afterTask.courseId;
    const facId = course?.facultyId ?? 'UNASSIGNED';
    const facName = facultyById.get(facId)?.name ?? (facId === 'UNASSIGNED' ? 'Unassigned Faculty' : facId);

    const enrolledStudents = students.filter((s) => s.courseIds.includes(afterTask.courseId));
    const groupsForTask = new Set<string>();
    for (const st of enrolledStudents) {
      allAffectedStudentIds.add(st.id);
      const label = buildStudentGroupLabel(st, electiveCodeById);
      groupsForTask.add(label);
      allAffectedGroups.add(label);
    }

    subjectMap.set(courseCode, { code: courseCode, name: courseName });
    facultyMap.set(facId, { id: facId, name: facName });

    const taskSteps = stepsByTask.get(afterTask.id) ?? [];
    const originalWeek = getWeekIndex(beforeTask.dueDate, settings.semesterStartDate);
    const proposedWeek = getWeekIndex(afterTask.dueDate, settings.semesterStartDate);
    const offsetDays = diffDays(afterTask.dueDate, beforeTask.dueDate);

    const totalRelieved = taskSteps.reduce((acc, s) => acc + Math.max(0, s.studentsRelieved), 0);
    const totalPeakCut = round2(
      taskSteps.reduce((acc, s) => acc + Math.max(0, s.peakReductionHours), 0),
    );
    const totalExcessCut = round2(
      taskSteps.reduce((acc, s) => acc + Math.max(0, s.excessReductionHours), 0),
    );

    let reason: string;
    if (taskSteps.length === 1) {
      reason = taskSteps[0].reason;
    } else if (taskSteps.length > 1) {
      const dir = offsetDays > 0 ? 'later' : 'earlier';
      const wkPhrase =
        originalWeek === proposedWeek
          ? `within Week ${originalWeek}`
          : `from Week ${originalWeek} to Week ${proposedWeek}`;
      const impacts: string[] = [];
      if (totalRelieved > 0) {
        impacts.push(
          `relieves ${totalRelieved} overloaded student-week${totalRelieved === 1 ? '' : 's'}`,
        );
      }
      if (totalPeakCut >= 0.1) impacts.push(`reduces peak by ${totalPeakCut.toFixed(1)}h`);
      if (totalExcessCut >= 0.1) impacts.push(`removes ${totalExcessCut.toFixed(1)}h excess`);
      const targetWeeks = Array.from(new Set(taskSteps.map((s) => `W${s.targetWorstWeek}`))).join(', ');
      reason = `Net ${Math.abs(offsetDays)}d ${dir} (${wkPhrase}, ${taskSteps.length} optimization steps targeting ${targetWeeks})${impacts.length > 0 ? ` — ${impacts.join(' and ')}` : ''}.`;
    } else {
      const dir = offsetDays > 0 ? 'later' : 'earlier';
      reason = `Shifted ${Math.abs(offsetDays)}d ${dir} (W${originalWeek} → W${proposedWeek}) to reduce semester overload.`;
    }

    const constraintsSet = new Set<string>();
    for (const st of taskSteps) {
      for (const c of st.constraintsChecked ?? []) {
        constraintsSet.add(c);
      }
    }
    if (constraintsSet.size === 0) {
      constraintsSet.add(`Within ±${settings.moveWindowDays}d window`);
      constraintsSet.add('Weekday & non-holiday');
      constraintsSet.add('Movable task verified');
    }

    changes.push({
      taskId: afterTask.id,
      taskTitle: afterTask.title,
      courseId: afterTask.courseId,
      courseCode,
      courseName,
      taskType: afterTask.type,
      facultyId: facId,
      facultyName: facName,
      affectedStudentCount: enrolledStudents.length,
      affectedGroups: Array.from(groupsForTask).sort(),
      originalDate: beforeTask.dueDate,
      proposedDate: afterTask.dueDate,
      originalWeek,
      proposedWeek,
      offsetDays,
      reason,
      constraintsChecked: Array.from(constraintsSet),
      stepNumbers: taskSteps.map((s) => s.step),
    });
  }

  // Sort by earliest optimization step, then original date, then taskId
  changes.sort((a, b) => {
    const sa = a.stepNumbers[0] ?? 999;
    const sb = b.stepNumbers[0] ?? 999;
    if (sa !== sb) return sa - sb;
    if (a.originalDate !== b.originalDate) return a.originalDate.localeCompare(b.originalDate);
    return a.taskId.localeCompare(b.taskId);
  });

  const weekDeltas: ProposalWeekDelta[] = [];
  const improvedWeeks: number[] = [];
  const increasedWeeks: number[] = [];

  for (let i = 0; i < result.beforeReport.weeks.length; i++) {
    const bw = result.beforeReport.weeks[i];
    const aw = result.afterReport.weeks[i];
    if (!bw || !aw) continue;
    const beforePeak = round2(bw.peakStudentHours);
    const afterPeak = round2(aw.peakStudentHours);
    const delta = round2(afterPeak - beforePeak);

    let direction: ProposalWeekDelta['direction'] = 'unchanged';
    if (delta < -0.05 || aw.studentsOverCap < bw.studentsOverCap) {
      direction = 'improved';
      improvedWeeks.push(bw.weekIndex);
    } else if (delta > 0.05 || aw.studentsOverCap > bw.studentsOverCap) {
      direction = 'increased';
      increasedWeeks.push(bw.weekIndex);
    }

    weekDeltas.push({
      weekIndex: bw.weekIndex,
      startDate: bw.startDate,
      beforePeakHours: beforePeak,
      afterPeakHours: afterPeak,
      deltaPeakHours: delta,
      beforeStudentsOverCap: bw.studentsOverCap,
      afterStudentsOverCap: aw.studentsOverCap,
      direction,
    });
  }

  return {
    changes,
    affected: {
      subjects: Array.from(subjectMap.values()).sort((a, b) => a.code.localeCompare(b.code)),
      faculty: Array.from(facultyMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
      studentGroups: Array.from(allAffectedGroups).sort(),
      totalAffectedStudents: allAffectedStudentIds.size,
    },
    weekDeltas,
    improvedWeeks,
    increasedWeeks,
  };
}

/**
 * Wraps a FlattenResult into a formal PENDING_APPROVAL proposal record.
 * NEVER mutates the caller's active tasks array.
 */
export function createOptimizationProposal(
  params: CreateProposalParams,
): OptimizationProposalRecord {
  const {
    result,
    mode,
    courses,
    faculty,
    students,
    logs,
    settings,
    createdByUid = mode === 'simulation' ? 'sim-hod' : 'unknown',
    createdByName = mode === 'simulation' ? 'Simulated HOD (Local)' : 'HOD Coordinator',
    now = new Date(),
    proposalId = generateProposalId(now),
  } = params;

  const { changes, affected, weekDeltas, improvedWeeks, increasedWeeks } =
    consolidateProposalChanges(result, courses, faculty, students, settings);

  const beforePeakHours = round2(result.beforeMetrics.peakWeeklyLoad);
  const afterPeakHours = round2(result.afterMetrics.peakWeeklyLoad);
  const peakReductionHours = round2(Math.max(0, beforePeakHours - afterPeakHours));
  const peakReductionPercent = computePeakReductionPercent(beforePeakHours, afterPeakHours);
  const beforeSw = Math.round(result.beforeMetrics.studentWeeksOverCap);
  const afterSw = Math.round(result.afterMetrics.studentWeeksOverCap);

  const movePreview = changes
    .slice(0, 4)
    .map((c) => `${c.courseCode} ${c.taskId} (${c.originalDate}→${c.proposedDate})`)
    .join(', ');

  const summary = (
    changes.length === 0
      ? `No improving shifts available. Peak remains ${beforePeakHours.toFixed(1)}h.`
      : `Proposed ${changes.length} assignment reschedule${changes.length === 1 ? '' : 's'} (${movePreview}${changes.length > 4 ? ', …' : ''}). Peak ${beforePeakHours.toFixed(1)}h → ${afterPeakHours.toFixed(1)}h (−${peakReductionPercent.toFixed(1)}%), overloaded student-weeks ${beforeSw} → ${afterSw}.`
  ).slice(0, 600);

  return {
    id: proposalId,
    mode,
    isSimulated: mode === 'simulation',
    status: 'PENDING_APPROVAL',
    createdAtIso: now.toISOString(),
    createdByUid,
    createdByName,
    scheduleFingerprint: computeScheduleFingerprint(result.beforeTasks, logs, settings),
    moveCount: changes.length,
    stepCount: result.moves.length,
    beforePeakHours,
    afterPeakHours,
    peakReductionHours,
    peakReductionPercent,
    beforeStudentWeeksOver: beforeSw,
    afterStudentWeeksOver: afterSw,
    beforeStudentsOverUnique: result.beforeMetrics.studentsOverCapUnique,
    afterStudentsOverUnique: result.afterMetrics.studentsOverCapUnique,
    beforeTotalExcessHours: round2(result.beforeMetrics.totalExcessHours),
    afterTotalExcessHours: round2(result.afterMetrics.totalExcessHours),
    summary,
    changes,
    affected,
    weekDeltas,
    improvedWeeks,
    increasedWeeks,
    result,
  };
}

/**
 * Computes the user-visible status of a proposal against the current schedule fingerprint.
 * Only PENDING_APPROVAL proposals can become STALE; terminal APPROVED / REJECTED records
 * retain their historical decision forever.
 */
export function getProposalDisplayStatus(
  proposal: Pick<OptimizationProposalRecord, 'status' | 'scheduleFingerprint'>,
  currentFingerprint: string,
): ProposalDisplayStatus {
  if (
    proposal.status === 'PENDING_APPROVAL' &&
    proposal.scheduleFingerprint.length > 0 &&
    proposal.scheduleFingerprint !== currentFingerprint
  ) {
    return 'STALE';
  }
  return proposal.status;
}

/**
 * Pure RBAC guard for proposal creation, approval, and rejection.
 * In Simulation Mode, local sandbox approval is allowed and explicitly labeled simulated.
 * In Live Data Mode, only verified HOD accounts may approve or reject proposals.
 */
export function canUserReviewProposal(
  mode: AppMode,
  userRole: UserRbacRole | null,
  emailVerified: boolean,
): { allowed: boolean; reason?: string } {
  if (mode === 'simulation') {
    return { allowed: true };
  }
  if (!emailVerified || !userRole) {
    return {
      allowed: false,
      reason: 'Sign in with a verified Google account to review Live Data Mode proposals.',
    };
  }
  if (userRole !== 'hod') {
    return {
      allowed: false,
      reason: `Only verified HOD accounts can approve or reject Live proposals (current role: ${userRole}).`,
    };
  }
  return { allowed: true };
}

/**
 * Full pre-approval validator run immediately before committing any proposal.
 * Guarantees authorization, one-time terminal transition, schedule freshness,
 * movability/window/calendar constraints, and non-regression of overload metrics.
 */
export function validateProposalForApproval(
  proposal: OptimizationProposalRecord,
  currentTasks: readonly Task[],
  currentStudents: readonly Student[],
  currentCourses: readonly Course[],
  currentLogs: readonly ActualLog[],
  currentSettings: Settings,
  actor: ProposalActorContext,
): ProposalValidationResult {
  const reasons: string[] = [];
  const warnings: string[] = [];

  const currentFingerprint = computeScheduleFingerprint(
    currentTasks,
    currentLogs,
    currentSettings,
  );
  const displayStatus = getProposalDisplayStatus(proposal, currentFingerprint);
  const isStale = displayStatus === 'STALE';

  // 1. Mode isolation guard
  if (proposal.mode !== actor.mode) {
    reasons.push(
      `Proposal belongs to ${proposal.mode === 'live' ? 'Live Data' : 'Simulation'} Mode and cannot be applied in ${actor.mode === 'live' ? 'Live Data' : 'Simulation'} Mode.`,
    );
  }

  // 2. Authorization check
  const auth = canUserReviewProposal(actor.mode, actor.role, actor.emailVerified);
  if (!auth.allowed && auth.reason) {
    reasons.push(auth.reason);
  }

  // 3. Terminal status guard (prevents duplicate approval or applying rejected proposals)
  if (proposal.status === 'APPROVED') {
    reasons.push(
      `Proposal ${proposal.id} was already approved and cannot be applied again.`,
    );
  } else if (proposal.status === 'REJECTED') {
    reasons.push(
      `Proposal ${proposal.id} was rejected and cannot be approved. Run Flatten Peaks to generate a new proposal.`,
    );
  }

  // 4. Empty change guard
  if (proposal.changes.length === 0) {
    reasons.push('Proposal contains zero assignment date changes to apply.');
  }

  // 5. Stale schedule guard
  if (isStale) {
    reasons.push(
      'Underlying academic schedule, effort logs, or cap settings changed after this proposal was generated. Re-run Flatten Peaks to create a fresh proposal.',
    );
  }

  // 6. Per-assignment integrity & scheduling constraints
  const taskById = new Map(currentTasks.map((t) => [t.id, t]));
  const seenTaskIds = new Set<string>();

  for (const ch of proposal.changes) {
    if (seenTaskIds.has(ch.taskId)) {
      reasons.push(`Duplicate reschedule entry detected for assignment ${ch.taskId}.`);
      continue;
    }
    seenTaskIds.add(ch.taskId);

    const existing = taskById.get(ch.taskId);
    if (!existing) {
      reasons.push(`Assignment ${ch.taskId} (${ch.taskTitle}) no longer exists in the active schedule.`);
      continue;
    }
    if (!existing.movable) {
      reasons.push(
        `Assignment ${ch.taskId} (${existing.title}) is locked and cannot be rescheduled.`,
      );
    }
    if (existing.courseId !== ch.courseId) {
      reasons.push(
        `Assignment ${ch.taskId} course ownership changed (${ch.courseId} → ${existing.courseId}).`,
      );
    }
    if (existing.dueDate !== ch.originalDate) {
      reasons.push(
        `Assignment ${ch.taskId} deadline already changed (${ch.originalDate} → ${existing.dueDate}).`,
      );
    }
    if (!isValidIsoDate(ch.proposedDate)) {
      reasons.push(`Proposed date "${ch.proposedDate}" for ${ch.taskId} is not a valid calendar date.`);
      continue;
    }

    const validDates = getValidCandidateDates(ch.originalDate, currentSettings, true);
    const isAllowedDate = validDates.some((v) => v.date === ch.proposedDate);
    if (!isAllowedDate) {
      reasons.push(
        `Proposed date ${ch.proposedDate} for ${ch.taskId} violates scheduling constraints (±${currentSettings.moveWindowDays}d window, weekday, non-holiday, not past, inside semester).`,
      );
    }
  }

  // 7. Re-evaluate proposed schedule workload & conflict regressions
  if (reasons.length === 0 && proposal.changes.length > 0) {
    const beforeReport = computeSemesterLoad(
      currentStudents,
      currentCourses,
      currentTasks,
      currentLogs,
      currentSettings,
    );
    const proposedTasks = applyApprovedProposalTasks(currentTasks, proposal);
    const afterReport = computeSemesterLoad(
      currentStudents,
      currentCourses,
      proposedTasks,
      currentLogs,
      currentSettings,
    );
    const beforeMetrics = computeHeadlineMetrics(beforeReport, 0);
    const afterMetrics = computeHeadlineMetrics(afterReport, proposal.changes.length);

    if (afterMetrics.studentWeeksOverCap > beforeMetrics.studentWeeksOverCap) {
      reasons.push(
        `Applying this proposal would increase overloaded student-weeks (${beforeMetrics.studentWeeksOverCap} → ${afterMetrics.studentWeeksOverCap}).`,
      );
    }
    if (afterMetrics.peakWeeklyLoad > beforeMetrics.peakWeeklyLoad + EPS) {
      reasons.push(
        `Applying this proposal would increase peak weekly workload (${beforeMetrics.peakWeeklyLoad.toFixed(1)}h → ${afterMetrics.peakWeeklyLoad.toFixed(1)}h).`,
      );
    }

    const newlyOverloadedWeeks: number[] = [];
    for (let i = 0; i < beforeReport.weeks.length; i++) {
      const bw = beforeReport.weeks[i];
      const aw = afterReport.weeks[i];
      if (bw && aw && bw.studentsOverCap === 0 && aw.studentsOverCap > 0) {
        newlyOverloadedWeeks.push(bw.weekIndex);
      }
    }

    if (
      newlyOverloadedWeeks.length > 0 &&
      afterMetrics.crunchWeeksCount > beforeMetrics.crunchWeeksCount
    ) {
      reasons.push(
        `Applying this proposal would introduce new overloaded crunch week(s): ${newlyOverloadedWeeks.map((w) => `W${w}`).join(', ')}.`,
      );
    } else if (newlyOverloadedWeeks.length > 0) {
      warnings.push(
        `Note: Week${newlyOverloadedWeeks.length === 1 ? '' : 's'} ${newlyOverloadedWeeks.map((w) => `W${w}`).join(', ')} cross the weekly cap while total overloaded student-weeks drop (${beforeMetrics.studentWeeksOverCap} → ${afterMetrics.studentWeeksOverCap}).`,
      );
    }
  }

  return {
    valid: reasons.length === 0,
    isStale,
    displayStatus,
    reasons,
    warnings,
  };
}

/**
 * Pure helper that returns a new tasks array with the proposal's net deadline changes applied.
 * Never mutates the input tasks array or individual task objects.
 */
export function applyApprovedProposalTasks(
  currentTasks: readonly Task[],
  proposal: Pick<OptimizationProposalRecord, 'changes'>,
): Task[] {
  const nextDateByTask = new Map(proposal.changes.map((c) => [c.taskId, c.proposedDate]));
  return currentTasks.map((t) => {
    const proposed = nextDateByTask.get(t.id);
    if (!proposed || proposed === t.dueDate) return { ...t };
    return { ...t, dueDate: proposed };
  });
}

/**
 * Returns a copy of a pending proposal marked APPROVED with reviewer metadata.
 */
export function markProposalApproved(
  proposal: OptimizationProposalRecord,
  reviewer: { uid: string; displayName: string },
  approvedAtIso: string = new Date().toISOString(),
  note?: string,
): OptimizationProposalRecord {
  const cleanNote = (note ?? '').trim().slice(0, MAX_DECISION_NOTE_LENGTH);
  return {
    ...proposal,
    status: 'APPROVED',
    reviewedAtIso: approvedAtIso,
    reviewedByUid: reviewer.uid,
    reviewedByName: reviewer.displayName,
    ...(cleanNote.length > 0 ? { decisionNote: cleanNote } : {}),
  };
}

/**
 * Returns a copy of a pending proposal marked REJECTED with optional rejection reason.
 */
export function markProposalRejected(
  proposal: OptimizationProposalRecord,
  reviewer: { uid: string; displayName: string },
  rejectedAtIso: string = new Date().toISOString(),
  reason?: string,
): OptimizationProposalRecord {
  const cleanReason = (reason ?? '').trim().slice(0, MAX_DECISION_NOTE_LENGTH);
  return {
    ...proposal,
    status: 'REJECTED',
    reviewedAtIso: rejectedAtIso,
    reviewedByUid: reviewer.uid,
    reviewedByName: reviewer.displayName,
    ...(cleanReason.length > 0 ? { decisionNote: cleanReason } : {}),
  };
}

// ============================================================================
// Simulation-only localStorage persistence (strictly separate from cwr_state_v1
// and NEVER used for Live Data Mode proposals)
// ============================================================================

const TaskTypeSchema = z.enum(['quiz', 'labRecord', 'assignment', 'project', 'exam']);

const PersistedChangeSchema = z.object({
  taskId: z.string().min(1).max(128),
  taskTitle: z.string().min(1).max(200),
  courseId: z.string().min(1).max(128),
  courseCode: z.string().min(1).max(40),
  courseName: z.string().min(1).max(160),
  taskType: TaskTypeSchema,
  facultyId: z.string().min(1).max(128),
  facultyName: z.string().min(1).max(120),
  affectedStudentCount: z.number().int().min(0),
  affectedGroups: z.array(z.string().max(120)).max(60),
  originalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  proposedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  originalWeek: z.number().int().min(0).max(52),
  proposedWeek: z.number().int().min(0).max(52),
  offsetDays: z.number().int().min(-60).max(60),
  reason: z.string().max(400),
  constraintsChecked: z.array(z.string().max(120)).max(12),
  stepNumbers: z.array(z.number().int().min(1).max(100)).max(20),
});

const PersistedWeekDeltaSchema = z.object({
  weekIndex: z.number().int().min(1).max(52),
  startDate: z.string().max(16),
  beforePeakHours: z.number(),
  afterPeakHours: z.number(),
  deltaPeakHours: z.number(),
  beforeStudentsOverCap: z.number().int().min(0),
  afterStudentsOverCap: z.number().int().min(0),
  direction: z.enum(['improved', 'increased', 'unchanged']),
});

const PersistedProposalSchema = z.object({
  id: z.string().min(1).max(128),
  mode: z.literal('simulation'),
  isSimulated: z.literal(true),
  status: z.enum(['PENDING_APPROVAL', 'APPROVED', 'REJECTED']),
  createdAtIso: z.string().min(1).max(64),
  createdByUid: z.string().min(1).max(128),
  createdByName: z.string().min(1).max(120),
  scheduleFingerprint: z.string().max(64),
  moveCount: z.number().int().min(0).max(50),
  stepCount: z.number().int().min(0).max(100),
  beforePeakHours: z.number(),
  afterPeakHours: z.number(),
  peakReductionHours: z.number(),
  peakReductionPercent: z.number(),
  beforeStudentWeeksOver: z.number().int().min(0),
  afterStudentWeeksOver: z.number().int().min(0),
  beforeStudentsOverUnique: z.number().int().min(0),
  afterStudentsOverUnique: z.number().int().min(0),
  beforeTotalExcessHours: z.number(),
  afterTotalExcessHours: z.number(),
  summary: z.string().max(600),
  changes: z.array(PersistedChangeSchema).max(50),
  affected: z.object({
    subjects: z.array(z.object({ code: z.string().max(40), name: z.string().max(160) })).max(60),
    faculty: z.array(z.object({ id: z.string().max(128), name: z.string().max(120) })).max(60),
    studentGroups: z.array(z.string().max(120)).max(60),
    totalAffectedStudents: z.number().int().min(0),
  }),
  weekDeltas: z.array(PersistedWeekDeltaSchema).max(52),
  improvedWeeks: z.array(z.number().int().min(1).max(52)).max(52),
  increasedWeeks: z.array(z.number().int().min(1).max(52)).max(52),
  reviewedAtIso: z.string().max(64).optional(),
  reviewedByUid: z.string().max(128).optional(),
  reviewedByName: z.string().max(120).optional(),
  decisionNote: z.string().max(MAX_DECISION_NOTE_LENGTH).optional(),
});

const PersistedProposalListSchema = z.array(PersistedProposalSchema).max(MAX_STORED_PROPOSALS);

export function stripResultForStorage(
  proposal: OptimizationProposalRecord,
): Omit<OptimizationProposalRecord, 'result'> {
  const { result: _omit, ...rest } = proposal;
  void _omit;
  return rest;
}

export function loadSimulationProposals(): OptimizationProposalRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(SIM_PROPOSALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    const validated = PersistedProposalListSchema.safeParse(parsed);
    if (!validated.success) return [];
    return validated.data;
  } catch {
    return [];
  }
}

export function saveSimulationProposals(
  proposals: readonly OptimizationProposalRecord[],
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const compact = proposals
      .filter((p) => p.mode === 'simulation')
      .slice(0, MAX_STORED_PROPOSALS)
      .map(stripResultForStorage);
    window.localStorage.setItem(SIM_PROPOSALS_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota / private mode failures cleanly
  }
}

export function clearSimulationProposals(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(SIM_PROPOSALS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
