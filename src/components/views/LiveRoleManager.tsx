import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Database,
  History,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import type { UserRbacRole } from '../../engine';
import { firebaseProjectMeta, formatFriendlyDbError } from '../../lib/firebase';
import {
  listUserProfilesForHod,
  updateUserRoleForHod,
  type UserProfileDoc,
} from '../../lib/liveDb';
import { useRadarStore } from '../../store/useRadarStore';

export function LiveRoleManager() {
  const {
    appMode,
    authUser,
    userProfile,
    liveCounts,
    liveAudits,
    liveBusy,
    liveLastSyncedAt,
    setAppMode,
    refreshLiveDataset,
    seedLiveStarterSample,
    showToast,
  } = useRadarStore();

  const [profiles, setProfiles] = useState<UserProfileDoc[]>([]);
  const [drafts, setDrafts] = useState<
    Record<string, { role: UserRbacRole; linkedCode: string; department: string }>
  >({});
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const isHod = Boolean(authUser && userProfile?.role === 'hod');

  const fetchProfiles = useCallback(async () => {
    if (!isHod) return;
    setLoadingProfiles(true);
    setProfileError(null);
    try {
      const list = await listUserProfilesForHod();
      setProfiles(list);
      const nextDrafts: Record<
        string,
        { role: UserRbacRole; linkedCode: string; department: string }
      > = {};
      for (const p of list) {
        nextDrafts[p.uid] = {
          role: p.role,
          linkedCode: p.linkedCode,
          department: p.department,
        };
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setProfileError(formatFriendlyDbError(err));
    } finally {
      setLoadingProfiles(false);
    }
  }, [isHod]);

  useEffect(() => {
    if (appMode === 'live' && isHod) {
      void fetchProfiles();
    }
  }, [appMode, isHod, fetchProfiles]);

  const handleSaveRole = async (uid: string) => {
    const d = drafts[uid];
    if (!d) return;
    setSavingUid(uid);
    try {
      await updateUserRoleForHod(uid, d.role, d.linkedCode, d.department);
      showToast('Updated account role and linked code.', 'success');
      await fetchProfiles();
    } catch (err) {
      showToast(formatFriendlyDbError(err), 'warning');
    } finally {
      setSavingUid(null);
    }
  };

  const countRows: { label: string; count: number }[] = [
    { label: 'Faculty', count: liveCounts.faculty },
    { label: 'Students', count: liveCounts.students },
    { label: 'Subjects', count: liveCounts.subjects },
    { label: 'Enrollments', count: liveCounts.enrollments },
    { label: 'Assignments', count: liveCounts.assignments },
    { label: 'Deadlines', count: liveCounts.deadlines },
    { label: 'Workload Logs', count: liveCounts.workloadRecords },
  ];

  return (
    <div className="space-y-6">
      {/* Live Database Connection & Record Counts */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-50">
              <Database className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Live Database Status (Firebase Firestore)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Live Data Mode persists directly to Firestore database{' '}
              <span className="font-mono text-slate-300">{firebaseProjectMeta.databaseId}</span>.
              Portable PostgreSQL / Supabase SQL migrations are included separately in{' '}
              <span className="font-mono text-slate-300">/database/migrations</span> for external hosting.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {appMode !== 'live' ? (
              <button
                type="button"
                onClick={() => setAppMode('live')}
                className="rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300"
              >
                Enter Live Mode
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void refreshLiveDataset(false)}
                  disabled={!authUser || liveBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0b152a] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 disabled:opacity-40"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  Refresh Counts
                </button>
                {isHod && (
                  <button
                    type="button"
                    onClick={() => void seedLiveStarterSample()}
                    disabled={liveBusy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-400/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Load Starter Sample (10 docs)
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {countRows.map((row) => (
            <div
              key={row.label}
              className="rounded-xl border border-slate-800 bg-[#030816] px-3 py-2.5"
            >
              <div className="text-[11px] text-slate-400">{row.label}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-100">
                {row.count}
              </div>
            </div>
          ))}
        </div>

        {liveLastSyncedAt && (
          <p className="text-[11px] text-slate-500">
            Last synced:{' '}
            <span className="font-mono tabular-nums text-slate-400">
              {new Date(liveLastSyncedAt).toLocaleString()}
            </span>
          </p>
        )}
      </section>

      {/* Server-Enforced RBAC Manager (HOD Only) */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-50">
              <Shield className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              Role-Based Access Control (HOD Admin)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              New accounts start as <span className="font-mono text-slate-200">student</span> with no linked code.
              Private email addresses stay isolated in each user&apos;s private document.
            </p>
          </div>
          {isHod && appMode === 'live' && (
            <button
              type="button"
              onClick={() => void fetchProfiles()}
              disabled={loadingProfiles}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0b152a] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 disabled:opacity-40"
            >
              <Users className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              {loadingProfiles ? 'Loading…' : 'Reload Accounts'}
            </button>
          )}
        </div>

        {!authUser || !userProfile ? (
          <p className="text-xs text-slate-400">
            Sign in with Google in Live Data Mode to view your active role assignment.
          </p>
        ) : !isHod ? (
          <div className="rounded-xl border border-slate-800 bg-[#030816] p-4 text-xs text-slate-300 space-y-1">
            <div>
              Active role: <span className="font-mono font-semibold text-cyan-300">{userProfile.role}</span>
            </div>
            <div>
              Linked code:{' '}
              <span className="font-mono text-slate-200">
                {userProfile.linkedCode || 'Not linked yet (contact HOD coordinator)'}
              </span>
            </div>
          </div>
        ) : profileError ? (
          <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-950/20 p-3 text-xs text-rose-200">
            {profileError}
          </div>
        ) : profiles.length === 0 ? (
          <p className="text-xs text-slate-500">
            {loadingProfiles ? 'Loading user profiles…' : 'Switch to Live Data Mode to list accounts.'}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#030816]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="px-3 py-2 font-medium">Display Name</th>
                  <th className="px-3 py-2 font-medium">Role</th>
                  <th className="px-3 py-2 font-medium">Linked Code (FAC / STU)</th>
                  <th className="px-3 py-2 font-medium">Department</th>
                  <th className="px-3 py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {profiles.map((p) => {
                  const d = drafts[p.uid] ?? {
                    role: p.role,
                    linkedCode: p.linkedCode,
                    department: p.department,
                  };
                  const dirty =
                    d.role !== p.role ||
                    d.linkedCode !== p.linkedCode ||
                    d.department !== p.department;
                  return (
                    <tr key={p.uid}>
                      <td className="px-3 py-2 font-medium text-slate-100">
                        {p.displayName}
                        {p.uid === authUser.uid && (
                          <span className="ml-1.5 font-mono text-[10px] text-cyan-400">(you)</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <select
                          aria-label={`Role for ${p.displayName}`}
                          value={d.role}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [p.uid]: { ...d, role: e.target.value as UserRbacRole },
                            }))
                          }
                          className="rounded-lg border border-slate-800 bg-[#070f21] px-2 py-1 text-xs text-slate-100"
                        >
                          <option value="hod">hod</option>
                          <option value="faculty">faculty</option>
                          <option value="student">student</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          aria-label={`Linked code for ${p.displayName}`}
                          value={d.linkedCode}
                          placeholder="e.g. FAC-01 or STU-01"
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [p.uid]: { ...d, linkedCode: e.target.value },
                            }))
                          }
                          className="w-36 rounded-lg border border-slate-800 bg-[#070f21] px-2 py-1 font-mono text-xs text-slate-100"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          aria-label={`Department for ${p.displayName}`}
                          value={d.department}
                          placeholder="CSE"
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [p.uid]: { ...d, department: e.target.value },
                            }))
                          }
                          className="w-24 rounded-lg border border-slate-800 bg-[#070f21] px-2 py-1 text-xs text-slate-100"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={!dirty || savingUid === p.uid}
                          onClick={() => void handleSaveRole(p.uid)}
                          className="rounded-lg bg-cyan-400 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-35"
                        >
                          {savingUid === p.uid ? 'Saving…' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Immutable Flatten Peaks Approval Audit History */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-5 space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-50">
          <History className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          Optimization Approval Audit Log
        </h3>
        <p className="text-xs text-slate-400">
          Every Flatten Peaks optimization proposal persisted in Live Data Mode is tracked in{' '}
          <span className="font-mono text-slate-300">optimization_proposals</span> with one-way
          HOD transitions (<span className="font-mono">PENDING_APPROVAL → APPROVED / REJECTED</span>).
        </p>

        {liveAudits.length === 0 ? (
          <p className="text-xs text-slate-500">
            No optimization proposals recorded in Firestore yet.
          </p>
        ) : (
          <div className="space-y-2">
            {liveAudits.map((a) => {
              const isPending = a.status === 'PENDING_APPROVAL';
              const isRejected = a.status === 'REJECTED';
              const toneClass = isPending
                ? 'text-[#20C4E8]'
                : isRejected
                  ? 'text-rose-300'
                  : 'text-[#18B6A4]';
              const statusLabel = isPending
                ? 'Pending Approval'
                : isRejected
                  ? 'Rejected'
                  : 'Approved';
              return (
                <div
                  key={a.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-[#030816] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <div className={`flex flex-wrap items-center gap-2 font-mono text-[11px] ${toneClass}`}>
                      {isPending ? (
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : isRejected ? (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{statusLabel}</span>
                      <span className="text-slate-400">
                        · {a.id} · {a.moveCount} move{a.moveCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <p className="text-slate-200">{a.summary}</p>
                    {a.reviewedByName && (
                      <p className="text-[11px] text-slate-400">
                        {isRejected ? 'Rejected' : 'Approved'} by {a.reviewedByName}
                        {a.decisionNote ? ` — “${a.decisionNote}”` : ''}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-400">
                    <div>
                      Peak {a.beforePeakHours.toFixed(1)}h → {a.afterPeakHours.toFixed(1)}h
                      {typeof a.peakReductionPercent === 'number' && a.peakReductionPercent > 0
                        ? ` (−${a.peakReductionPercent.toFixed(1)}%)`
                        : ''}
                    </div>
                    <div>
                      Stu-wk {a.beforeStudentWeeksOver} → {a.afterStudentWeeksOver}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {new Date(a.reviewedAtIso ?? a.createdAtIso).toLocaleString()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
