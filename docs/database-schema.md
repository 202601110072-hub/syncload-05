# SyncLoad — Database Schema & Security Architecture

> Live Application: [https://syncload05.netlify.app](https://syncload05.netlify.app) · Repository: [https://github.com/202601110072-hub/SyncLoad](https://github.com/202601110072-hub/SyncLoad)

**SyncLoad** (*Intelligent Academic Workload Optimization Platform*) strictly separates **offline simulation** from **live persistent storage**:

1. **Simulation Mode (Offline-First, Browser Local):** Runs deterministic synthetic CSE Semester 5 data (seed `20260501`) persisted strictly in `localStorage["cwr_state_v1"]` *(internal versioned key retained for compatibility)*. Requires no sign-in and never touches Firestore.
2. **Live Data Mode (Firebase Auth + Firestore):** Connects to Firebase Firestore (database ID `ai-studio-crunchweekradar-ccebdff0-d4eb-4572-b6e3-ebac7e443212` in `/firebase-applet-config.json` — an **immutable provisioned identifier** that must remain unchanged for live connectivity) with **Google Sign-In** and server-enforced security rules in `/firestore.rules` derived from `/firebase-blueprint.json`.
3. **Portable Relational SQL Migrations (Optional External Supabase / PostgreSQL Deployment):** Full PostgreSQL DDL, Row-Level Security (RLS) policies, and optional synthetic seed files in `/database/migrations/`:
   - `001_initial_schema.sql` — 7 academic tables + `user_profiles` + `optimization_approvals`
   - `002_rls_policies.sql` — least-privilege RLS policies for `hod`, `faculty`, and `student` *(uses internal `cwr_*` SQL helper function names kept intact across the migration script)*
   - `003_seed_synthetic_demo.sql` — optional synthetic demo rows (no real PII)

> **Honesty & Verification Note:** Live Data Mode in this codebase connects to **Firebase Firestore** (no external Supabase instance is wired at runtime). Firestore security rules passed `npx eslint firestore.rules` (0 errors, 0 warnings) and were deployed to the named database; however, interactive end-to-end Google Sign-In popup sessions, live Firestore batch writes, role assignments, and external Netlify domain OAuth authorization require **manual verification in a live browser** (see [`docs/testing-report.md`](testing-report.md)).

---

## Core 7 Academic Entities

Recommended CSV import order matches foreign-key dependencies (`1 → 7`):

| Step | Entity | Firestore Collection | Document ID Format | PostgreSQL Table | Primary Dependencies |
|---:|---|---|---|---|---|
| 1 | Faculty | `faculty` | `{facultyCode}` | `faculty` | None |
| 2 | Students | `students` | `{studentCode}` | `students` | None |
| 3 | Subjects | `subjects` | `{subjectCode}` | `subjects` | `faculty` (`facultyCode`) |
| 4 | Enrollments | `enrollments` | `{studentCode}__{subjectCode}` | `enrollments` | `students`, `subjects` |
| 5 | Assignments | `assignments` | `{assignmentCode}` | `assignments` | `subjects`, `faculty` |
| 6 | Deadlines | `deadlines` | `DL_{assignmentCode}` | `deadlines` | `assignments` (`assignmentId`) |
| 7 | Workload Records | `workload_records` | `{studentCode}__{assignmentId}` | `workload_records` | `students`, `assignments` |

### Supporting Access & Audit Collections

- **`users/{uid}`** — Non-PII profile storing `uid`, `displayName`, `role` (`hod` | `faculty` | `student`), `linkedCode` (`FAC-xx` or `STU-xx`), `department`, `createdAt`, `updatedAt`.
- **`users/{uid}/private/info`** — PII-isolated subcollection holding the user's verified `email` so directory listings never expose email addresses of other users.
- **`admins/{uid}`** — Admin registry (`grantedBy`, `createdAt`).
- **`optimization_proposals/{proposalId}`** — **Immutable** HOD approval audit log (`approvedByUid`, `moveCount`, `beforePeakHours`, `afterPeakHours`, `beforeStudentWeeksOver`, `afterStudentWeeksOver`, `summary`, `status: 'approved'`, `createdAt`). `update` and `delete` are denied unconditionally.

---

## Field Specifications (Firestore Live Collections)

### `faculty/{facultyCode}`
- `facultyCode` (string, `^[a-zA-Z0-9_-]+$`, 1–40 chars)
- `name` (string, 1–120 chars)
- `title` (string, 0–80 chars)
- `department` (string, 1–60 chars)
- `createdBy` (string UID), `createdAt` (server timestamp), `updatedAt` (server timestamp)

### `students/{studentCode}`
- `studentCode` (string, `^[a-zA-Z0-9_-]+$`, 1–40 chars — synthetic codes recommended)
- `name` (string, 1–120 chars)
- `department` (string, 1–60 chars)
- `semester` (int, 1–12)
- `section` (string, 1–24 chars)
- `createdBy`, `createdAt`, `updatedAt`

### `subjects/{subjectCode}`
- `subjectCode` (string, 1–40 chars)
- `subjectName` (string, 1–140 chars)
- `credits` (number, `> 0` and `<= 12`)
- `semester` (int, 1–12)
- `department` (string, 1–60 chars)
- `isElective` (boolean)
- `electiveGroup` (`core` | `dept` | `open`)
- `facultyCode` (FK → `faculty/{facultyCode}`, verified in `firestore.rules` via `existsAfter`)
- `createdBy`, `createdAt`, `updatedAt`

### `enrollments/{studentCode}__{subjectCode}`
- `studentCode` (FK → `students/{studentCode}`)
- `subjectCode` (FK → `subjects/{subjectCode}`)
- `createdBy`, `createdAt`
- Immutable relationship (`allow update: if false`; create or delete only).

### `assignments/{assignmentCode}`
- `assignmentCode` (string, 1–40 chars)
- `subjectCode` (FK → `subjects/{subjectCode}`)
- `facultyCode` (FK → `faculty/{facultyCode}`)
- `title` (string, 1–160 chars)
- `assessmentType` (`assignment` | `labRecord` | `project` | `quiz` | `exam`)
- `estimatedHours` (number, `> 0` and `<= 200`)
- `difficulty` (int, 1–5)
- `movable` (boolean)
- `lockedReason` (string, 0–160 chars)
- `createdBy`, `createdAt`, `updatedAt`

### `deadlines/DL_{assignmentCode}`
- `assignmentId` (FK → `assignments/{assignmentCode}`)
- `facultyCode` (must match `assignments/{assignmentId}.facultyCode` on create via `getAfter`)
- `deadlineDate` (ISO `YYYY-MM-DD`)
- `deadlineType` (`soft` | `hard` | `milestone` | `exam`)
- `priority` (`low` | `medium` | `high` | `critical`)
- `updatedBy`, `createdAt`, `updatedAt`

### `workload_records/{studentCode}__{assignmentId}`
- `studentCode` (FK → `students/{studentCode}`)
- `assignmentId` (FK → `assignments/{assignmentId}`)
- `estimatedHours` (number, 0–200)
- `actualHours` (number, 0–200)
- `completionStatus` (`not_started` | `in_progress` | `completed`)
- `weekNumber` (int, 1–26)
- `loggedBy`, `createdAt`, `updatedAt`

---

## Role-Based Access Control (RBAC) Matrix

All rules enforce a verified Firebase Auth token (`request.auth.token.email_verified == true`) and default-deny on unknown collections.

| Collection | `hod` | `faculty` | `student` |
|---|---|---|---|
| `users` | Read/list all, assign roles & `linkedCode` | Read/update own `displayName`/`department` only | Read/update own `displayName`/`department` only |
| `users/{uid}/private/info` | Read own or any (single `get`, no `list`) | Read/write own verified `email` only | Read/write own verified `email` only |
| `students` | Full CRUD | Read | Read own `studentCode == linkedCode` only |
| `faculty` | Full CRUD | Read | Read |
| `subjects` | Full CRUD | Read | Read |
| `enrollments` | Create/Read/Delete | Read | Read own `studentCode == linkedCode` only |
| `assignments` | Full CRUD | Create/Update own `facultyCode`, Delete own movable only | Read |
| `deadlines` | Full CRUD | Create/Update own `facultyCode`, Delete own movable only | Read |
| `workload_records` | Full CRUD | Read | Read/Log own `studentCode == linkedCode` (cannot revert `completed`) |
| `optimization_proposals` | Read & Create (immutable) | Read | Denied |

## Batch Write & Quota Safeguards

- Firestore enforces a maximum of **20 document-access rule calls** per `writeBatch`. `/src/lib/liveDb.ts` automatically chunks writes to **≤ 6 documents per batch** for foreign-key-validated collections (`subjects`, `enrollments`, `assignments`, `deadlines`, `workload_records`) and **≤ 40 documents per batch** for `students`/`faculty`, with single-document fallback on partial failure so rejected rows never silently drop valid siblings.
- Reads use **explicit one-time bounded queries** (`limit(500)` / `limit(1000)`) triggered on entry and via the manual **Refresh** button rather than unbounded realtime listeners.
- Starter dataset seeding is strictly user-initiated and inserts **10 synthetic documents** in FK dependency order.

---

## Synthetic Data & Privacy Notice

Use anonymized/synthetic student and faculty identifiers (e.g. `STU-01`, `FAC-01`) during testing and demonstrations. Do not upload real student personally identifiable information (PII) without institutional authorization and a dedicated security review.
