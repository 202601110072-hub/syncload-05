import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  MAX_DECISION_NOTE_LENGTH,
  canUserReviewProposal,
  computeScheduleFingerprint,
  formatShortDate,
  getProposalDisplayStatus,
  validateProposalForApproval,
  type ActualLog,
  type AppMode,
  type Course,
  type FlattenResult,
  type OptimizationProposalRecord,
  type ProposalDisplayStatus,
  type Settings,
  type Student,
  type Task,
  type UserRbacRole,
} from '../../engine';
import { useDialogA11y } from '../../hooks/useDialogA11y';

interface OptimizationApprovalCenterProps {
  appMode: AppMode;
  proposals: readonly OptimizationProposalRecord[];
  activeProposalId: string | null;
  unimprovedResult: FlattenResult | null;
  previewMode: 'current' | 'before' | 'after';
  tasks: readonly Task[];
  students: readonly Student[];
  courses: readonly Course[];
  logs: readonly ActualLog[];
  settings: Settings;
  lockedTasks: readonly Task[];
  canFlatten: boolean;
  actorUid: string;
  actorName: string;
  actorRole: UserRbacRole | null;
  actorEmailVerified: boolean;
  liveBusy: boolean;
  liveProposalSaving: boolean;
  onGenerateProposal: () => void;
  onSelectProposal: (proposalId: string | null) => void;
  onChangePreviewMode: (mode: 'current' | 'before' | 'after') => void;
  onApproveProposal: (
    proposalId: string,
    note?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onRejectProposal: (
    proposalId: string,
    reason?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onSelectWeek: (weekIndex: number) => void;
}

const STATUS_META: Record<
  ProposalDisplayStatus,
  {
    label: string;
    icon: typeof Clock;
    textClass: string;
    surfaceClass: string;
    borderClass: string;
  }
> = {
  PENDING_APPROVAL: {
    label: 'Pending Approval',
    icon: Clock,
    textClass: 'text-[#20C4E8]',
    surfaceClass: 'bg-[#20C4E8]/10',
    borderClass: 'border-[#20C4E8]/35',
  },
  APPROVED: {
    label: 'Approved',
    icon: CheckCircle2,
    textClass: 'text-[#18B6A4]',
    surfaceClass: 'bg-[#18B6A4]/10',
    borderClass: 'border-[#18B6A4]/35',
  },
  REJECTED: {
    label: 'Rejected',
    icon: XCircle,
    textClass: 'text-rose-300',
    surfaceClass: 'bg-rose-500/10',
    borderClass: 'border-rose-500/35',
  },
  STALE: {
    label: 'Stale Proposal',
    icon: AlertTriangle,
    textClass: 'text-amber-300',
    surfaceClass: 'bg-amber-500/10',
    borderClass: 'border-amber-500/35',
  },
};

function formatDateTime(iso: string | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatOffset(days: number): string {
  if (days === 0) return '0d';
  return days > 0 ? `+${days}d` : `−${Math.abs(days)}d`;
}

export function OptimizationApprovalCenter({
  appMode,
  proposals,
  activeProposalId,
  unimprovedResult,
  previewMode,
  tasks,
  students,
  courses,
  logs,
  settings,
  lockedTasks,
  canFlatten,
  actorUid,
  actorName,
  actorRole,
  actorEmailVerified,
  liveBusy,
  liveProposalSaving,
  onGenerateProposal,
  onSelectProposal,
  onChangePreviewMode,
  onApproveProposal,
  onRejectProposal,
  onSelectWeek,
}: OptimizationApprovalCenterProps) {
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [approveNote, setApproveNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const approveDialogRef = useRef<HTMLDivElement | null>(null);
  const rejectDialogRef = useRef<HTMLDivElement | null>(null);
  const detailsDialogRef = useRef<HTMLDivElement | null>(null);

  useDialogA11y(
    approveOpen,
    () => {
      if (!submitting) setApproveOpen(false);
    },
    approveDialogRef,
  );
  useDialogA11y(
    rejectOpen,
    () => {
      if (!submitting) setRejectOpen(false);
    },
    rejectDialogRef,
  );
  useDialogA11y(detailsOpen, () => setDetailsOpen(false), detailsDialogRef);

  const currentFingerprint = useMemo(
    () => computeScheduleFingerprint(tasks, logs, settings),
    [tasks, logs, settings],
  );

  const activeProposal = useMemo(() => {
    if (proposals.length === 0) return null;
    if (activeProposalId) {
      const match = proposals.find((p) => p.id === activeProposalId);
      if (match) return match;
    }
    return proposals[0];
  }, [proposals, activeProposalId]);

  const queueCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let stale = 0;
    for (const p of proposals) {
      const ds = getProposalDisplayStatus(p, currentFingerprint);
      if (ds === 'PENDING_APPROVAL') pending += 1;
      else if (ds === 'APPROVED') approved += 1;
      else if (ds === 'REJECTED') rejected += 1;
      else stale += 1;
    }
    return { pending, approved, rejected, stale };
  }, [proposals, currentFingerprint]);

  const authCheck = useMemo(
    () => canUserReviewProposal(appMode, actorRole, actorEmailVerified),
    [appMode, actorRole, actorEmailVerified],
  );

  const activeDisplayStatus: ProposalDisplayStatus | null = activeProposal
    ? getProposalDisplayStatus(activeProposal, currentFingerprint)
    : null;

  const validation = useMemo(() => {
    if (!activeProposal) return null;
    return validateProposalForApproval(
      activeProposal,
      tasks,
      students,
      courses,
      logs,
      settings,
      {
        mode: appMode,
        uid: actorUid,
        displayName: actorName,
        role: actorRole,
        emailVerified: actorEmailVerified,
      },
    );
  }, [
    activeProposal,
    tasks,
    students,
    courses,
    logs,
    settings,
    appMode,
    actorUid,
    actorName,
    actorRole,
    actorEmailVerified,
  ]);

  const courseCodeById = useMemo(
    () => new Map(courses.map((c) => [c.id, c.code])),
    [courses],
  );

  const maxWeekBarHours = useMemo(() => {
    const cap = settings.weeklyCapHours;
    if (!activeProposal || activeProposal.weekDeltas.length === 0) return Math.max(cap * 1.4, 30);
    let maxVal = cap * 1.25;
    for (const w of activeProposal.weekDeltas) {
      maxVal = Math.max(maxVal, w.beforePeakHours, w.afterPeakHours);
    }
    return Math.ceil(maxVal / 5) * 5;
  }, [activeProposal, settings.weeklyCapHours]);

  const improvedDeltaRows = useMemo(
    () => activeProposal?.weekDeltas.filter((w) => w.direction === 'improved') ?? [],
    [activeProposal],
  );
  const increasedDeltaRows = useMemo(
    () => activeProposal?.weekDeltas.filter((w) => w.direction === 'increased') ?? [],
    [activeProposal],
  );

  const handleConfirmApprove = async () => {
    if (!activeProposal || submitting) return;
    setSubmitting(true);
    setDialogError(null);
    const res = await onApproveProposal(activeProposal.id, approveNote);
    setSubmitting(false);
    if (res.ok) {
      setApproveNote('');
      setApproveOpen(false);
    } else {
      setDialogError(res.error ?? 'Proposal could not be approved.');
    }
  };

  const handleConfirmReject = async () => {
    if (!activeProposal || submitting) return;
    setSubmitting(true);
    setDialogError(null);
    const res = await onRejectProposal(activeProposal.id, rejectReason);
    setSubmitting(false);
    if (res.ok) {
      setRejectReason('');
      setRejectOpen(false);
    } else {
      setDialogError(res.error ?? 'Proposal could not be rejected.');
    }
  };

  const busy = liveBusy || liveProposalSaving || submitting;
  const canApproveNow = Boolean(
    activeProposal &&
      activeDisplayStatus === 'PENDING_APPROVAL' &&
      validation?.valid &&
      !busy,
  );
  const canRejectNow = Boolean(
    activeProposal &&
      activeProposal.status === 'PENDING_APPROVAL' &&
      authCheck.allowed &&
      !busy,
  );

  const statusMeta = activeDisplayStatus ? STATUS_META[activeDisplayStatus] : null;
  const StatusIcon = statusMeta?.icon ?? Clock;
  const unresolvableList =
    unimprovedResult && !unimprovedResult.improved
      ? unimprovedResult.unresolvableConstraints ?? []
      : [];

  return (
    <section
      id="optimization-approval-center"
      aria-labelledby="approval-center-heading"
      className="cwr-card rounded-2xl p-6 space-y-5"
    >
      {/* Section Header */}
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <ShieldCheck className="h-4.5 w-4.5 text-[#20C4E8]" aria-hidden="true" />
            <h2
              id="approval-center-heading"
              className="text-base font-semibold tracking-[-0.02em] text-slate-50"
            >
              Optimization Approval Center
            </h2>
            <span className="font-mono text-[11px] text-slate-400">
              {appMode === 'simulation'
                ? '· Simulation Mode (Local Only)'
                : '· Live Data Mode (Atomic Firestore)'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Flatten Peaks never modifies the active schedule automatically. Review, inspect constraints, and formally approve or reject each proposal before deadlines change.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {proposals.length > 0 && (
            <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums text-slate-400">
              <span>{queueCounts.pending} pending</span>
              <span>{queueCounts.approved} approved</span>
              {queueCounts.rejected > 0 && <span>{queueCounts.rejected} rejected</span>}
              {queueCounts.stale > 0 && (
                <span className="text-amber-300">{queueCounts.stale} stale</span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onGenerateProposal}
            disabled={busy || (!canFlatten && tasks.length === 0)}
            className="cwr-btn-secondary inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium disabled:opacity-40"
          >
            {activeDisplayStatus === 'STALE' ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                Re-run Flatten Peaks
              </>
            ) : (
              <>
                <ArrowDownToLine className="h-3.5 w-3.5 text-[#20C4E8]" aria-hidden="true" />
                Generate Proposal
              </>
            )}
          </button>
        </div>
      </div>

      {/* Unresolvable Constraint Explanation (when latest Flatten Peaks run found no improving move) */}
      {unresolvableList.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/35 bg-amber-950/20 px-4 py-3 text-xs text-amber-100 space-y-1.5"
        >
          <div className="flex items-center gap-2 font-medium text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Latest optimization check found no improving reschedule
          </div>
          <ul className="space-y-1 pl-6 text-[11px] text-amber-100/85 list-disc">
            {unresolvableList.map((u, idx) => (
              <li key={`${u.id}-${idx}`}>
                <span className="font-mono font-medium">{u.label}</span> — {u.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Proposal Queue Switcher (when 1+ proposals exist) */}
      {proposals.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="proposal-history-select"
            className="text-xs font-medium text-slate-400"
          >
            Proposal History ({proposals.length}):
          </label>
          <select
            id="proposal-history-select"
            value={activeProposal?.id ?? ''}
            onChange={(e) => onSelectProposal(e.target.value || null)}
            className="max-w-full rounded-xl border border-slate-800 bg-[#081022] px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-[#20C4E8] focus:outline-none"
          >
            {proposals.map((p) => {
              const ds = getProposalDisplayStatus(p, currentFingerprint);
              const label = STATUS_META[ds].label;
              return (
                <option key={p.id} value={p.id}>
                  {p.id} · {label} · {p.moveCount} shift{p.moveCount === 1 ? '' : 's'} · −
                  {p.peakReductionPercent.toFixed(1)}% · {formatDateTime(p.createdAtIso)}
                </option>
              );
            })}
          </select>
        </div>
      )}

      {/* Empty State */}
      {!activeProposal ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-slate-800 bg-[#081022]/70 px-5 py-6 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-100">
              No optimization proposals generated yet
            </p>
            <p className="max-w-xl text-xs text-slate-400">
              {canFlatten
                ? 'Run Flatten Peaks to analyze overloaded weeks and create a Pending Approval proposal. Your original academic schedule remains untouched until you approve.'
                : 'Current active schedule has zero weeks exceeding the weekly cap. You can still run Flatten Peaks anytime after adding new deadlines.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onGenerateProposal}
            disabled={busy || tasks.length === 0}
            className="cwr-btn-primary inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-40"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
            Run Flatten Peaks
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Selected Proposal Identity & Status Strip */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-800/80 bg-[#081022] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-slate-100">
                  {activeProposal.id}
                </span>
                {statusMeta && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.borderClass} ${statusMeta.surfaceClass} ${statusMeta.textClass}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {statusMeta.label}
                  </span>
                )}
                {activeProposal.isSimulated && (
                  <span className="font-mono text-[11px] text-slate-400">
                    Simulated Proposal · Local Only
                  </span>
                )}
                {liveProposalSaving && (
                  <span className="font-mono text-[11px] text-[#20C4E8]">
                    Saving to Firestore…
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  Created:{' '}
                  <span className="font-mono tabular-nums text-slate-300">
                    {formatDateTime(activeProposal.createdAtIso)}
                  </span>
                </span>
                <span>
                  Generated by:{' '}
                  <span className="text-slate-300">{activeProposal.createdByName}</span>
                </span>
                {activeProposal.reviewedAtIso && (
                  <span>
                    {activeProposal.status === 'APPROVED' ? 'Approved' : 'Rejected'} by{' '}
                    <span className="text-slate-200">
                      {activeProposal.reviewedByName || 'HOD Coordinator'}
                    </span>{' '}
                    on{' '}
                    <span className="font-mono tabular-nums text-slate-300">
                      {formatDateTime(activeProposal.reviewedAtIso)}
                    </span>
                  </span>
                )}
              </div>
              {activeProposal.decisionNote && (
                <p className="pt-0.5 text-xs text-slate-300">
                  <span className="font-medium text-slate-400">
                    {activeProposal.status === 'REJECTED' ? 'Rejection reason: ' : 'Approval note: '}
                  </span>
                  {activeProposal.decisionNote}
                </p>
              )}
            </div>

            {/* 3D Preview Switcher when in-memory result is fresh */}
            {activeProposal.result && activeDisplayStatus === 'PENDING_APPROVAL' && (
              <div
                className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-slate-800 bg-[#0D162C] p-1"
                role="group"
                aria-label="3D skyline preview mode"
              >
                <button
                  type="button"
                  onClick={() => onChangePreviewMode('before')}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    previewMode === 'before' || previewMode === 'current'
                      ? 'bg-[#172647] text-slate-50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Original (Active)
                </button>
                <button
                  type="button"
                  onClick={() => onChangePreviewMode('after')}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    previewMode === 'after'
                      ? 'bg-[#20C4E8]/20 text-[#20C4E8]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Preview Proposed
                </button>
              </div>
            )}
          </div>

          {/* Stale Warning Banner */}
          {activeDisplayStatus === 'STALE' && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs text-amber-100 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <div>
                  <div className="font-semibold text-amber-200">
                    Stale Proposal — Approval Blocked
                  </div>
                  <p className="mt-0.5 text-amber-100/85">
                    The active schedule, effort logs, or cap settings changed after this proposal was generated. Re-run Flatten Peaks to evaluate against the current schedule before approving.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onGenerateProposal}
                disabled={busy}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-400/25 disabled:opacity-40"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Re-run Flatten Peaks
              </button>
            </div>
          )}

          {/* Non-HOD Live Authorization Notice */}
          {appMode === 'live' && !authCheck.allowed && activeProposal.status === 'PENDING_APPROVAL' && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-slate-700/80 bg-[#0D162C] px-4 py-3 text-xs text-slate-300"
            >
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span>{authCheck.reason}</span>
            </div>
          )}

          {/* Additional Validation Reasons / Warnings */}
          {validation &&
            activeDisplayStatus === 'PENDING_APPROVAL' &&
            !validation.valid &&
            authCheck.allowed && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-950/20 px-4 py-3 text-xs text-rose-200 space-y-1"
              >
                <div className="font-semibold">Pre-approval validation blocked this proposal:</div>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                  {validation.reasons.map((r, idx) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

          {validation && validation.warnings.length > 0 && activeDisplayStatus === 'PENDING_APPROVAL' && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 px-4 py-2.5 text-[11px] text-amber-200">
              {validation.warnings.join(' ')}
            </div>
          )}

          {/* Key Proposal KPI Strip (4 hairline cells) */}
          <div className="grid grid-cols-2 divide-y divide-slate-800/80 overflow-hidden rounded-xl border border-slate-800/80 bg-[#081022] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <div className="text-[11px] text-slate-400">Assignments to Reschedule</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-50">
                {activeProposal.moveCount}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                {activeProposal.stepCount > activeProposal.moveCount
                  ? `Consolidated from ${activeProposal.stepCount} greedy steps`
                  : `${lockedTasks.length} fixed milestone${lockedTasks.length === 1 ? '' : 's'} preserved`}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-slate-400">Original Peak Workload</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-rose-400">
                {activeProposal.beforePeakHours.toFixed(1)}h
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                {activeProposal.beforeStudentWeeksOver} overloaded stu-wks
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-slate-400">Proposed Peak Workload</div>
              <div
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  activeProposal.afterPeakHours <= settings.weeklyCapHours
                    ? 'text-[#18B6A4]'
                    : 'text-amber-300'
                }`}
              >
                {activeProposal.afterPeakHours.toFixed(1)}h
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                {activeProposal.afterStudentWeeksOver} overloaded stu-wks
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-slate-400">Peak Workload Reduction</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#20C4E8]">
                {activeProposal.peakReductionPercent > 0
                  ? `−${activeProposal.peakReductionPercent.toFixed(1)}%`
                  : '0.0%'}
              </div>
              <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                {activeProposal.peakReductionHours > 0
                  ? `−${activeProposal.peakReductionHours.toFixed(1)}h peak · −${Math.max(
                      0,
                      activeProposal.beforeTotalExcessHours - activeProposal.afterTotalExcessHours,
                    ).toFixed(1)}h excess`
                  : `−${Math.max(
                      0,
                      activeProposal.beforeStudentWeeksOver - activeProposal.afterStudentWeeksOver,
                    )} overloaded stu-wks`}
              </div>
            </div>
          </div>

          {/* Affected Scope (Subjects, Faculty, Student Groups) */}
          <div className="grid grid-cols-1 gap-4 border-y border-slate-800/70 py-3.5 text-xs md:grid-cols-3">
            <div>
              <div className="text-[11px] font-medium text-slate-400">
                Affected Subjects ({activeProposal.affected.subjects.length})
              </div>
              <p className="mt-1 text-slate-200 leading-relaxed">
                {activeProposal.affected.subjects.length > 0
                  ? activeProposal.affected.subjects
                      .map((s) => (s.name && s.name !== s.code ? `${s.code} (${s.name})` : s.code))
                      .join(', ')
                  : '—'}
              </p>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-400">
                Affected Faculty ({activeProposal.affected.faculty.length})
              </div>
              <p className="mt-1 text-slate-200 leading-relaxed">
                {activeProposal.affected.faculty.length > 0
                  ? activeProposal.affected.faculty.map((f) => f.name).join(', ')
                  : '—'}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                <Users className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Affected Student Groups ({activeProposal.affected.totalAffectedStudents} student
                {activeProposal.affected.totalAffectedStudents === 1 ? '' : 's'})
              </div>
              <p className="mt-1 text-slate-200 leading-relaxed">
                {activeProposal.affected.studentGroups.length > 0
                  ? activeProposal.affected.studentGroups.slice(0, 4).join(' · ') +
                    (activeProposal.affected.studentGroups.length > 4
                      ? ` +${activeProposal.affected.studentGroups.length - 4} more`
                      : '')
                  : activeProposal.affected.totalAffectedStudents > 0
                    ? `${activeProposal.affected.totalAffectedStudents} enrolled students`
                    : '—'}
              </p>
            </div>
          </div>

          {/* Before-and-After Weekly Peak Comparison Visualization */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-300">
                Before vs. After Weekly Peak Workload
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-slate-600/80" aria-hidden="true" />
                  Original
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#18B6A4]" aria-hidden="true" />
                  Improved
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" aria-hidden="true" />
                  Increased (≤ cap)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-rose-400" aria-hidden="true" />
                  Over {settings.weeklyCapHours}h cap
                </span>
              </div>
            </div>

            {activeProposal.weekDeltas.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-[#060d1d] p-4">
                <div className="relative flex h-40 min-w-[540px] items-end gap-1.5 pt-4">
                  {/* Dashed weekly cap line */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-slate-400/50"
                    style={{
                      bottom: `${Math.min(96, (settings.weeklyCapHours / maxWeekBarHours) * 100)}%`,
                    }}
                  >
                    <span className="absolute -top-4 right-0 font-mono text-[10px] tabular-nums text-slate-400">
                      Cap {settings.weeklyCapHours}h
                    </span>
                  </div>

                  {activeProposal.weekDeltas.map((w) => {
                    const beforePct = Math.max(
                      2,
                      Math.min(100, (w.beforePeakHours / maxWeekBarHours) * 100),
                    );
                    const afterPct = Math.max(
                      2,
                      Math.min(100, (w.afterPeakHours / maxWeekBarHours) * 100),
                    );
                    const afterColor =
                      w.afterPeakHours > settings.weeklyCapHours
                        ? 'bg-rose-400'
                        : w.direction === 'improved'
                          ? 'bg-[#18B6A4]'
                          : w.direction === 'increased'
                            ? 'bg-amber-400'
                            : 'bg-[#20C4E8]/70';

                    return (
                      <button
                        key={w.weekIndex}
                        type="button"
                        onClick={() => onSelectWeek(w.weekIndex)}
                        title={`Week ${w.weekIndex}: ${w.beforePeakHours.toFixed(1)}h → ${w.afterPeakHours.toFixed(1)}h (${w.deltaPeakHours >= 0 ? '+' : ''}${w.deltaPeakHours.toFixed(1)}h)`}
                        className="group flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-md px-0.5 hover:bg-slate-800/40 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#20C4E8]"
                      >
                        <div className="flex h-full w-full items-end justify-center gap-0.5">
                          <div
                            className="w-2/5 rounded-t-xs bg-slate-600/75 transition-all"
                            style={{ height: `${beforePct}%` }}
                          />
                          <div
                            className={`w-2/5 rounded-t-xs transition-all ${afterColor}`}
                            style={{ height: `${afterPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] tabular-nums text-slate-400 group-hover:text-slate-100">
                          W{w.weekIndex}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800/80 bg-[#060d1d] px-4 py-3 text-xs text-slate-400">
                Historical Firestore record loaded — overall peak shifted{' '}
                <span className="font-mono tabular-nums text-slate-200">
                  {activeProposal.beforePeakHours.toFixed(1)}h → {activeProposal.afterPeakHours.toFixed(1)}h
                </span>{' '}
                (−{activeProposal.peakReductionPercent.toFixed(1)}%).
              </div>
            )}

            {/* Explicit Improved vs. Increased Weeks Readout */}
            <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <div className="flex items-start gap-2 rounded-lg border border-[#18B6A4]/25 bg-[#18B6A4]/5 px-3 py-2">
                <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-[#18B6A4]" aria-hidden="true" />
                <div>
                  <span className="font-medium text-[#18B6A4]">Weeks Improved: </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-200">
                    {improvedDeltaRows.length > 0
                      ? improvedDeltaRows
                          .map(
                            (w) =>
                              `W${w.weekIndex} (${w.beforePeakHours.toFixed(1)}→${w.afterPeakHours.toFixed(1)}h)`,
                          )
                          .join(', ')
                      : activeProposal.improvedWeeks.length > 0
                        ? activeProposal.improvedWeeks.map((w) => `W${w}`).join(', ')
                        : 'None'}
                  </span>
                </div>
              </div>

              <div
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${
                  increasedDeltaRows.length > 0 || activeProposal.increasedWeeks.length > 0
                    ? 'border-amber-500/30 bg-amber-500/5'
                    : 'border-slate-800 bg-[#081022]'
                }`}
              >
                <TrendingUp
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    increasedDeltaRows.length > 0 || activeProposal.increasedWeeks.length > 0
                      ? 'text-amber-300'
                      : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <span
                    className={`font-medium ${
                      increasedDeltaRows.length > 0 || activeProposal.increasedWeeks.length > 0
                        ? 'text-amber-300'
                        : 'text-slate-400'
                    }`}
                  >
                    Weeks With Increased Load:{' '}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-200">
                    {increasedDeltaRows.length > 0
                      ? increasedDeltaRows
                          .map(
                            (w) =>
                              `W${w.weekIndex} (+${Math.max(0, w.deltaPeakHours).toFixed(1)}h, ${
                                w.afterPeakHours <= settings.weeklyCapHours ? '≤ cap' : 'over cap'
                              })`,
                          )
                          .join(', ')
                      : activeProposal.increasedWeeks.length > 0
                        ? activeProposal.increasedWeeks.map((w) => `W${w}`).join(', ')
                        : 'None — no week increased in peak workload'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Required Comparison Table: Assignment | Subject | Original Date | Proposed Date | Reason */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-300">
              Proposed Assignment Reschedules
            </h3>
            {activeProposal.changes.length === 0 ? (
              <p className="rounded-xl border border-slate-800 bg-[#081022] px-4 py-3 text-xs text-slate-400">
                Legacy audit record — itemized move list unavailable. Summary: {activeProposal.summary}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-[#060d1d]">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#091226] text-[11px] font-medium text-slate-400">
                      <th scope="col" className="px-3.5 py-2.5">Assignment</th>
                      <th scope="col" className="px-3.5 py-2.5">Subject</th>
                      <th scope="col" className="px-3.5 py-2.5">Original Date</th>
                      <th scope="col" className="px-3.5 py-2.5">Proposed Date</th>
                      <th scope="col" className="px-3.5 py-2.5">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {activeProposal.changes.map((ch) => (
                      <tr key={ch.taskId} className="hover:bg-slate-900/50">
                        <td className="px-3.5 py-3 align-top">
                          <div className="font-medium text-slate-100">{ch.taskTitle}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                            {ch.taskId} · {ch.facultyName} · {ch.affectedStudentCount} student
                            {ch.affectedStudentCount === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap">
                          <div className="font-mono text-xs font-medium text-[#20C4E8]">
                            {ch.courseCode}
                          </div>
                          <div className="text-[11px] text-slate-400">{ch.courseName}</div>
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap font-mono tabular-nums text-slate-300">
                          <div>{ch.originalDate}</div>
                          <div className="text-[10px] text-slate-500">
                            {formatShortDate(ch.originalDate)} · W{String(ch.originalWeek).padStart(2, '0')}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap font-mono tabular-nums">
                          <div className="inline-flex items-center gap-1.5 text-[#18B6A4] font-medium">
                            <span>{ch.proposedDate}</span>
                            <span className="text-[10px] text-slate-400">
                              ({formatOffset(ch.offsetDays)})
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {formatShortDate(ch.proposedDate)} · W{String(ch.proposedWeek).padStart(2, '0')}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 align-top text-slate-300 leading-relaxed">
                          {ch.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 3 Explicit Approval Controls */}
          <div className="flex flex-col gap-3 border-t border-slate-800/80 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-slate-400">
              {activeDisplayStatus === 'PENDING_APPROVAL'
                ? activeProposal.isSimulated
                  ? 'Active simulated schedule is unchanged until you confirm Approve Proposal.'
                  : 'Live Firestore deadlines remain unchanged until an HOD confirms atomic approval.'
                : activeDisplayStatus === 'APPROVED'
                  ? 'Terminal decision recorded — approved proposals are immutable and cannot be applied twice.'
                  : activeDisplayStatus === 'REJECTED'
                    ? 'Terminal decision recorded — original schedule was preserved unchanged.'
                    : 'Proposal is stale due to subsequent schedule changes. Re-run Flatten Peaks to generate a valid proposal.'}
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                className="cwr-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
              >
                <Eye className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                View Details
              </button>

              {activeProposal.status === 'PENDING_APPROVAL' && (
                <>
                  <button
                    type="button"
                    disabled={!canRejectNow}
                    onClick={() => {
                      setDialogError(null);
                      setRejectOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Reject Proposal
                  </button>

                  <button
                    type="button"
                    disabled={!canApproveNow}
                    onClick={() => {
                      setDialogError(null);
                      setApproveOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#18B6A4] px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-[#1ecdb8] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Approve Proposal
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* Modal 1: Approve Proposal Confirmation Dialog                        */}
      {/* =================================================================== */}
      {approveOpen && activeProposal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="presentation"
          onClick={() => {
            if (!submitting) setApproveOpen(false);
          }}
        >
          <div
            ref={approveDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="approve-proposal-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-[#0B1429] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="approve-proposal-title"
                  className="flex items-center gap-2 text-base font-semibold text-slate-50"
                >
                  <CheckCircle2 className="h-4.5 w-4.5 text-[#18B6A4]" aria-hidden="true" />
                  Confirm Proposal Approval
                </h3>
                <p className="mt-1 font-mono text-[11px] text-slate-400">
                  {activeProposal.id} ·{' '}
                  {activeProposal.isSimulated
                    ? 'Simulated Approval (Local Sandbox)'
                    : 'Atomic Live Firestore Transaction'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close approval dialog"
                disabled={submitting}
                onClick={() => setApproveOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#060d1d] p-4 text-xs text-slate-200 space-y-2">
              <p>
                Approving this proposal will reschedule{' '}
                <span className="font-mono font-semibold text-slate-50">
                  {activeProposal.moveCount} assignment{activeProposal.moveCount === 1 ? '' : 's'}
                </span>{' '}
                across{' '}
                <span className="font-mono font-semibold text-slate-50">
                  {activeProposal.affected.subjects.length} subject
                  {activeProposal.affected.subjects.length === 1 ? '' : 's'}
                </span>{' '}
                affecting{' '}
                <span className="font-mono font-semibold text-slate-50">
                  {activeProposal.affected.totalAffectedStudents} student
                  {activeProposal.affected.totalAffectedStudents === 1 ? '' : 's'}
                </span>
                .
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] tabular-nums text-slate-300">
                <span>
                  Peak: {activeProposal.beforePeakHours.toFixed(1)}h →{' '}
                  <strong className="text-[#18B6A4]">
                    {activeProposal.afterPeakHours.toFixed(1)}h
                  </strong>{' '}
                  (−{activeProposal.peakReductionPercent.toFixed(1)}%)
                </span>
                <span>
                  Stu-wks over cap: {activeProposal.beforeStudentWeeksOver} →{' '}
                  <strong className="text-[#18B6A4]">
                    {activeProposal.afterStudentWeeksOver}
                  </strong>
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {activeProposal.isSimulated
                  ? 'Changes apply only to your local Simulation Mode schedule. You may undo them later via Undo Flatten.'
                  : 'All deadline updates and the APPROVED audit record commit in a single atomic Firestore transaction. Once approved, this proposal is permanently locked.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="approval-note-input"
                className="block text-xs font-medium text-slate-300"
              >
                Optional approval note ({approveNote.length}/{MAX_DECISION_NOTE_LENGTH})
              </label>
              <textarea
                id="approval-note-input"
                rows={2}
                maxLength={MAX_DECISION_NOTE_LENGTH}
                value={approveNote}
                onChange={(e) => setApproveNote(e.target.value)}
                placeholder="e.g. Reviewed with CS301 and CS302 faculty coordinators."
                className="w-full rounded-xl border border-slate-800 bg-[#060d1d] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#18B6A4] focus:outline-none"
              />
            </div>

            {dialogError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
              >
                {dialogError}
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setApproveOpen(false)}
                className="cwr-btn-secondary rounded-xl px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmApprove()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#18B6A4] px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-[#1ecdb8] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {submitting
                  ? 'Applying…'
                  : activeProposal.isSimulated
                    ? 'Confirm Simulated Approval'
                    : 'Confirm & Update Live Schedule'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* Modal 2: Reject Proposal Dialog (Optional Reason)                    */}
      {/* =================================================================== */}
      {rejectOpen && activeProposal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="presentation"
          onClick={() => {
            if (!submitting) setRejectOpen(false);
          }}
        >
          <div
            ref={rejectDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-proposal-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-[#0B1429] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="reject-proposal-title"
                  className="flex items-center gap-2 text-base font-semibold text-slate-50"
                >
                  <XCircle className="h-4.5 w-4.5 text-rose-400" aria-hidden="true" />
                  Reject Optimization Proposal
                </h3>
                <p className="mt-1 font-mono text-[11px] text-slate-400">
                  {activeProposal.id} · Original schedule will remain completely unchanged
                </p>
              </div>
              <button
                type="button"
                aria-label="Close rejection dialog"
                disabled={submitting}
                onClick={() => setRejectOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs text-slate-300">
              Marking this proposal as <strong className="text-rose-300">Rejected</strong> preserves
              every active assignment deadline as-is and records your decision in the proposal history.
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="rejection-reason-input"
                className="block text-xs font-medium text-slate-300"
              >
                Rejection reason — optional ({rejectReason.length}/{MAX_DECISION_NOTE_LENGTH})
              </label>
              <textarea
                id="rejection-reason-input"
                rows={3}
                maxLength={MAX_DECISION_NOTE_LENGTH}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Lab batch equipment booking requires keeping CS302 deadline in Week 11."
                className="w-full rounded-xl border border-slate-800 bg-[#060d1d] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-rose-400 focus:outline-none"
              />
            </div>

            {dialogError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
              >
                {dialogError}
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setRejectOpen(false)}
                className="cwr-btn-secondary rounded-xl px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmReject()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {submitting ? 'Rejecting…' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* Modal 3: Full Proposal Details Inspection Modal                      */}
      {/* =================================================================== */}
      {detailsOpen && activeProposal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="presentation"
          onClick={() => setDetailsOpen(false)}
        >
          <div
            ref={detailsDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="proposal-details-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0B1429] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-6 py-4">
              <div>
                <h3
                  id="proposal-details-title"
                  className="text-base font-semibold text-slate-50"
                >
                  Proposal Details — {activeProposal.id}
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                  Status: {statusMeta?.label ?? activeProposal.status} · Created{' '}
                  {formatDateTime(activeProposal.createdAtIso)} · Fingerprint{' '}
                  {activeProposal.scheduleFingerprint || 'legacy'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close proposal details"
                onClick={() => setDetailsOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-5 text-xs">
              {/* Audit Metadata */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-[#060d1d] p-4 sm:grid-cols-2">
                <div>
                  <div className="text-[11px] text-slate-400">Mode & Scope</div>
                  <div className="mt-0.5 text-slate-100">
                    {activeProposal.isSimulated
                      ? 'Simulation Mode (Local Sandbox — Not Saved to Firestore)'
                      : 'Live Data Mode (Persisted in Firestore optimization_proposals)'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Generated By</div>
                  <div className="mt-0.5 text-slate-100">
                    {activeProposal.createdByName}{' '}
                    <span className="font-mono text-[10px] text-slate-500">
                      ({activeProposal.createdByUid})
                    </span>
                  </div>
                </div>
                {activeProposal.reviewedAtIso && (
                  <>
                    <div>
                      <div className="text-[11px] text-slate-400">
                        {activeProposal.status === 'APPROVED' ? 'Approved By' : 'Rejected By'}
                      </div>
                      <div className="mt-0.5 text-slate-100">
                        {activeProposal.reviewedByName || 'HOD Coordinator'}{' '}
                        {activeProposal.reviewedByUid && (
                          <span className="font-mono text-[10px] text-slate-500">
                            ({activeProposal.reviewedByUid})
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Decision Timestamp</div>
                      <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                        {formatDateTime(activeProposal.reviewedAtIso)}
                      </div>
                    </div>
                  </>
                )}
                {activeProposal.decisionNote && (
                  <div className="sm:col-span-2">
                    <div className="text-[11px] text-slate-400">
                      {activeProposal.status === 'REJECTED' ? 'Rejection Reason' : 'Approval Note'}
                    </div>
                    <div className="mt-0.5 text-slate-200">{activeProposal.decisionNote}</div>
                  </div>
                )}
              </div>

              {/* Net Changes Breakdown */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-300">
                  Itemized Assignment Changes ({activeProposal.changes.length})
                </h4>
                {activeProposal.changes.map((ch) => (
                  <div
                    key={ch.taskId}
                    className="rounded-xl border border-slate-800 bg-[#060d1d] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-100">
                          {ch.taskTitle}{' '}
                          <span className="font-mono text-[11px] font-normal text-[#20C4E8]">
                            ({ch.courseCode} · {ch.taskId})
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          Faculty: {ch.facultyName} · Impacted: {ch.affectedStudentCount} student
                          {ch.affectedStudentCount === 1 ? '' : 's'}
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                        <span className="text-slate-300">
                          {ch.originalDate} (W{ch.originalWeek})
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                        <span className="font-semibold text-[#18B6A4]">
                          {ch.proposedDate} (W{ch.proposedWeek}, {formatOffset(ch.offsetDays)})
                        </span>
                      </div>
                    </div>
                    <p className="text-slate-300 leading-relaxed">{ch.reason}</p>
                    {ch.affectedGroups.length > 0 && (
                      <div className="text-[11px] text-slate-400">
                        <span className="font-medium text-slate-300">Student groups: </span>
                        {ch.affectedGroups.join(' · ')}
                      </div>
                    )}
                    {ch.constraintsChecked.length > 0 && (
                      <div className="text-[11px] text-[#18B6A4]/90">
                        Verified: {ch.constraintsChecked.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Greedy Step-by-Step Trace (when in-memory engine result is present) */}
              {activeProposal.result && activeProposal.result.moves.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-300">
                    Greedy Optimizer Step Trace ({activeProposal.result.moves.length} step
                    {activeProposal.result.moves.length === 1 ? '' : 's'})
                  </h4>
                  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#060d1d]">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="px-3 py-2 font-medium">Step</th>
                          <th className="px-3 py-2 font-medium">Task</th>
                          <th className="px-3 py-2 font-medium">Shift</th>
                          <th className="px-3 py-2 font-medium">Target Wk Peak</th>
                          <th className="px-3 py-2 font-medium">Stu-wks Over</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                        {activeProposal.result.moves.map((m) => (
                          <tr key={m.step}>
                            <td className="px-3 py-2 text-slate-400">#{m.step}</td>
                            <td className="px-3 py-2 text-slate-100">
                              {m.courseCode} · {m.taskId}
                            </td>
                            <td className="px-3 py-2 text-slate-300">
                              {m.fromDate} → {m.toDate} ({formatOffset(m.offsetDays)})
                            </td>
                            <td className="px-3 py-2 text-[#18B6A4]">
                              W{m.targetWorstWeek}:{' '}
                              {typeof m.originalWeekPeakHours === 'number' &&
                              typeof m.proposedWeekPeakHours === 'number'
                                ? `${m.originalWeekPeakHours.toFixed(1)}h → ${m.proposedWeekPeakHours.toFixed(1)}h`
                                : `${m.metricsAfter.peakWeeklyLoad.toFixed(1)}h peak`}
                            </td>
                            <td className="px-3 py-2 text-slate-200">
                              {m.metricsAfter.studentWeeksOverCap}
                              {m.studentsRelieved > 0 ? ` (−${m.studentsRelieved})` : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Preserved Fixed Milestones */}
              {lockedTasks.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-slate-300">
                    <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    Preserved Fixed Milestones ({lockedTasks.length} Untouched)
                  </h4>
                  <ul className="space-y-1 rounded-xl border border-slate-800 bg-[#060d1d] p-3 text-[11px] text-slate-300">
                    {lockedTasks.map((t) => (
                      <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <span className="font-mono text-slate-400">
                            {courseCodeById.get(t.courseId) ?? t.courseId}
                          </span>{' '}
                          · {t.title}
                        </span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {t.dueDate}
                          {t.lockedReason ? ` (${t.lockedReason})` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-800 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                className="cwr-btn-secondary rounded-xl px-4 py-2 text-xs font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
