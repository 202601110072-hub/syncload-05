import { beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  applyApprovedProposalTasks,
  canUserReviewProposal,
  computePeakReductionPercent,
  computeScheduleFingerprint,
  createOptimizationProposal,
  flattenPeaks,
  generateProposalId,
  generateSeedData,
  getProposalDisplayStatus,
  markProposalApproved,
  markProposalRejected,
  validateProposalForApproval,
} from './index';
import { useRadarStore } from '../store/useRadarStore';

const SIM_ACTOR = {
  mode: 'simulation' as const,
  uid: 'sim-hod',
  displayName: 'Simulated HOD (Local)',
  role: 'hod' as const,
  emailVerified: true,
};

describe('Formal HOD Approval Workflow for Flatten Peaks', () => {
  beforeEach(() => {
    useRadarStore.getState().resetDemoData(true);
    useRadarStore.setState({
      liveProposals: [],
      liveAudits: [],
      authUser: null,
      userProfile: null,
    });
  });

  // Scenario 1: Generating a proposal does not change the original schedule
  it('1. generates a PENDING_APPROVAL proposal without modifying the active schedule', () => {
    const beforeTasks = useRadarStore.getState().tasks.map((t) => ({ ...t }));
    const beforeMetrics = { ...useRadarStore.getState().metrics };

    const result = useRadarStore.getState().runFlattenPeaks();
    expect(result.improved).toBe(true);

    const state = useRadarStore.getState();
    expect(state.tasks).toEqual(beforeTasks);
    expect(state.metrics.peakWeeklyLoad).toBe(beforeMetrics.peakWeeklyLoad);
    expect(state.metrics.studentWeeksOverCap).toBe(beforeMetrics.studentWeeksOverCap);
    expect(state.proposalApplied).toBe(false);
    expect(state.simProposals).toHaveLength(1);

    const prop = state.simProposals[0];
    expect(prop.id).toMatch(/^PROP_\d{8}_\d{6}_[A-Z0-9]{5}$/);
    expect(prop.status).toBe('PENDING_APPROVAL');
    expect(prop.isSimulated).toBe(true);
    expect(prop.mode).toBe('simulation');
    expect(Number.isNaN(Date.parse(prop.createdAtIso))).toBe(false);
    expect(prop.moveCount).toBeGreaterThan(0);
    expect(prop.scheduleFingerprint).toMatch(/^FP_[A-F0-9]{16}$/);
  });

  // Scenario 2: The HOD can inspect proposed changes, affected groups, week deltas, & % reduction
  it('2. produces complete inspectable comparison data (changes, affected scope, improved/increased weeks, peak % reduction)', () => {
    const seed = generateSeedData();
    const res = flattenPeaks(seed.tasks, seed.students, seed.courses, seed.logs, seed.settings);
    expect(res.improved).toBe(true);

    const prop = createOptimizationProposal({
      result: res,
      mode: 'simulation',
      courses: seed.courses,
      faculty: seed.faculty,
      students: seed.students,
      logs: seed.logs,
      settings: seed.settings,
      now: new Date('2026-09-01T10:15:30Z'),
    });

    expect(prop.changes.length).toBe(prop.moveCount);
    for (const ch of prop.changes) {
      expect(ch.taskTitle.length).toBeGreaterThan(0);
      expect(ch.courseCode.length).toBeGreaterThan(0);
      expect(ch.originalDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(ch.proposedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(ch.originalDate).not.toBe(ch.proposedDate);
      expect(ch.reason.length).toBeGreaterThan(0);
      expect(ch.facultyName.length).toBeGreaterThan(0);
      expect(ch.affectedStudentCount).toBeGreaterThan(0);
      expect(Math.abs(ch.offsetDays)).toBeLessThanOrEqual(seed.settings.moveWindowDays);
    }

    // Never shifts locked/fixed tasks (university exams)
    const lockedIds = new Set(seed.tasks.filter((t) => !t.movable).map((t) => t.id));
    for (const ch of prop.changes) {
      expect(lockedIds.has(ch.taskId)).toBe(false);
    }

    expect(prop.affected.subjects.length).toBeGreaterThan(0);
    expect(prop.affected.faculty.length).toBeGreaterThan(0);
    expect(prop.affected.studentGroups.length).toBeGreaterThan(0);
    expect(prop.affected.totalAffectedStudents).toBeGreaterThan(0);

    expect(prop.weekDeltas.length).toBe(seed.settings.totalWeeks);
    expect(prop.improvedWeeks.length).toBeGreaterThan(0);

    const expectedPct = computePeakReductionPercent(prop.beforePeakHours, prop.afterPeakHours);
    expect(prop.peakReductionPercent).toBe(expectedPct);
    expect(prop.afterPeakHours).toBeLessThanOrEqual(prop.beforePeakHours);
    expect(computePeakReductionPercent(0, 0)).toBe(0);
  });

  // Scenario 3: Approving a valid proposal updates active schedule, marks APPROVED, records approver & timestamp
  it('3. approves a valid proposal, updates active schedule, refreshes metrics, and records reviewer metadata', async () => {
    const beforeTasks = useRadarStore.getState().tasks.map((t) => ({ ...t }));
    useRadarStore.getState().runFlattenPeaks();

    const pending = useRadarStore.getState().simProposals[0];
    expect(pending.status).toBe('PENDING_APPROVAL');

    const res = await useRadarStore
      .getState()
      .approveProposal(pending.id, 'Coordinated with faculty leads');
    expect(res.ok).toBe(true);

    const afterState = useRadarStore.getState();
    const updatedProp = afterState.simProposals.find((p) => p.id === pending.id)!;
    expect(updatedProp.status).toBe('APPROVED');
    expect(updatedProp.reviewedByUid).toBe('sim-hod');
    expect(updatedProp.reviewedByName).toBe('Simulated HOD (Local)');
    expect(updatedProp.reviewedAtIso).toBeTruthy();
    expect(updatedProp.decisionNote).toBe('Coordinated with faculty leads');

    // Every proposed date change is now present in active tasks
    const taskMap = new Map(afterState.tasks.map((t) => [t.id, t]));
    for (const ch of pending.changes) {
      expect(taskMap.get(ch.taskId)?.dueDate).toBe(ch.proposedDate);
    }
    // Original beforeTasks snapshot remains untouched (immutability)
    expect(beforeTasks.some((t) => t.dueDate !== taskMap.get(t.id)?.dueDate)).toBe(true);
    // Refreshed metrics reflect improved workload
    expect(afterState.metrics.peakWeeklyLoad).toBe(pending.afterPeakHours);
    expect(afterState.metrics.studentWeeksOverCap).toBe(pending.afterStudentWeeksOver);
    expect(afterState.tasksMovedCount).toBe(pending.moveCount);
  });

  // Scenario 4: Rejecting a proposal preserves the original schedule & records optional reason
  it('4. rejects a pending proposal with optional reason while preserving active schedule unchanged', async () => {
    const beforeTasks = useRadarStore.getState().tasks.map((t) => ({ ...t }));
    const beforeMetrics = { ...useRadarStore.getState().metrics };
    useRadarStore.getState().runFlattenPeaks();

    const pending = useRadarStore.getState().simProposals[0];
    const res = await useRadarStore
      .getState()
      .rejectProposal(pending.id, 'Lab hardware reservation locked for Week 11');
    expect(res.ok).toBe(true);

    const state = useRadarStore.getState();
    expect(state.tasks).toEqual(beforeTasks);
    expect(state.metrics.peakWeeklyLoad).toBe(beforeMetrics.peakWeeklyLoad);
    expect(state.metrics.studentWeeksOverCap).toBe(beforeMetrics.studentWeeksOverCap);
    expect(state.tasksMovedCount).toBe(0);

    const rejected = state.simProposals.find((p) => p.id === pending.id)!;
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.reviewedByUid).toBe('sim-hod');
    expect(rejected.reviewedAtIso).toBeTruthy();
    expect(rejected.decisionNote).toBe('Lab hardware reservation locked for Week 11');

    // Rejected proposal can no longer be approved
    const reApprove = await useRadarStore.getState().approveProposal(pending.id);
    expect(reApprove.ok).toBe(false);
    expect(reApprove.error).toMatch(/rejected/i);
  });

  // Scenario 5: Unauthorized users cannot approve or reject live proposals
  it('5. blocks unauthorized roles (unauthenticated, unverified, student, faculty) from approving or rejecting Live proposals', async () => {
    expect(canUserReviewProposal('live', null, false).allowed).toBe(false);
    expect(canUserReviewProposal('live', 'hod', false).allowed).toBe(false);
    expect(canUserReviewProposal('live', 'student', true).allowed).toBe(false);
    expect(canUserReviewProposal('live', 'faculty', true).allowed).toBe(false);
    expect(canUserReviewProposal('live', 'hod', true).allowed).toBe(true);
    expect(canUserReviewProposal('simulation', null, false).allowed).toBe(true);

    const seed = generateSeedData();
    const res = flattenPeaks(seed.tasks, seed.students, seed.courses, seed.logs, seed.settings);
    const liveProp = createOptimizationProposal({
      result: res,
      mode: 'live',
      courses: seed.courses,
      faculty: seed.faculty,
      students: seed.students,
      logs: seed.logs,
      settings: seed.settings,
      createdByUid: 'hod-1',
      createdByName: 'Dr. HOD',
    });

    // Pure validator rejects faculty, student, and unverified HOD
    for (const badActor of [
      { mode: 'live' as const, uid: 'f1', displayName: 'Prof', role: 'faculty' as const, emailVerified: true },
      { mode: 'live' as const, uid: 's1', displayName: 'Stu', role: 'student' as const, emailVerified: true },
      { mode: 'live' as const, uid: 'h1', displayName: 'Unverified HOD', role: 'hod' as const, emailVerified: false },
      { mode: 'live' as const, uid: '', displayName: 'Anon', role: null, emailVerified: false },
    ]) {
      const check = validateProposalForApproval(
        liveProp,
        seed.tasks,
        seed.students,
        seed.courses,
        seed.logs,
        seed.settings,
        badActor,
      );
      expect(check.valid).toBe(false);
    }

    // Store actions reject a verified faculty user in Live Mode without touching tasks
    useRadarStore.setState({
      appMode: 'live',
      tasks: seed.tasks,
      students: seed.students,
      courses: seed.courses,
      faculty: seed.faculty,
      logs: seed.logs,
      settings: seed.settings,
      liveProposals: [liveProp],
      activeProposalId: liveProp.id,
      authUser: { uid: 'fac-uid', email: 'fac@college.edu', displayName: 'Prof X', emailVerified: true },
      userProfile: { uid: 'fac-uid', displayName: 'Prof X', role: 'faculty', linkedCode: 'FAC-1', department: 'CSE' },
    });

    const approveAttempt = await useRadarStore.getState().approveProposal(liveProp.id);
    expect(approveAttempt.ok).toBe(false);
    expect(approveAttempt.error).toMatch(/only verified hod/i);

    const rejectAttempt = await useRadarStore.getState().rejectProposal(liveProp.id, 'Trying to reject');
    expect(rejectAttempt.ok).toBe(false);
    expect(rejectAttempt.error).toMatch(/only verified hod/i);

    expect(useRadarStore.getState().liveProposals[0].status).toBe('PENDING_APPROVAL');
    expect(useRadarStore.getState().tasks).toEqual(seed.tasks);
  });

  // Scenario 6: Duplicate approval is prevented
  it('6. prevents approving the same proposal twice (or rejecting after approval)', async () => {
    useRadarStore.getState().runFlattenPeaks();
    const prop = useRadarStore.getState().simProposals[0];

    const first = await useRadarStore.getState().approveProposal(prop.id);
    expect(first.ok).toBe(true);
    const movedAfterFirst = useRadarStore.getState().tasksMovedCount;

    const second = await useRadarStore.getState().approveProposal(prop.id);
    expect(second.ok).toBe(false);
    expect(second.error).toMatch(/already approved/i);
    expect(useRadarStore.getState().tasksMovedCount).toBe(movedAfterFirst);

    const rejectAfterApprove = await useRadarStore.getState().rejectProposal(prop.id);
    expect(rejectAfterApprove.ok).toBe(false);
    expect(rejectAfterApprove.error).toMatch(/already APPROVED/i);

    // Pure status transitions also fail validation when re-applied
    const seed = generateSeedData();
    const approvedPure = markProposalApproved(prop, { uid: 'hod', displayName: 'HOD' });
    const pureCheck = validateProposalForApproval(
      approvedPure,
      seed.tasks,
      seed.students,
      seed.courses,
      seed.logs,
      seed.settings,
      SIM_ACTOR,
    );
    expect(pureCheck.valid).toBe(false);
    expect(pureCheck.reasons.some((r) => /already approved/i.test(r))).toBe(true);
  });

  // Scenario 7: Stale proposals cannot be applied after schedule, log, or settings changes
  it('7. detects stale proposals on task edit, effort log, or cap change and blocks approval', async () => {
    useRadarStore.getState().runFlattenPeaks();
    const prop = useRadarStore.getState().simProposals[0];

    // 7a. Modifying a task marks pending proposal STALE and blocks approval
    const target = useRadarStore.getState().tasks.find((t) => t.movable)!;
    useRadarStore.getState().publishTask({
      ...target,
      dueDate: addDays(target.dueDate, 1),
    });

    const stateAfterEdit = useRadarStore.getState();
    // Proposal is preserved (not silently dropped) and shown as STALE
    expect(stateAfterEdit.simProposals.some((p) => p.id === prop.id)).toBe(true);
    const fpAfterEdit = computeScheduleFingerprint(
      stateAfterEdit.tasks,
      stateAfterEdit.logs,
      stateAfterEdit.settings,
    );
    expect(getProposalDisplayStatus(prop, fpAfterEdit)).toBe('STALE');

    const staleAttempt = await useRadarStore.getState().approveProposal(prop.id);
    expect(staleAttempt.ok).toBe(false);
    expect(staleAttempt.error).toMatch(/changed|re-run/i);
    expect(useRadarStore.getState().simProposals[0].status).toBe('PENDING_APPROVAL');

    // 7b. Logging actual student effort invalidates a fresh proposal
    useRadarStore.getState().resetDemoData(true);
    useRadarStore.getState().runFlattenPeaks();
    const prop2 = useRadarStore.getState().simProposals[0];
    useRadarStore.getState().logActualHours(prop2.changes[0].taskId, 'STU-01', 12);
    const logAttempt = await useRadarStore.getState().approveProposal(prop2.id);
    expect(logAttempt.ok).toBe(false);

    // 7c. Updating weekly cap invalidates a fresh proposal
    useRadarStore.getState().resetDemoData(true);
    useRadarStore.getState().runFlattenPeaks();
    const prop3 = useRadarStore.getState().simProposals[0];
    useRadarStore.getState().updateSettings({ weeklyCapHours: 22 });
    const capAttempt = await useRadarStore.getState().approveProposal(prop3.id);
    expect(capAttempt.ok).toBe(false);

    // 7d. Terminal APPROVED / REJECTED records do NOT flip to STALE when schedule later changes
    const rejected = markProposalRejected(prop3, { uid: 'sim-hod', displayName: 'HOD' }, undefined, 'No');
    expect(getProposalDisplayStatus(rejected, 'FP_DIFFERENT000000')).toBe('REJECTED');
  });

  // Scenario 8: Simulation Mode and Live Data Mode behave independently
  it('8. isolates Simulation Mode and Live Data Mode proposals, schedules, and validation strictly', async () => {
    // Create a pending proposal in Simulation Mode
    useRadarStore.getState().runFlattenPeaks();
    const simProp = useRadarStore.getState().simProposals[0];
    expect(useRadarStore.getState().liveProposals).toHaveLength(0);

    // Switch to Live Data Mode — Simulation proposal MUST NOT leak into Live queue or be approvable in Live
    useRadarStore.getState().setAppMode('live');
    expect(useRadarStore.getState().appMode).toBe('live');
    expect(useRadarStore.getState().liveProposals).toHaveLength(0);
    expect(useRadarStore.getState().activeProposalId).toBeNull();

    const crossModeAttempt = await useRadarStore.getState().approveProposal(simProp.id);
    expect(crossModeAttempt.ok).toBe(false);

    // Pure validator also blocks cross-mode proposal application
    const seed = generateSeedData();
    const crossCheck = validateProposalForApproval(
      simProp,
      seed.tasks,
      seed.students,
      seed.courses,
      seed.logs,
      seed.settings,
      { mode: 'live', uid: 'hod-1', displayName: 'HOD', role: 'hod', emailVerified: true },
    );
    expect(crossCheck.valid).toBe(false);
    expect(crossCheck.reasons.some((r) => /Simulation Mode/i.test(r))).toBe(true);

    // Signing out clears liveProposals without touching simProposals
    useRadarStore.setState({
      liveProposals: [{ ...simProp, id: generateProposalId(), mode: 'live', isSimulated: false }],
    });
    useRadarStore.getState().setAuthState(null, null, true);
    expect(useRadarStore.getState().liveProposals).toHaveLength(0);
    expect(useRadarStore.getState().simProposals).toHaveLength(1);

    // Returning to Simulation Mode restores the untouched Simulation proposal
    useRadarStore.getState().setAppMode('simulation');
    expect(useRadarStore.getState().simProposals[0].id).toBe(simProp.id);
    expect(useRadarStore.getState().simProposals[0].status).toBe('PENDING_APPROVAL');
    expect(useRadarStore.getState().activeProposalId).toBe(simProp.id);

    // Pure task applicator never mutates input array
    const frozen = seed.tasks.map((t) => ({ ...t }));
    const applied = applyApprovedProposalTasks(frozen, simProp);
    expect(applied).not.toBe(frozen);
    expect(frozen).toEqual(seed.tasks);
  });

  // Bonus integrity guard: locked task tampering & out-of-window date tampering are rejected
  it('blocks tampered proposals targeting locked tasks or dates outside move window', () => {
    const seed = generateSeedData();
    const res = flattenPeaks(seed.tasks, seed.students, seed.courses, seed.logs, seed.settings);
    const prop = createOptimizationProposal({
      result: res,
      mode: 'simulation',
      courses: seed.courses,
      faculty: seed.faculty,
      students: seed.students,
      logs: seed.logs,
      settings: seed.settings,
    });

    const lockedTask = seed.tasks.find((t) => !t.movable)!;
    const tamperedLocked = {
      ...prop,
      changes: [
        {
          ...prop.changes[0],
          taskId: lockedTask.id,
          courseId: lockedTask.courseId,
          originalDate: lockedTask.dueDate,
          proposedDate: addDays(lockedTask.dueDate, 1),
        },
      ],
    };
    const lockedRes = validateProposalForApproval(
      tamperedLocked,
      seed.tasks,
      seed.students,
      seed.courses,
      seed.logs,
      seed.settings,
      SIM_ACTOR,
    );
    expect(lockedRes.valid).toBe(false);
    expect(lockedRes.reasons.some((r) => /locked/i.test(r))).toBe(true);

    const tamperedFar = {
      ...prop,
      changes: [
        {
          ...prop.changes[0],
          proposedDate: addDays(prop.changes[0].originalDate, 30),
        },
      ],
    };
    const farRes = validateProposalForApproval(
      tamperedFar,
      seed.tasks,
      seed.students,
      seed.courses,
      seed.logs,
      seed.settings,
      SIM_ACTOR,
    );
    expect(farRes.valid).toBe(false);
    expect(farRes.reasons.some((r) => /constraints/i.test(r))).toBe(true);
  });
});
