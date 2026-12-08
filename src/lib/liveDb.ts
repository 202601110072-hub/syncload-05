import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  formatFriendlyDbError,
  googleAuthProvider,
  handleFirestoreError,
} from './firebase';
import {
  buildCompactStarterBundle,
  countLiveRecords,
  emptyLiveDataset,
  type CompletionStatus,
  type DbAssignment,
  type DbDeadline,
  type DbEnrollment,
  type DbFaculty,
  type DbStudent,
  type DbSubject,
  type DbWorkloadRecord,
  type LiveDatasetBundle,
  type LiveTableCounts,
  type OptimizationAuditRecord,
  type UserRbacRole,
} from '../engine/liveAdapter';
import type { ImportEntityType } from '../engine/multiCsv';
import {
  MAX_DECISION_NOTE_LENGTH,
  computePeakReductionPercent,
  type OptimizationProposalRecord,
  type ProposalAssignmentChange,
  type ProposalStoredStatus,
} from '../engine/proposals';
import type { TaskType } from '../engine/types';

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  role: UserRbacRole;
  linkedCode: string;
  department: string;
  email?: string;
}

export interface LiveLoadResponse {
  bundle: LiveDatasetBundle;
  counts: LiveTableCounts;
  audits: OptimizationAuditRecord[];
  proposals: OptimizationProposalRecord[];
  syncedAtIso: string;
}

export interface BatchImportSummary {
  entity: ImportEntityType;
  inserted: number;
  updated: number;
  skipped: number;
  failed: { id: string; error: string }[];
}

export type AnyEntityRecord =
  | DbStudent
  | DbFaculty
  | DbSubject
  | DbEnrollment
  | DbAssignment
  | DbDeadline
  | DbWorkloadRecord;

// Firestore caps total security-rule get/exists/existsAfter/getAfter lookups at 20 per writeBatch.
// Keeping FK-checked collections to <= 6 writes per batch prevents batch-lookup rejections.
const FK_BATCH_SIZE = 6;
const PLAIN_BATCH_SIZE = 40;

function sanitizeDisplayName(name: string | null | undefined, email: string | null | undefined): string {
  const candidate = (name ?? '').trim() || (email ? email.split('@')[0] : '') || 'Academic User';
  return candidate.slice(0, 120);
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleAuthProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Fetches users/{uid}; on first verified sign-in creates both users/{uid}
 * (bootstrapped HOD only for verified admin email, otherwise student with empty linkedCode)
 * and PII-isolated users/{uid}/private/info.
 */
export async function ensureUserProfile(user: User): Promise<UserProfileDoc> {
  const profilePath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const profileRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  try {
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      const data = snap.data();
      const email = user.email ?? undefined;
      return {
        uid: user.uid,
        displayName: String(data.displayName ?? sanitizeDisplayName(user.displayName, user.email)),
        role:
          data.role === 'hod' || data.role === 'faculty' || data.role === 'student'
            ? data.role
            : 'student',
        linkedCode: typeof data.linkedCode === 'string' ? data.linkedCode : '',
        department: typeof data.department === 'string' ? data.department : '',
        email,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  const isBootstrapAdmin =
    Boolean(user.emailVerified) &&
    (user.email ?? '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const initialRole: UserRbacRole = isBootstrapAdmin ? 'hod' : 'student';
  const displayName = sanitizeDisplayName(user.displayName, user.email);

  try {
    await setDoc(profileRef, {
      uid: user.uid,
      displayName,
      role: initialRole,
      linkedCode: '',
      department: isBootstrapAdmin ? 'CSE' : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, profilePath);
  }

  if (user.email) {
    try {
      await setDoc(privateRef, {
        uid: user.uid,
        email: user.email,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      // Log via helper without losing newly created profile access if private doc already existed
      console.error('Private user info sync failed:', formatFriendlyDbError(error), privatePath);
    }
  }

  return {
    uid: user.uid,
    displayName,
    role: initialRole,
    linkedCode: '',
    department: isBootstrapAdmin ? 'CSE' : '',
    email: user.email ?? undefined,
  };
}

/**
 * Explicit one-time bounded read of all 7 academic collections + optimization audit log.
 * Automatically scopes student queries to their linked studentCode per firestore.rules.
 */
export async function loadAllLiveData(profile: UserProfileDoc): Promise<LiveLoadResponse> {
  const isStudent = profile.role === 'student';
  const hasLinkedStudent = isStudent && profile.linkedCode.trim().length > 0;
  const bundle: LiveDatasetBundle = emptyLiveDataset();

  const readCollection = async <T>(
    colName: string,
    q: ReturnType<typeof query>,
    mapDoc: (data: Record<string, unknown>) => T,
  ): Promise<T[]> => {
    try {
      const snap = await getDocs(q);
      return snap.docs.map((d) => mapDoc(d.data() as Record<string, unknown>));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const studentsPromise = isStudent
    ? hasLinkedStudent
      ? readCollection<DbStudent>(
          'students',
          query(
            collection(db, 'students'),
            where('studentCode', '==', profile.linkedCode.trim()),
            limit(5),
          ),
          (d) => ({
            studentCode: String(d.studentCode ?? ''),
            name: String(d.name ?? ''),
            department: String(d.department ?? ''),
            semester: Number(d.semester ?? 1),
            section: String(d.section ?? 'A'),
          }),
        )
      : Promise.resolve<DbStudent[]>([])
    : readCollection<DbStudent>(
        'students',
        query(collection(db, 'students'), limit(500)),
        (d) => ({
          studentCode: String(d.studentCode ?? ''),
          name: String(d.name ?? ''),
          department: String(d.department ?? ''),
          semester: Number(d.semester ?? 1),
          section: String(d.section ?? 'A'),
        }),
      );

  const facultyPromise = readCollection<DbFaculty>(
    'faculty',
    query(collection(db, 'faculty'), limit(500)),
    (d) => ({
      facultyCode: String(d.facultyCode ?? ''),
      name: String(d.name ?? ''),
      title: String(d.title ?? ''),
      department: String(d.department ?? ''),
    }),
  );

  const subjectsPromise = readCollection<DbSubject>(
    'subjects',
    query(collection(db, 'subjects'), limit(500)),
    (d) => ({
      subjectCode: String(d.subjectCode ?? ''),
      subjectName: String(d.subjectName ?? ''),
      credits: Number(d.credits ?? 3),
      semester: Number(d.semester ?? 1),
      department: String(d.department ?? ''),
      isElective: Boolean(d.isElective),
      electiveGroup:
        d.electiveGroup === 'dept' || d.electiveGroup === 'open' ? d.electiveGroup : 'core',
      facultyCode: String(d.facultyCode ?? ''),
    }),
  );

  const enrollmentsPromise = isStudent
    ? hasLinkedStudent
      ? readCollection<DbEnrollment>(
          'enrollments',
          query(
            collection(db, 'enrollments'),
            where('studentCode', '==', profile.linkedCode.trim()),
            limit(100),
          ),
          (d) => ({
            studentCode: String(d.studentCode ?? ''),
            subjectCode: String(d.subjectCode ?? ''),
          }),
        )
      : Promise.resolve<DbEnrollment[]>([])
    : readCollection<DbEnrollment>(
        'enrollments',
        query(collection(db, 'enrollments'), limit(1000)),
        (d) => ({
          studentCode: String(d.studentCode ?? ''),
          subjectCode: String(d.subjectCode ?? ''),
        }),
      );

  const assignmentsPromise = readCollection<DbAssignment>(
    'assignments',
    query(collection(db, 'assignments'), limit(500)),
    (d) => ({
      assignmentCode: String(d.assignmentCode ?? ''),
      subjectCode: String(d.subjectCode ?? ''),
      facultyCode: String(d.facultyCode ?? ''),
      title: String(d.title ?? ''),
      assessmentType:
        d.assessmentType === 'labRecord' ||
        d.assessmentType === 'project' ||
        d.assessmentType === 'quiz' ||
        d.assessmentType === 'exam'
          ? d.assessmentType
          : 'assignment',
      estimatedHours: Number(d.estimatedHours ?? 1),
      difficulty: Number(d.difficulty ?? 3),
      movable: Boolean(d.movable),
      lockedReason: typeof d.lockedReason === 'string' ? d.lockedReason : '',
    }),
  );

  const deadlinesPromise = readCollection<DbDeadline>(
    'deadlines',
    query(collection(db, 'deadlines'), limit(500)),
    (d) => ({
      assignmentId: String(d.assignmentId ?? ''),
      facultyCode: String(d.facultyCode ?? ''),
      deadlineDate: String(d.deadlineDate ?? ''),
      deadlineType:
        d.deadlineType === 'soft' ||
        d.deadlineType === 'milestone' ||
        d.deadlineType === 'exam'
          ? d.deadlineType
          : 'hard',
      priority:
        d.priority === 'low' || d.priority === 'high' || d.priority === 'critical'
          ? d.priority
          : 'medium',
    }),
  );

  const workloadPromise = isStudent
    ? hasLinkedStudent
      ? readCollection<DbWorkloadRecord>(
          'workload_records',
          query(
            collection(db, 'workload_records'),
            where('studentCode', '==', profile.linkedCode.trim()),
            limit(200),
          ),
          (d) => ({
            studentCode: String(d.studentCode ?? ''),
            assignmentId: String(d.assignmentId ?? ''),
            estimatedHours: Number(d.estimatedHours ?? 0),
            actualHours: Number(d.actualHours ?? 0),
            completionStatus:
              d.completionStatus === 'in_progress' || d.completionStatus === 'completed'
                ? d.completionStatus
                : 'not_started',
            weekNumber: Number(d.weekNumber ?? 1),
          }),
        )
      : Promise.resolve<DbWorkloadRecord[]>([])
    : readCollection<DbWorkloadRecord>(
        'workload_records',
        query(collection(db, 'workload_records'), limit(1000)),
        (d) => ({
          studentCode: String(d.studentCode ?? ''),
          assignmentId: String(d.assignmentId ?? ''),
          estimatedHours: Number(d.estimatedHours ?? 0),
          actualHours: Number(d.actualHours ?? 0),
          completionStatus:
            d.completionStatus === 'in_progress' || d.completionStatus === 'completed'
              ? d.completionStatus
              : 'not_started',
          weekNumber: Number(d.weekNumber ?? 1),
        }),
      );

  const proposalsPromise: Promise<{
    audits: OptimizationAuditRecord[];
    proposals: OptimizationProposalRecord[];
  }> =
    profile.role === 'hod' || profile.role === 'faculty'
      ? (async () => {
          try {
            const snap = await getDocs(
              query(
                collection(db, 'optimization_proposals'),
                orderBy('createdAt', 'desc'),
                limit(25),
              ),
            );
            const audits: OptimizationAuditRecord[] = [];
            const proposals: OptimizationProposalRecord[] = [];
            for (const docSnap of snap.docs) {
              const d = docSnap.data();
              const mapped = mapFirestoreProposalDoc(docSnap.id, d);
              proposals.push(mapped);
              audits.push({
                id: mapped.id,
                approvedByUid: mapped.reviewedByUid || mapped.createdByUid,
                moveCount: mapped.moveCount,
                beforePeakHours: mapped.beforePeakHours,
                afterPeakHours: mapped.afterPeakHours,
                peakReductionPercent: mapped.peakReductionPercent,
                beforeStudentWeeksOver: mapped.beforeStudentWeeksOver,
                afterStudentWeeksOver: mapped.afterStudentWeeksOver,
                summary: mapped.summary,
                status: mapped.status,
                createdAtIso: mapped.createdAtIso,
                createdByName: mapped.createdByName,
                reviewedByName: mapped.reviewedByName,
                reviewedAtIso: mapped.reviewedAtIso,
                decisionNote: mapped.decisionNote,
              });
            }
            return { audits, proposals };
          } catch (error) {
            handleFirestoreError(error, OperationType.LIST, 'optimization_proposals');
          }
        })()
      : Promise.resolve({ audits: [], proposals: [] });

  const [
    students,
    faculty,
    subjects,
    enrollments,
    assignments,
    deadlines,
    workloadRecords,
    proposalBundle,
  ] = await Promise.all([
    studentsPromise,
    facultyPromise,
    subjectsPromise,
    enrollmentsPromise,
    assignmentsPromise,
    deadlinesPromise,
    workloadPromise,
    proposalsPromise,
  ]);

  bundle.students = students.sort((a, b) => a.studentCode.localeCompare(b.studentCode));
  bundle.faculty = faculty.sort((a, b) => a.facultyCode.localeCompare(b.facultyCode));
  bundle.subjects = subjects.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
  bundle.enrollments = enrollments;
  bundle.assignments = assignments.sort((a, b) => a.assignmentCode.localeCompare(b.assignmentCode));
  bundle.deadlines = deadlines.sort((a, b) => a.deadlineDate.localeCompare(b.deadlineDate));
  bundle.workloadRecords = workloadRecords;

  return {
    bundle,
    counts: countLiveRecords(bundle),
    audits: proposalBundle.audits,
    proposals: proposalBundle.proposals,
    syncedAtIso: new Date().toISOString(),
  };
}

export async function listUserProfilesForHod(): Promise<UserProfileDoc[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: docSnap.id,
          displayName: String(d.displayName ?? docSnap.id),
          role:
            d.role === 'hod' || d.role === 'faculty' || d.role === 'student'
              ? (d.role as UserRbacRole)
              : 'student',
          linkedCode: typeof d.linkedCode === 'string' ? d.linkedCode : '',
          department: typeof d.department === 'string' ? d.department : '',
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function updateUserRoleForHod(
  targetUid: string,
  role: UserRbacRole,
  linkedCode: string,
  department: string,
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      linkedCode: linkedCode.trim(),
      department: department.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function getRecordDocId(entity: ImportEntityType, rec: AnyEntityRecord): string {
  switch (entity) {
    case 'students':
      return (rec as DbStudent).studentCode;
    case 'faculty':
      return (rec as DbFaculty).facultyCode;
    case 'subjects':
      return (rec as DbSubject).subjectCode;
    case 'enrollments': {
      const e = rec as DbEnrollment;
      return `${e.studentCode}__${e.subjectCode}`;
    }
    case 'assignments':
      return (rec as DbAssignment).assignmentCode;
    case 'deadlines':
      return `DL_${(rec as DbDeadline).assignmentId}`;
    case 'workload_records': {
      const w = rec as DbWorkloadRecord;
      return `${w.studentCode}__${w.assignmentId}`;
    }
  }
}

function getExistingIdSet(entity: ImportEntityType, bundle: LiveDatasetBundle): Set<string> {
  switch (entity) {
    case 'students':
      return new Set(bundle.students.map((s) => s.studentCode));
    case 'faculty':
      return new Set(bundle.faculty.map((f) => f.facultyCode));
    case 'subjects':
      return new Set(bundle.subjects.map((s) => s.subjectCode));
    case 'enrollments':
      return new Set(bundle.enrollments.map((e) => `${e.studentCode}__${e.subjectCode}`));
    case 'assignments':
      return new Set(bundle.assignments.map((a) => a.assignmentCode));
    case 'deadlines':
      return new Set(bundle.deadlines.map((d) => `DL_${d.assignmentId}`));
    case 'workload_records':
      return new Set(bundle.workloadRecords.map((w) => `${w.studentCode}__${w.assignmentId}`));
  }
}

/**
 * Safely writes validated CSV entity records using chunked Firestore writeBatches
 * respecting the 20 rule-lookup cap per batch and exact firestore.rules field sets.
 */
export async function batchImportEntityRecords(
  entity: ImportEntityType,
  records: readonly AnyEntityRecord[],
  uid: string,
  existingBundle: LiveDatasetBundle,
  allowUpdateExisting: boolean,
  onProgress?: (processed: number, total: number) => void,
): Promise<BatchImportSummary> {
  const existingIds = getExistingIdSet(entity, existingBundle);
  const chunkSize =
    entity === 'students' || entity === 'faculty' ? PLAIN_BATCH_SIZE : FK_BATCH_SIZE;

  const summary: BatchImportSummary = {
    entity,
    inserted: 0,
    updated: 0,
    skipped: 0,
    failed: [],
  };

  interface PendingWrite {
    id: string;
    mode: 'create' | 'update';
    record: AnyEntityRecord;
  }

  const queue: PendingWrite[] = [];
  for (const record of records) {
    const id = getRecordDocId(entity, record);
    const exists = existingIds.has(id);
    if (exists) {
      if (!allowUpdateExisting || entity === 'enrollments') {
        summary.skipped += 1;
        continue;
      }
      queue.push({ id, mode: 'update', record });
    } else {
      queue.push({ id, mode: 'create', record });
    }
  }

  const total = queue.length;
  let processed = 0;
  onProgress?.(0, total);

  const stageOperation = (batch: ReturnType<typeof writeBatch>, item: PendingWrite) => {
    const ref = doc(db, entity, item.id);
    if (item.mode === 'create') {
      switch (entity) {
        case 'students': {
          const r = item.record as DbStudent;
          batch.set(ref, {
            studentCode: r.studentCode,
            name: r.name,
            department: r.department,
            semester: Math.round(r.semester),
            section: r.section,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'faculty': {
          const r = item.record as DbFaculty;
          batch.set(ref, {
            facultyCode: r.facultyCode,
            name: r.name,
            title: r.title,
            department: r.department,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'subjects': {
          const r = item.record as DbSubject;
          batch.set(ref, {
            subjectCode: r.subjectCode,
            subjectName: r.subjectName,
            credits: r.credits,
            semester: Math.round(r.semester),
            department: r.department,
            isElective: r.isElective,
            electiveGroup: r.electiveGroup,
            facultyCode: r.facultyCode,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'enrollments': {
          const r = item.record as DbEnrollment;
          batch.set(ref, {
            studentCode: r.studentCode,
            subjectCode: r.subjectCode,
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
          break;
        }
        case 'assignments': {
          const r = item.record as DbAssignment;
          batch.set(ref, {
            assignmentCode: r.assignmentCode,
            subjectCode: r.subjectCode,
            facultyCode: r.facultyCode,
            title: r.title,
            assessmentType: r.assessmentType,
            estimatedHours: r.estimatedHours,
            difficulty: Math.round(r.difficulty),
            movable: r.movable,
            lockedReason: r.lockedReason,
            createdBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'deadlines': {
          const r = item.record as DbDeadline;
          batch.set(ref, {
            assignmentId: r.assignmentId,
            facultyCode: r.facultyCode,
            deadlineDate: r.deadlineDate,
            deadlineType: r.deadlineType,
            priority: r.priority,
            updatedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'workload_records': {
          const r = item.record as DbWorkloadRecord;
          batch.set(ref, {
            studentCode: r.studentCode,
            assignmentId: r.assignmentId,
            estimatedHours: r.estimatedHours,
            actualHours: r.actualHours,
            completionStatus: r.completionStatus,
            weekNumber: Math.round(r.weekNumber),
            loggedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          break;
        }
      }
    } else {
      switch (entity) {
        case 'students': {
          const r = item.record as DbStudent;
          batch.update(ref, {
            name: r.name,
            department: r.department,
            semester: Math.round(r.semester),
            section: r.section,
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'faculty': {
          const r = item.record as DbFaculty;
          batch.update(ref, {
            name: r.name,
            title: r.title,
            department: r.department,
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'subjects': {
          const r = item.record as DbSubject;
          batch.update(ref, {
            subjectName: r.subjectName,
            credits: r.credits,
            semester: Math.round(r.semester),
            department: r.department,
            isElective: r.isElective,
            electiveGroup: r.electiveGroup,
            facultyCode: r.facultyCode,
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'assignments': {
          const r = item.record as DbAssignment;
          batch.update(ref, {
            subjectCode: r.subjectCode,
            facultyCode: r.facultyCode,
            title: r.title,
            assessmentType: r.assessmentType,
            estimatedHours: r.estimatedHours,
            difficulty: Math.round(r.difficulty),
            movable: r.movable,
            lockedReason: r.lockedReason,
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'deadlines': {
          const r = item.record as DbDeadline;
          batch.update(ref, {
            facultyCode: r.facultyCode,
            deadlineDate: r.deadlineDate,
            deadlineType: r.deadlineType,
            priority: r.priority,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'workload_records': {
          const r = item.record as DbWorkloadRecord;
          batch.update(ref, {
            estimatedHours: r.estimatedHours,
            actualHours: r.actualHours,
            completionStatus: r.completionStatus,
            weekNumber: Math.round(r.weekNumber),
            loggedBy: uid,
            updatedAt: serverTimestamp(),
          });
          break;
        }
        case 'enrollments':
          break;
      }
    }
  };

  for (let i = 0; i < queue.length; i += chunkSize) {
    const chunk = queue.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of chunk) {
      stageOperation(batch, item);
    }
    try {
      await batch.commit();
      for (const item of chunk) {
        if (item.mode === 'create') summary.inserted += 1;
        else summary.updated += 1;
      }
    } catch {
      // Fallback to single-doc commits so one bad record doesn't discard valid siblings in the chunk
      for (const item of chunk) {
        const single = writeBatch(db);
        stageOperation(single, item);
        try {
          await single.commit();
          if (item.mode === 'create') summary.inserted += 1;
          else summary.updated += 1;
        } catch (singleErr) {
          summary.failed.push({
            id: item.id,
            error: formatFriendlyDbError(singleErr),
          });
        }
      }
    }
    processed += chunk.length;
    onProgress?.(processed, total);
  }

  return summary;
}

/**
 * Explicit one-click starter seed writing strictly 10 synthetic documents
 * in strict FK dependency order (faculty -> subjects -> students -> enrollments -> assignments -> deadlines).
 */
export async function seedCompactStarterSample(
  uid: string,
  existingBundle: LiveDatasetBundle,
): Promise<{ totalInserted: number; totalSkipped: number; failed: number }> {
  const starter = buildCompactStarterBundle();
  const order: { entity: ImportEntityType; rows: AnyEntityRecord[] }[] = [
    { entity: 'faculty', rows: starter.faculty },
    { entity: 'subjects', rows: starter.subjects },
    { entity: 'students', rows: starter.students },
    { entity: 'enrollments', rows: starter.enrollments },
    { entity: 'assignments', rows: starter.assignments },
    { entity: 'deadlines', rows: starter.deadlines },
  ];

  let totalInserted = 0;
  let totalSkipped = 0;
  let failed = 0;

  for (const step of order) {
    const res = await batchImportEntityRecords(
      step.entity,
      step.rows,
      uid,
      existingBundle,
      false,
    );
    totalInserted += res.inserted;
    totalSkipped += res.skipped;
    failed += res.failed.length;
  }

  return { totalInserted, totalSkipped, failed };
}

export async function upsertAssignmentAndDeadline(
  uid: string,
  assignment: DbAssignment,
  deadline: DbDeadline,
  isUpdate: boolean,
  userRole: UserRbacRole,
): Promise<void> {
  const asgRef = doc(db, 'assignments', assignment.assignmentCode);
  const dlRef = doc(db, 'deadlines', `DL_${deadline.assignmentId}`);
  const batch = writeBatch(db);

  if (isUpdate) {
    if (userRole === 'hod') {
      batch.update(asgRef, {
        subjectCode: assignment.subjectCode,
        facultyCode: assignment.facultyCode,
        title: assignment.title,
        assessmentType: assignment.assessmentType,
        estimatedHours: assignment.estimatedHours,
        difficulty: Math.round(assignment.difficulty),
        movable: assignment.movable,
        lockedReason: assignment.lockedReason,
        updatedAt: serverTimestamp(),
      });
      batch.update(dlRef, {
        facultyCode: deadline.facultyCode,
        deadlineDate: deadline.deadlineDate,
        deadlineType: deadline.deadlineType,
        priority: deadline.priority,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      // Faculty update must not change subjectCode or facultyCode keys per firestore.rules Action 2
      batch.update(asgRef, {
        title: assignment.title,
        assessmentType: assignment.assessmentType,
        estimatedHours: assignment.estimatedHours,
        difficulty: Math.round(assignment.difficulty),
        movable: assignment.movable,
        lockedReason: assignment.lockedReason,
        updatedAt: serverTimestamp(),
      });
      batch.update(dlRef, {
        deadlineDate: deadline.deadlineDate,
        deadlineType: deadline.deadlineType,
        priority: deadline.priority,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    batch.set(asgRef, {
      assignmentCode: assignment.assignmentCode,
      subjectCode: assignment.subjectCode,
      facultyCode: assignment.facultyCode,
      title: assignment.title,
      assessmentType: assignment.assessmentType,
      estimatedHours: assignment.estimatedHours,
      difficulty: Math.round(assignment.difficulty),
      movable: assignment.movable,
      lockedReason: assignment.lockedReason,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(dlRef, {
      assignmentId: deadline.assignmentId,
      facultyCode: deadline.facultyCode,
      deadlineDate: deadline.deadlineDate,
      deadlineType: deadline.deadlineType,
      priority: deadline.priority,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      `assignments/${assignment.assignmentCode}`,
    );
  }
}

export async function deleteAssignmentAndDeadline(assignmentCode: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'deadlines', `DL_${assignmentCode}`));
  batch.delete(doc(db, 'assignments', assignmentCode));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `assignments/${assignmentCode}`);
  }
}

export async function upsertStudentWorkloadLog(
  uid: string,
  studentCode: string,
  assignmentId: string,
  estimatedHours: number,
  actualHours: number,
  weekNumber: number,
  completionStatus: CompletionStatus,
  existsInDb: boolean,
  userRole: UserRbacRole,
): Promise<void> {
  const docId = `${studentCode}__${assignmentId}`;
  const ref = doc(db, 'workload_records', docId);
  const clampedWeek = Math.max(1, Math.min(26, Math.round(weekNumber)));

  try {
    if (existsInDb) {
      if (userRole === 'hod') {
        await updateDoc(ref, {
          estimatedHours,
          actualHours,
          completionStatus,
          weekNumber: clampedWeek,
          loggedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          actualHours,
          completionStatus,
          loggedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(ref, {
        studentCode,
        assignmentId,
        estimatedHours,
        actualHours,
        completionStatus,
        weekNumber: clampedWeek,
        loggedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsInDb ? OperationType.UPDATE : OperationType.CREATE,
      `workload_records/${docId}`,
    );
  }
}

function parseWeekListSummary(summary: unknown): number[] {
  if (typeof summary !== 'string' || summary.trim().length === 0) return [];
  const matches = summary.match(/\d+/g) ?? [];
  return Array.from(
    new Set(matches.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 52)),
  ).sort((a, b) => a - b);
}

function normalizeTaskType(raw: unknown): TaskType {
  if (
    raw === 'quiz' ||
    raw === 'labRecord' ||
    raw === 'assignment' ||
    raw === 'project' ||
    raw === 'exam'
  ) {
    return raw;
  }
  return 'assignment';
}

function mapFirestoreProposalDoc(
  id: string,
  d: Record<string, unknown>,
): OptimizationProposalRecord {
  const rawStatus = String(d.status ?? '');
  const status: ProposalStoredStatus =
    rawStatus === 'PENDING_APPROVAL'
      ? 'PENDING_APPROVAL'
      : rawStatus === 'REJECTED'
        ? 'REJECTED'
        : 'APPROVED'; // supports both 'APPROVED' and legacy lowercase 'approved'

  const beforePeakHours = Number(d.beforePeakHours ?? 0);
  const afterPeakHours = Number(d.afterPeakHours ?? 0);
  const peakReductionPercent =
    typeof d.peakReductionPercent === 'number'
      ? d.peakReductionPercent
      : computePeakReductionPercent(beforePeakHours, afterPeakHours);

  const rawChanges = Array.isArray(d.changes) ? d.changes : [];
  const changes: ProposalAssignmentChange[] = rawChanges
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((ch) => ({
      taskId: String(ch.taskId ?? ''),
      taskTitle: String(ch.taskTitle ?? ch.taskId ?? 'Assignment'),
      courseId: String(ch.courseId ?? ''),
      courseCode: String(ch.courseCode ?? ch.courseId ?? ''),
      courseName: String(ch.courseName ?? ch.courseCode ?? ''),
      taskType: normalizeTaskType(ch.taskType),
      facultyId: String(ch.facultyId ?? 'UNASSIGNED'),
      facultyName: String(ch.facultyName ?? ch.facultyId ?? 'Faculty'),
      affectedStudentCount: Math.max(0, Math.round(Number(ch.affectedStudentCount ?? 0))),
      affectedGroups: [],
      originalDate: String(ch.originalDate ?? ''),
      proposedDate: String(ch.proposedDate ?? ''),
      originalWeek: Math.max(0, Math.round(Number(ch.originalWeek ?? 0))),
      proposedWeek: Math.max(0, Math.round(Number(ch.proposedWeek ?? 0))),
      offsetDays: Math.round(Number(ch.offsetDays ?? 0)),
      reason: String(ch.reason ?? ''),
      constraintsChecked: [],
      stepNumbers: [],
    }));

  const rawAffected =
    d.affected && typeof d.affected === 'object' ? (d.affected as Record<string, unknown>) : {};
  const subjectsSummary = String(rawAffected.subjectsSummary ?? '');
  const facultySummary = String(rawAffected.facultySummary ?? '');
  const studentGroupsSummary = String(rawAffected.studentGroupsSummary ?? '');

  const subjects =
    subjectsSummary.trim().length > 0
      ? subjectsSummary
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((item) => {
            const [code, ...rest] = item.split(' — ');
            return { code: code.trim(), name: rest.join(' — ').trim() || code.trim() };
          })
      : Array.from(new Map(changes.map((c) => [c.courseCode, { code: c.courseCode, name: c.courseName }])).values());

  const faculty =
    facultySummary.trim().length > 0
      ? facultySummary
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((name, idx) => ({ id: `FAC_${idx}`, name }))
      : Array.from(new Map(changes.map((c) => [c.facultyId, { id: c.facultyId, name: c.facultyName }])).values());

  const studentGroups =
    studentGroupsSummary.trim().length > 0
      ? studentGroupsSummary
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const createdByUid = String(d.createdByUid ?? d.approvedByUid ?? '');
  const createdByName = String(d.createdByName ?? (d.approvedByUid ? 'HOD Coordinator (Legacy)' : 'HOD Coordinator'));
  const reviewedByUid = String(d.reviewedByUid ?? (rawStatus === 'approved' ? d.approvedByUid ?? '' : ''));
  const reviewedByName = String(d.reviewedByName ?? (rawStatus === 'approved' ? 'HOD Coordinator (Legacy)' : ''));
  const decisionNote = typeof d.decisionNote === 'string' && d.decisionNote.trim().length > 0
    ? d.decisionNote.trim()
    : undefined;

  return {
    id,
    mode: 'live',
    isSimulated: false,
    status,
    createdAtIso: timestampToIso(d.createdAt),
    createdByUid,
    createdByName,
    scheduleFingerprint: String(d.scheduleFingerprint ?? ''),
    moveCount: Math.max(0, Math.round(Number(d.moveCount ?? changes.length))),
    stepCount: Math.max(0, Math.round(Number(d.stepCount ?? changes.length))),
    beforePeakHours,
    afterPeakHours,
    peakReductionHours: Math.max(0, Math.round((beforePeakHours - afterPeakHours) * 100) / 100),
    peakReductionPercent,
    beforeStudentWeeksOver: Math.max(0, Math.round(Number(d.beforeStudentWeeksOver ?? 0))),
    afterStudentWeeksOver: Math.max(0, Math.round(Number(d.afterStudentWeeksOver ?? 0))),
    beforeStudentsOverUnique: 0,
    afterStudentsOverUnique: 0,
    beforeTotalExcessHours: Math.max(0, Number(d.beforeTotalExcessHours ?? 0)),
    afterTotalExcessHours: Math.max(0, Number(d.afterTotalExcessHours ?? 0)),
    summary: String(d.summary ?? ''),
    changes,
    affected: {
      subjects,
      faculty,
      studentGroups,
      totalAffectedStudents: Math.max(0, Math.round(Number(rawAffected.totalAffectedStudents ?? 0))),
    },
    weekDeltas: [],
    improvedWeeks: parseWeekListSummary(d.improvedWeeksSummary),
    increasedWeeks: parseWeekListSummary(d.increasedWeeksSummary),
    ...(reviewedByUid ? { reviewedByUid } : {}),
    ...(reviewedByName ? { reviewedByName } : {}),
    ...(d.reviewedAt ? { reviewedAtIso: timestampToIso(d.reviewedAt) } : rawStatus === 'approved' ? { reviewedAtIso: timestampToIso(d.createdAt) } : {}),
    ...(decisionNote ? { decisionNote } : {}),
  };
}

/**
 * Persists a newly generated Flatten Peaks proposal in Firestore with status PENDING_APPROVAL.
 * Never modifies any document in `deadlines` or `assignments`.
 */
export async function createLiveOptimizationProposal(
  uid: string,
  displayName: string,
  proposal: OptimizationProposalRecord,
): Promise<void> {
  const safeChanges = proposal.changes.slice(0, 12).map((ch) => ({
    taskId: ch.taskId.slice(0, 40),
    taskTitle: (ch.taskTitle || ch.taskId).slice(0, 160),
    courseId: ch.courseId.slice(0, 40),
    courseCode: (ch.courseCode || ch.courseId).slice(0, 40),
    courseName: (ch.courseName || ch.courseCode || ch.courseId).slice(0, 160),
    taskType: ch.taskType,
    facultyId: (ch.facultyId || 'UNASSIGNED').slice(0, 64),
    facultyName: (ch.facultyName || 'Faculty').slice(0, 120),
    affectedStudentCount: Math.max(0, Math.min(50000, Math.round(ch.affectedStudentCount))),
    originalDate: ch.originalDate,
    proposedDate: ch.proposedDate,
    originalWeek: Math.max(0, Math.min(52, Math.round(ch.originalWeek))),
    proposedWeek: Math.max(0, Math.min(52, Math.round(ch.proposedWeek))),
    offsetDays: Math.max(-60, Math.min(60, Math.round(ch.offsetDays))),
    reason: (ch.reason || 'Shifted to reduce overload.').slice(0, 320),
  }));

  if (safeChanges.length === 0) {
    throw new Error('Cannot save a proposal with zero assignment changes.');
  }

  const subjectsSummary = proposal.affected.subjects
    .map((s) => `${s.code} — ${s.name}`)
    .join(', ')
    .slice(0, 400);
  const facultySummary = proposal.affected.faculty
    .map((f) => f.name)
    .join(', ')
    .slice(0, 400);
  const studentGroupsSummary = proposal.affected.studentGroups.join(' | ').slice(0, 500);
  const improvedWeeksSummary = proposal.improvedWeeks.map((w) => `W${w}`).join(', ').slice(0, 160);
  const increasedWeeksSummary = proposal.increasedWeeks.map((w) => `W${w}`).join(', ').slice(0, 160);

  const ref = doc(db, 'optimization_proposals', proposal.id);
  try {
    await setDoc(ref, {
      proposalId: proposal.id,
      status: 'PENDING_APPROVAL',
      createdByUid: uid,
      createdByName: (displayName || 'HOD Coordinator').trim().slice(0, 120) || 'HOD Coordinator',
      scheduleFingerprint: proposal.scheduleFingerprint.slice(0, 64),
      moveCount: safeChanges.length,
      stepCount: Math.max(1, Math.min(50, Math.round(proposal.stepCount || safeChanges.length))),
      beforePeakHours: Math.max(0, Math.min(168, proposal.beforePeakHours)),
      afterPeakHours: Math.max(0, Math.min(168, proposal.afterPeakHours)),
      peakReductionPercent: Math.max(0, Math.min(100, proposal.peakReductionPercent)),
      beforeStudentWeeksOver: Math.max(0, Math.round(proposal.beforeStudentWeeksOver)),
      afterStudentWeeksOver: Math.max(0, Math.round(proposal.afterStudentWeeksOver)),
      beforeTotalExcessHours: Math.max(0, proposal.beforeTotalExcessHours),
      afterTotalExcessHours: Math.max(0, proposal.afterTotalExcessHours),
      summary: (proposal.summary || 'Pending HOD approval.').slice(0, 600),
      affected: {
        subjectsSummary,
        facultySummary,
        studentGroupsSummary,
        totalAffectedStudents: Math.max(
          0,
          Math.min(50000, Math.round(proposal.affected.totalAffectedStudents)),
        ),
      },
      improvedWeeksSummary,
      increasedWeeksSummary,
      changes: safeChanges,
      reviewedByUid: '',
      reviewedByName: '',
      decisionNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `optimization_proposals/${proposal.id}`);
  }
}

/**
 * Atomic HOD-only approval of a PENDING_APPROVAL proposal using a single Firestore transaction.
 * 1. Verifies proposal exists and is strictly in PENDING_APPROVAL (prevents duplicate approval).
 * 2. Verifies every affected deadline still matches its expected originalDate (detects concurrent edits / stale schedule).
 * 3. Updates all affected deadlines/DL_<id> AND transitions proposal status -> APPROVED together.
 * All writes commit atomically or none commit (zero partial updates).
 */
export async function approveLiveOptimizationProposalAtomic(
  uid: string,
  displayName: string,
  proposal: OptimizationProposalRecord,
  note?: string,
): Promise<void> {
  if (proposal.changes.length === 0) {
    throw new Error('Proposal contains no deadline changes to apply.');
  }
  if (proposal.changes.length > 12) {
    throw new Error('Proposal exceeds the maximum 12-change atomic transaction limit.');
  }

  const cleanName = (displayName || 'HOD Coordinator').trim().slice(0, 120) || 'HOD Coordinator';
  const cleanNote = (note ?? '').trim().slice(0, MAX_DECISION_NOTE_LENGTH);
  const propRef = doc(db, 'optimization_proposals', proposal.id);

  try {
    await runTransaction(db, async (tx) => {
      // Phase 1: Perform ALL transaction reads before any write
      const propSnap = await tx.get(propRef);
      if (!propSnap.exists()) {
        throw new Error(
          `Proposal ${proposal.id} was not found in Firestore. Re-run Flatten Peaks to save a fresh pending proposal.`,
        );
      }
      const propData = propSnap.data();
      if (propData.status === 'APPROVED' || propData.status === 'approved') {
        throw new Error(`Proposal ${proposal.id} has already been approved and cannot be applied twice.`);
      }
      if (propData.status === 'REJECTED') {
        throw new Error(`Proposal ${proposal.id} was already rejected and cannot be approved.`);
      }
      if (propData.status !== 'PENDING_APPROVAL') {
        throw new Error(`Proposal ${proposal.id} is not in PENDING_APPROVAL state.`);
      }

      const deadlineRefs = proposal.changes.map((ch) => ({
        ch,
        ref: doc(db, 'deadlines', `DL_${ch.taskId}`),
      }));

      for (const item of deadlineRefs) {
        const dlSnap = await tx.get(item.ref);
        if (!dlSnap.exists()) {
          throw new Error(
            `Stale proposal: deadline for ${item.ch.taskId} no longer exists in Firestore. Re-run Flatten Peaks.`,
          );
        }
        const currentDate = String(dlSnap.data().deadlineDate ?? '');
        if (currentDate !== item.ch.originalDate) {
          throw new Error(
            `Stale proposal: ${item.ch.taskId} deadline changed in Firestore (${item.ch.originalDate} → ${currentDate}). Re-run Flatten Peaks.`,
          );
        }
      }

      // Phase 2: Stage ALL atomic writes (max 12 deadline updates + 1 proposal transition = 13 writes)
      for (const item of deadlineRefs) {
        tx.update(item.ref, {
          deadlineDate: item.ch.proposedDate,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(propRef, {
        status: 'APPROVED',
        reviewedByUid: uid,
        reviewedByName: cleanName,
        decisionNote: cleanNote,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Proposal ') || error.message.includes('Stale proposal'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `optimization_proposals/${proposal.id}`);
  }
}

/**
 * Atomic HOD-only rejection of a PENDING_APPROVAL proposal.
 * Leaves all active `deadlines` documents completely untouched.
 */
export async function rejectLiveOptimizationProposal(
  uid: string,
  displayName: string,
  proposalId: string,
  reason?: string,
): Promise<void> {
  const cleanName = (displayName || 'HOD Coordinator').trim().slice(0, 120) || 'HOD Coordinator';
  const cleanReason = (reason ?? '').trim().slice(0, MAX_DECISION_NOTE_LENGTH);
  const propRef = doc(db, 'optimization_proposals', proposalId);

  try {
    await runTransaction(db, async (tx) => {
      const propSnap = await tx.get(propRef);
      if (!propSnap.exists()) {
        throw new Error(`Proposal ${proposalId} was not found in Firestore.`);
      }
      const status = propSnap.data().status;
      if (status !== 'PENDING_APPROVAL') {
        throw new Error(
          `Proposal ${proposalId} is already ${String(status)} and cannot be rejected.`,
        );
      }

      tx.update(propRef, {
        status: 'REJECTED',
        reviewedByUid: uid,
        reviewedByName: cleanName,
        decisionNote: cleanReason,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Proposal ')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `optimization_proposals/${proposalId}`);
  }
}
