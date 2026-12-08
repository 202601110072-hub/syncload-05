# SyncLoad — Firestore Security Specification

## 1. Core Data & Authorization Invariants
1. **Default Deny:** Unmatched paths deny all read and write access.
2. **Verified Identity for Writes:** Every write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **No Self-Assigned Privileges:** Self-registering users on `/users/{uid}` may only set `role: 'student'` and `linkedCode: ''` (unless they are the verified bootstrapped admin `202601110072@mitaoe.ac.in`, who may bootstrap `role: 'hod'`). Only an HOD/Admin may promote or reassign roles.
4. **PII Isolation:** Emails live exclusively in `/users/{uid}/private/info`, readable and writable only by the owner (`uid == request.auth.uid`) or a verified HOD/Admin.
5. **Immutable Approval Workflow Audit Trail:** `/optimization_proposals/{proposalId}` documents may only be created by a verified HOD/Admin with `status == 'PENDING_APPROVAL'` and `createdByUid == request.auth.uid`, may transition **once** via a verified HOD `update` (`existing().status == 'PENDING_APPROVAL'` → `'APPROVED'` or `'REJECTED'`, snapshot fields immutable, `reviewedByUid == request.auth.uid`), and cannot be re-opened, edited after decision, or deleted.
6. **Referential Integrity & Atomic Batching:** `enrollments`, `subjects`, `assignments`, `deadlines`, and `workload_records` verify referenced parent documents via `existsAfter(...)`, blocking orphaned records while supporting atomic multi-table imports.
7. **Scoped Student Access:** Students may only read their own `students` record, their own `enrollments`, and read/write their own `workload_records` matching their server-assigned `linkedCode`.
8. **Scoped Faculty Access:** Faculty may only create/update `assignments` and `deadlines` matching their server-assigned `linkedCode` (`facultyCode`), and may only delete their own movable (`movable == true`) assignments.
9. **Strict Schema & Bounds:** All string fields enforce `.size()` limits matching `firebase-blueprint.json`; all IDs match `^[a-zA-Z0-9_\-]+$`; `keys().hasOnly(...)` blocks shadow/ghost fields on create and `affectedKeys().hasOnly(...)` restricts partial updates.
10. **Server Timestamps:** `createdAt` equals `request.time` on create and is immutable on update; `updatedAt` equals `request.time` on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Privilege Escalation (Self-HOD):** Non-admin calls `setDoc('/users/uidA', { uid: 'uidA', role: 'hod', ... })`.
2. **Role Tampering on Update:** Student updates own `/users/uidA` changing `role` from `'student'` to `'faculty'`.
3. **Spoofed Unverified Admin Email:** Request with `email: '202601110072@mitaoe.ac.in'` and `email_verified: false`.
4. **Cross-User PII Snooping:** User B reads `/users/uidA/private/info`.
5. **Shadow / Ghost Field Injection:** HOD creates `/students/STU-99` with extra field `isVerified: true`.
6. **Cross-Faculty Assignment Hijack:** Faculty `FAC-02` updates an assignment owned by `FAC-01`.
7. **Deleting Locked University Exam:** Faculty `FAC-01` deletes own assignment where `movable == false`.
8. **Cross-Student Workload Tampering:** Student `STU-02` creates/updates `/workload_records/STU-01__ASG-01`.
9. **Orphaned Deadline Creation:** HOD creates `/deadlines/DL_MISSING` pointing to nonexistent `assignmentId: 'MISSING'`.
10. **ID Poisoning / Oversized Payload:** Create `/students/<200-char-junk>` or `title` exceeding 160 chars.
11. **Backdated Timestamp Forgery:** Create `/assignments/ASG-09` with client-forged `createdAt` != `request.time`.
12. **Audit Log Erasure / Tampering:** Any user attempts `delete` on `/optimization_proposals/{id}` or tries to modify `changes` / `scheduleFingerprint` during an update.
13. **Direct Auto-Approval Bypass:** HOD calls `setDoc('/optimization_proposals/PROP_X', { status: 'APPROVED', ... })` on create, skipping `PENDING_APPROVAL`.
14. **Duplicate Approval / Terminal Re-Open:** HOD attempts `updateDoc` on an already `APPROVED` or `REJECTED` proposal (`existing().status != 'PENDING_APPROVAL'`).
15. **Unauthorized Proposal Review:** Verified `faculty` or `student` attempts `create` or `update` (approve/reject) on `/optimization_proposals/{id}`.
16. **Reviewer Identity Spoofing:** HOD attempts to set `reviewedByUid` to another UID instead of `request.auth.uid`.
