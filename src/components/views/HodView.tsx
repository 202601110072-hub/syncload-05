import { Suspense, lazy, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  BarChart3,
  Database,
  GanttChart,
  Grid2x2,
  Layers,
  OctagonAlert,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  OPTIMIZER_CONFIG,
  applyAnalyticsFilters,
  computeAcademicAnalytics,
  computeDeadlineIntelligence,
  extractFilterOptions,
  formatShortDate,
  hasActiveAnalyticsFilters,
} from '../../engine';
import { useRadarStore } from '../../store/useRadarStore';
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber';
import { ErrorBoundary } from '../ErrorBoundary';
import { EmptyRadarState, SkylineViewportSkeleton } from '../ui/StatePrimitives';
import { Heatmap2DView } from './Heatmap2DView';
import { OptimizationApprovalCenter } from './OptimizationApprovalCenter';
import { WorkloadDistributionChart } from './WorkloadDistributionChart';
import { WorkloadTimelineView } from './WorkloadTimelineView';
import {
  AcademicAnalyticsPanel,
  AnalyticsFilterBar,
  DeadlineIntelligencePanel,
} from './LiveAnalyticsAndRiskSection';

const SemesterSkyline3D = lazy(() =>
  import('../scene/SemesterSkyline3D').then((m) => ({
    default: m.SemesterSkyline3D,
  })),
);

const StudentConstellation3D = lazy(() =>
  import('../scene/StudentConstellation3D').then((m) => ({
    default: m.StudentConstellation3D,
  })),
);

export function HodView() {
  const {
    appMode,
    authUser,
    userProfile,
    liveSyncStatus,
    liveBusy,
    datasetMeta,
    unscheduledAssignmentsCount,
    analyticsFilters,
    departmentName,
    termLabel,
    faculty,
    courses,
    students,
    tasks,
    logs,
    report,
    metrics,
    settings,
    simProposals,
    liveProposals,
    activeProposalId,
    liveProposalSaving,
    flattenProposal,
    flattenPreviewMode,
    proposalApplied,
    flattenAnimTrigger,
    lastAppliedUndoTasks,
    hodSceneTab,
    skylineMetricMode,
    viewMode,
    selectedWeekIndex,
    setActiveRole,
    setAppMode,
    setHodSceneTab,
    setSkylineMetricMode,
    setViewMode,
    setSelectedWeekIndex,
    setSelectedStudentModalId,
    setSettingsOpen,
    setAnalyticsFilters,
    resetAnalyticsFilters,
    loadTaskIntoDraft,
    runFlattenPeaks,
    selectProposal,
    approveProposal,
    rejectProposal,
    setFlattenPreviewMode,
    seedLiveStarterSample,
    undoLastFlatten,
    resetDemoData,
  } = useRadarStore();

  const [constellationWeek, setConstellationWeek] = useState<number | 'peak'>(11);
  const [clusterQuery, setClusterQuery] = useState('');
  const [analyticsTab, setAnalyticsTab] = useState<
    'distribution' | 'intelligence' | 'analytics' | 'timeline'
  >('distribution');

  const filterOptions = useMemo(
    () => extractFilterOptions(students, faculty, courses, datasetMeta, settings.totalWeeks),
    [students, faculty, courses, datasetMeta, settings.totalWeeks],
  );
  const filtersActive = hasActiveAnalyticsFilters(analyticsFilters);

  const filteredSlice = useMemo(() => {
    if (!filtersActive) return null;
    return applyAnalyticsFilters(
      students,
      courses,
      tasks,
      logs,
      settings,
      datasetMeta,
      analyticsFilters,
      metrics.tasksMoved,
    );
  }, [
    filtersActive,
    students,
    courses,
    tasks,
    logs,
    settings,
    datasetMeta,
    analyticsFilters,
    metrics.tasksMoved,
  ]);

  const showingProposalAfter =
    !filtersActive && Boolean(flattenProposal?.improved) && flattenPreviewMode === 'after';
  const showingProposalBefore =
    !filtersActive && Boolean(flattenProposal?.improved) && flattenPreviewMode === 'before';

  const activeReport = showingProposalAfter
    ? flattenProposal!.afterReport
    : showingProposalBefore
      ? flattenProposal!.beforeReport
      : filteredSlice?.report ?? report;

  const activeTasks = showingProposalAfter
    ? flattenProposal!.afterTasks
    : showingProposalBefore
      ? flattenProposal!.beforeTasks
      : filteredSlice?.tasks ?? tasks;

  const activeMetrics = showingProposalAfter
    ? flattenProposal!.afterMetrics
    : showingProposalBefore
      ? flattenProposal!.beforeMetrics
      : filteredSlice?.metrics ?? metrics;

  const activeStudents = filteredSlice?.students ?? students;
  const activeCourses = filteredSlice?.courses ?? courses;

  const intelligenceReport = useMemo(
    () => computeDeadlineIntelligence(activeReport, activeTasks, activeCourses, faculty, settings),
    [activeReport, activeTasks, activeCourses, faculty, settings],
  );

  const analyticsSummary = useMemo(
    () =>
      computeAcademicAnalytics(
        activeStudents,
        faculty,
        activeCourses,
        activeTasks,
        activeReport,
        settings,
      ),
    [activeStudents, faculty, activeCourses, activeTasks, activeReport, settings],
  );

  const beforeWeeks = showingProposalAfter
    ? flattenProposal!.beforeReport.weeks
    : null;

  const modeProposals = appMode === 'live' ? liveProposals : simProposals;

  const animPeak = useAnimatedNumber(activeMetrics.peakWeeklyLoad, 1600);
  const animStudentWeeks = useAnimatedNumber(activeMetrics.studentWeeksOverCap, 1600);
  const animUniqueOver = useAnimatedNumber(activeMetrics.studentsOverCapUnique, 1600);
  const animExcess = useAnimatedNumber(activeMetrics.totalExcessHours, 1600);
  const animMoved = useAnimatedNumber(activeMetrics.tasksMoved, 1200);

  const lockedTasks = useMemo(
    () => activeTasks.filter((t) => !t.movable),
    [activeTasks],
  );
  const fixedExamCount = lockedTasks.length;

  const focusWeekIndex = useMemo(() => {
    const hidden = activeReport.weeks.find((w) => w.isHiddenCrunch);
    if (hidden) return hidden.weekIndex;
    return activeMetrics.peakWeekIndex || 1;
  }, [activeReport.weeks, activeMetrics.peakWeekIndex]);

  const excessScaleMax = Math.max(
    200,
    students.length * settings.weeklyCapHours * 0.65,
    flattenProposal?.beforeMetrics.totalExcessHours ?? 0,
    activeMetrics.totalExcessHours,
  );
  const moveBudget = OPTIMIZER_CONFIG.maxMoves;

  const overloadedWeeks = useMemo(
    () =>
      activeReport.weeks
        .filter((w) => w.studentsOverCap > 0)
        .sort(
          (a, b) =>
            b.studentsOverCap - a.studentsOverCap ||
            b.peakStudentHours - a.peakStudentHours,
        ),
    [activeReport.weeks],
  );

  const filteredClusters = useMemo(() => {
    const q = clusterQuery.trim().toLowerCase();
    if (!q) return activeReport.clusters;
    return activeReport.clusters.filter((c) =>
      c.label.toLowerCase().includes(q),
    );
  }, [activeReport.clusters, clusterQuery]);

  const canFlatten =
    metrics.studentWeeksOverCap > 0 ||
    metrics.peakWeeklyLoad > settings.weeklyCapHours;

  const peakRatioPct = Math.min(
    100,
    Math.round((activeMetrics.peakWeeklyLoad / Math.max(1, settings.weeklyCapHours * 1.5)) * 100),
  );
  const uniqueRatioPct = Math.min(
    100,
    Math.round((activeMetrics.studentsOverCapUnique / Math.max(1, students.length)) * 100),
  );
  const capMarkerPct = Math.round((1 / 1.5) * 100);

  const sceneSubtitle =
    hodSceneTab === 'constellation'
      ? `Elective tracks at ${constellationWeek === 'peak' ? 'semester peak' : `Week ${constellationWeek}`} · Click any student node for their 16-week load curve`
      : skylineMetricMode === 'peak'
        ? 'Peak individual student load per week · Exposes hidden elective overlaps masked by cohort averages'
        : skylineMetricMode === 'average'
          ? 'Cohort batch average per week · Notice how Week 11 looks calm while 12 elective students exceed cap'
          : 'Total students crossing the weekly cap per week · Click any tower to open deadline drilldown';

  if (appMode === 'live' && (!authUser || !userProfile)) {
    return (
      <div className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-8 text-center space-y-4">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
          <Database className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight text-slate-50">
            Live Data Mode Requires Authentication
          </h1>
          <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-400">
            Use <strong className="text-slate-200">Sign In with Google</strong> in the bar above to access
            role-protected Firestore tables. Live queries are never exposed publicly. Need to explore
            without signing in? Switch back to Simulation Mode anytime.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => setAppMode('simulation')}
            className="rounded-xl border border-slate-700 bg-[#0b152a] px-4 py-2 text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:text-white"
          >
            Return to Simulation Mode
          </button>
        </div>
      </div>
    );
  }

  if (appMode === 'live' && liveSyncStatus === 'synced' && students.length === 0 && tasks.length === 0) {
    const isHod = userProfile?.role === 'hod';
    return (
      <div className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-8 text-center space-y-4">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-300">
          <Database className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight text-slate-50">
            Live Database Is Connected &amp; Empty
          </h1>
          <p className="mx-auto max-w-xl text-xs leading-relaxed text-slate-400">
            Zero records were returned for your role (<span className="font-mono text-cyan-300">{userProfile?.role}</span>).
            {isHod
              ? ' Upload your 7 academic CSV tables or load the compact 10-document synthetic starter sample to verify live analytics.'
              : ' Ask an HOD administrator to import academic datasets or link your faculty/student code.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => setActiveRole('data')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Open Multi-Table CSV Importer
          </button>
          {isHod && (
            <button
              type="button"
              disabled={liveBusy}
              onClick={() => void seedLiveStarterSample()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-400/20 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {liveBusy ? 'Loading starter…' : 'Load Starter Sample (10 docs)'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Confident Editorial Header & Precision Toolbar */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-400">
            {departmentName}
            <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
            {termLabel}
            <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">{activeStudents.length}</span> students
            <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">{activeTasks.length}</span> scheduled deadlines
            {unscheduledAssignmentsCount > 0 && (
              <>
                <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-amber-300">
                  {unscheduledAssignmentsCount} unscheduled
                </span>
              </>
            )}
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-slate-50 sm:text-[2.15rem] sm:leading-[1.12]">
            Department Workload Overview
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Scene Tabs */}
          <div
            className="flex items-center gap-0.5 rounded-xl border border-slate-800/80 bg-[#0D162C] p-1"
            role="tablist"
            aria-label="HOD workload visualization"
          >
            <button
              type="button"
              role="tab"
              aria-selected={hodSceneTab === 'skyline'}
              onClick={() => setHodSceneTab('skyline')}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                hodSceneTab === 'skyline'
                  ? 'bg-[#13203b] text-slate-50 shadow-[inset_0_1px_0_rgba(248,250,252,0.08)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Semester Skyline
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={hodSceneTab === 'constellation'}
              onClick={() => setHodSceneTab('constellation')}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                hodSceneTab === 'constellation'
                  ? 'bg-[#13203b] text-slate-50 shadow-[inset_0_1px_0_rgba(248,250,252,0.08)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Student Constellation
            </button>
          </div>

          {/* 3D / 2D Toggle */}
          <div
            className="flex items-center gap-0.5 rounded-xl border border-slate-800/80 bg-[#070e20] p-1"
            role="group"
            aria-label="Render mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                viewMode === '3d'
                  ? 'bg-[#13203b] text-slate-50 shadow-[inset_0_1px_0_rgba(248,250,252,0.08)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                viewMode === '2d'
                  ? 'bg-[#13203b] text-slate-50 shadow-[inset_0_1px_0_rgba(248,250,252,0.08)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Grid2x2 className="h-3.5 w-3.5" aria-hidden="true" />
              2D Heatmap
            </button>
          </div>

          {/* Quick Caps Modal */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="cwr-btn-secondary inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium"
            aria-label="Open workload cap settings"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Caps
          </button>

          {lastAppliedUndoTasks && (
            <button
              type="button"
              onClick={undoLastFlatten}
              className="cwr-btn-secondary inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium"
            >
              <Undo2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Undo Flatten
            </button>
          )}

          {/* Signature Primary CTA: Flatten Peaks (always generates a Pending Approval proposal) */}
          <button
            type="button"
            onClick={() => {
              setHodSceneTab('skyline');
              runFlattenPeaks();
            }}
            disabled={liveBusy || liveProposalSaving || (!canFlatten && tasks.length === 0)}
            className="cwr-btn-primary inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4.5 py-2 text-xs font-semibold tracking-[-0.01em] disabled:opacity-40"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
            Flatten Peaks
          </button>
        </div>
      </div>

      {/* Dominant Focal Anchor: Signature 3D Visualization */}
      <section aria-label="Semester visualization stage" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-slate-400">
          <span>{sceneSubtitle}</span>
          <span className="font-mono text-[11px] tabular-nums text-slate-500">
            Weekly cap {settings.weeklyCapHours}h · Daily cap {settings.dailyCapHours}h · Window ±{settings.moveWindowDays}d
          </span>
        </div>

        <ErrorBoundary
          title="3D viewport encountered an error"
          onReset={() => setViewMode('2d')}
        >
          {viewMode === '3d' ? (
            <Suspense
              fallback={
                <div className="relative h-[440px] w-full overflow-hidden rounded-2xl border border-slate-800/80 bg-[#020617] sm:h-[520px]">
                  <SkylineViewportSkeleton
                    label={
                      hodSceneTab === 'skyline'
                        ? 'Loading 3D Semester Skyline...'
                        : 'Loading 3D Student Constellation...'
                    }
                  />
                </div>
              }
            >
              {hodSceneTab === 'skyline' ? (
                <SemesterSkyline3D
                  weeks={activeReport.weeks}
                  beforeWeeks={beforeWeeks}
                  weeklyCapHours={settings.weeklyCapHours}
                  studentCount={students.length}
                  metricMode={skylineMetricMode}
                  selectedWeekIndex={selectedWeekIndex}
                  animTrigger={flattenAnimTrigger}
                  onSelectWeek={(wk) => setSelectedWeekIndex(wk)}
                  onMetricModeChange={setSkylineMetricMode}
                  onFallbackTo2D={() => setViewMode('2d')}
                />
              ) : (
                <StudentConstellation3D
                  students={activeReport.studentList}
                  clusters={activeReport.clusters}
                  weeklyCapHours={settings.weeklyCapHours}
                  totalWeeks={settings.totalWeeks}
                  selectedWeekFilter={constellationWeek}
                  onChangeWeekFilter={setConstellationWeek}
                  onSelectStudent={(id) => setSelectedStudentModalId(id)}
                  onFallbackTo2D={() => setViewMode('2d')}
                />
              )}
            </Suspense>
          ) : (
            <Heatmap2DView
              mode={hodSceneTab}
              weeks={activeReport.weeks}
              beforeWeeks={beforeWeeks}
              clusters={activeReport.clusters}
              students={activeReport.studentList}
              weeklyCapHours={settings.weeklyCapHours}
              metricMode={skylineMetricMode}
              selectedWeekIndex={selectedWeekIndex}
              onMetricModeChange={setSkylineMetricMode}
              onSelectWeek={(wk) => setSelectedWeekIndex(wk)}
              onSelectStudent={(id) => setSelectedStudentModalId(id)}
            />
          )}
        </ErrorBoundary>
      </section>

      {/* 4 Precision Headline Metric Cards */}
      <section
        aria-label="Headline workload impact metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {/* Card 1: Peak Weekly Load */}
        <div
          className={`rounded-2xl p-5 transition-all duration-300 ${
            activeMetrics.peakWeeklyLoad > settings.weeklyCapHours
              ? 'cwr-card-danger-glow'
              : 'cwr-card-safe-glow'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Peak Weekly Load</span>
            <span className="font-mono text-[11px] text-slate-500">
              W{String(activeMetrics.peakWeekIndex).padStart(2, '0')}
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span
              className={`font-mono text-[1.9rem] font-semibold leading-none tracking-[-0.03em] tabular-nums ${
                activeMetrics.peakWeeklyLoad > settings.weeklyCapHours
                  ? 'text-rose-400'
                  : 'text-emerald-400'
              }`}
            >
              {animPeak.toFixed(1)}
              <span className="ml-0.5 text-base font-medium text-slate-400">h</span>
            </span>
            {showingProposalAfter && flattenProposal && (
              <span className="font-mono text-xs tabular-nums text-slate-400">
                from{' '}
                <span className="line-through text-slate-500">
                  {flattenProposal.beforeMetrics.peakWeeklyLoad.toFixed(1)}h
                </span>
              </span>
            )}
          </div>
          <div className="relative mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                activeMetrics.peakWeeklyLoad > settings.weeklyCapHours
                  ? 'bg-gradient-to-r from-rose-500 to-rose-400'
                  : 'bg-gradient-to-r from-emerald-600 to-emerald-400'
              }`}
              style={{ width: `${peakRatioPct}%` }}
            />
            <span
              aria-hidden="true"
              className="absolute top-0 bottom-0 w-px bg-slate-200/70"
              style={{ left: `${capMarkerPct}%` }}
            />
          </div>
          <p className="mt-2.5 text-[11px] text-slate-400">
            {activeMetrics.peakWeeklyLoad > settings.weeklyCapHours
              ? `+${(activeMetrics.peakWeeklyLoad - settings.weeklyCapHours).toFixed(1)}h above ${settings.weeklyCapHours}h weekly cap`
              : `${(settings.weeklyCapHours - activeMetrics.peakWeeklyLoad).toFixed(1)}h headroom below cap`}
          </p>
        </div>

        {/* Card 2: Students Over Cap */}
        <div
          className={`rounded-2xl p-5 transition-all duration-300 ${
            activeMetrics.studentsOverCapUnique > 0
              ? 'cwr-card-danger-glow'
              : 'cwr-card-safe-glow'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Students Over Cap</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              of {students.length}
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span
              className={`font-mono text-[1.9rem] font-semibold leading-none tracking-[-0.03em] tabular-nums ${
                activeMetrics.studentsOverCapUnique > 0
                  ? 'text-rose-400'
                  : 'text-emerald-400'
              }`}
            >
              {Math.round(animUniqueOver)}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              unique
            </span>
          </div>
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                activeMetrics.studentsOverCapUnique > 0
                  ? 'bg-gradient-to-r from-rose-500 to-rose-400'
                  : 'bg-emerald-500/40'
              }`}
              style={{ width: `${Math.max(activeMetrics.studentsOverCapUnique > 0 ? 6 : 0, uniqueRatioPct)}%` }}
            />
          </div>
          <p className="mt-2.5 font-mono text-[11px] tabular-nums text-slate-400">
            {Math.round(animStudentWeeks)} student-weeks
            {showingProposalAfter && flattenProposal
              ? ` (was ${flattenProposal.beforeMetrics.studentWeeksOverCap})`
              : ''}
          </p>
        </div>

        {/* Card 3: Total Excess Hours */}
        <div className="cwr-card rounded-2xl p-5 transition-all duration-300">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Total Excess Hours</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              {activeMetrics.crunchWeeksCount} wk{activeMetrics.crunchWeeksCount === 1 ? '' : 's'}
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span
              className={`font-mono text-[1.9rem] font-semibold leading-none tracking-[-0.03em] tabular-nums ${
                activeMetrics.totalExcessHours > 0
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            >
              {animExcess.toFixed(1)}
              <span className="ml-0.5 text-base font-medium text-slate-400">h</span>
            </span>
            {showingProposalAfter && flattenProposal && (
              <span className="font-mono text-xs tabular-nums text-slate-500 line-through">
                {flattenProposal.beforeMetrics.totalExcessHours.toFixed(1)}h
              </span>
            )}
          </div>
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                activeMetrics.totalExcessHours > 0
                  ? 'bg-gradient-to-r from-amber-500 to-amber-400'
                  : 'bg-emerald-500/40'
              }`}
              style={{
                width: `${
                  activeMetrics.totalExcessHours > 0
                    ? Math.min(100, Math.max(8, (activeMetrics.totalExcessHours / excessScaleMax) * 100))
                    : 0
                }%`,
              }}
            />
          </div>
          <p className="mt-2.5 text-[11px] text-slate-400">
            {activeMetrics.hiddenOverloadedStudentsCount > 0 ? (
              <span className="text-rose-300">
                {activeMetrics.hiddenOverloadedStudentsCount} hidden elective-only students
              </span>
            ) : (
              'Zero hidden elective overloads'
            )}
          </p>
        </div>

        {/* Card 4: Tasks Shifted */}
        <div className="cwr-card rounded-2xl p-5 transition-all duration-300">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Tasks Shifted</span>
            <span className="font-mono text-[11px] text-slate-500">
              ±{settings.moveWindowDays}d max
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span className="font-mono text-[1.9rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-cyan-400">
              {Math.round(animMoved)}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              / {moveBudget} budget
            </span>
          </div>
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-cyan-300 transition-all duration-500"
              style={{ width: `${Math.min(100, (activeMetrics.tasksMoved / Math.max(1, moveBudget)) * 100)}%` }}
            />
          </div>
          <p className="mt-2.5 text-[11px] text-slate-400">
            {fixedExamCount} fixed milestone{fixedExamCount === 1 ? '' : 's'} locked
          </p>
        </div>
      </section>

      {/* Formal HOD Review Dashboard: Optimization Approval Center */}
      <OptimizationApprovalCenter
        appMode={appMode}
        proposals={modeProposals}
        activeProposalId={activeProposalId}
        unimprovedResult={flattenProposal && !flattenProposal.improved ? flattenProposal : null}
        previewMode={flattenPreviewMode}
        tasks={tasks}
        students={students}
        courses={courses}
        logs={logs}
        settings={settings}
        lockedTasks={lockedTasks}
        canFlatten={canFlatten}
        actorUid={appMode === 'live' ? authUser?.uid ?? '' : 'sim-hod'}
        actorName={
          appMode === 'live'
            ? userProfile?.displayName || authUser?.displayName || 'HOD Coordinator'
            : 'Simulated HOD (Local)'
        }
        actorRole={userProfile?.role ?? null}
        actorEmailVerified={Boolean(authUser?.emailVerified)}
        liveBusy={liveBusy}
        liveProposalSaving={liveProposalSaving}
        onGenerateProposal={() => {
          setHodSceneTab('skyline');
          runFlattenPeaks();
        }}
        onSelectProposal={selectProposal}
        onChangePreviewMode={(mode) => setFlattenPreviewMode(mode)}
        onApproveProposal={approveProposal}
        onRejectProposal={rejectProposal}
        onSelectWeek={(wk) => setSelectedWeekIndex(wk)}
      />

      {/* Multi-Facet Academic Filters */}
      <AnalyticsFilterBar
        filters={analyticsFilters}
        options={filterOptions}
        onChange={setAnalyticsFilters}
        onReset={resetAnalyticsFilters}
        filteredStudentsCount={activeStudents.length}
        totalStudentsCount={students.length}
        filteredTasksCount={activeTasks.length}
        totalTasksCount={tasks.length}
      />

      {/* Balanced 2-Column Analytical Tables */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        {/* Left: Overloaded Weeks */}
        <section className="cwr-card flex flex-col rounded-2xl p-6">
          <div className="flex items-start justify-between gap-3 border-b border-slate-800/75 pb-4">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-slate-50">
                Overloaded Weeks
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Select any row to inspect contributing tasks and students.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {overloadedWeeks.length} / {activeReport.weeks.length}
            </span>
          </div>

          {overloadedWeeks.length === 0 ? (
            <EmptyRadarState
              tone="emerald"
              title={`All weeks within the ${settings.weeklyCapHours}h cap`}
              description={`Every one of the ${students.length} students across all ${activeReport.clusters.length} elective combinations is balanced below threshold.`}
            />
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800/70 text-[11px] text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Week</th>
                    <th className="px-2.5 py-2.5 text-right font-medium">Batch Avg</th>
                    <th className="px-2.5 py-2.5 text-right font-medium">Peak</th>
                    <th className="px-2.5 py-2.5 text-right font-medium">Over Cap</th>
                    <th className="py-2.5 pl-3 font-medium">Classification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/55">
                  {overloadedWeeks.map((w) => {
                    const barW = Math.min(
                      100,
                      (w.peakStudentHours / Math.max(1, settings.weeklyCapHours * 1.55)) * 100,
                    );
                    return (
                      <tr
                        key={w.weekIndex}
                        onClick={() => setSelectedWeekIndex(w.weekIndex)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedWeekIndex(w.weekIndex);
                          }
                        }}
                        tabIndex={0}
                        className="group cursor-pointer transition-colors duration-150 hover:bg-slate-800/35"
                      >
                        <td className="py-3.5 pr-3">
                          <div className="font-mono font-semibold text-slate-100 group-hover:text-cyan-300">
                            W{String(w.weekIndex).padStart(2, '0')}
                            <span className="ml-2 font-sans text-[11px] font-normal text-slate-400">
                              {formatShortDate(w.startDate)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 w-24 overflow-hidden rounded-full bg-slate-900">
                            <div
                              className="h-full rounded-full bg-rose-500/80"
                              style={{ width: `${barW}%` }}
                            />
                          </div>
                        </td>
                        <td
                          className={`px-2.5 py-3.5 text-right font-mono tabular-nums ${
                            w.isHiddenCrunch ? 'text-emerald-400' : 'text-slate-300'
                          }`}
                        >
                          {w.batchAvgHours.toFixed(1)}h
                        </td>
                        <td className="px-2.5 py-3.5 text-right font-mono font-semibold tabular-nums text-rose-400">
                          {w.peakStudentHours.toFixed(1)}h
                        </td>
                        <td className="px-2.5 py-3.5 text-right font-mono font-semibold tabular-nums text-rose-300">
                          {w.studentsOverCap}
                        </td>
                        <td className="py-3.5 pl-3 text-slate-300">
                          {w.isHiddenCrunch ? (
                            <span className="inline-flex items-center gap-1.5 font-medium text-rose-300">
                              <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              Hidden elective spike
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-slate-300">
                              <OctagonAlert className="h-3.5 w-3.5 shrink-0 text-rose-400/80" aria-hidden="true" />
                              Cohort overload
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-4 text-[11px] text-slate-400">
            <span>Compare Peak Student vs Batch Avg inside the skyline dock.</span>
            <button
              type="button"
              onClick={() => resetDemoData()}
              className="inline-flex items-center gap-1.5 font-medium text-slate-300 transition-colors hover:text-cyan-300"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset demo data
            </button>
          </div>
        </section>

        {/* Right: Elective Combination Risk Table */}
        <section className="cwr-card flex flex-col rounded-2xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/75 pb-4">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-slate-50">
                Elective Combinations
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Batch averages conceal overlapping elective tracks.
              </p>
            </div>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={clusterQuery}
                onChange={(e) => setClusterQuery(e.target.value)}
                placeholder="Filter tracks..."
                aria-label="Filter elective combinations"
                className="cwr-input w-44 rounded-xl py-1.5 pr-3 pl-8 text-xs placeholder:text-slate-500"
              />
            </div>
          </div>

          {filteredClusters.length === 0 ? (
            <EmptyRadarState
              compact
              tone="neutral"
              title="No matching elective tracks"
              description={`No elective pairing matched "${clusterQuery}".`}
              action={
                <button
                  type="button"
                  onClick={() => setClusterQuery('')}
                  className="cwr-btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium"
                >
                  Clear filter
                </button>
              }
            />
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800/70 text-[11px] text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Pairing</th>
                    <th className="px-2 py-2.5 text-right font-medium">Size</th>
                    <th className="px-2 py-2.5 text-right font-medium">
                      Wk {focusWeekIndex}
                    </th>
                    <th className="px-2 py-2.5 text-right font-medium">Peak</th>
                    <th className="py-2.5 pl-2 text-right font-medium">Over Cap</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/55">
                  {filteredClusters.map((cl) => {
                    let focusWeekPeak = 0;
                    for (const sid of cl.studentIds) {
                      const hrs =
                        activeReport.students[sid]?.weeks[focusWeekIndex - 1]?.hours ?? 0;
                      if (hrs > focusWeekPeak) focusWeekPeak = hrs;
                    }
                    return (
                      <tr
                        key={cl.comboKey}
                        onClick={() => {
                          if (cl.studentIds[0]) {
                            setSelectedStudentModalId(cl.studentIds[0]);
                          }
                        }}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && cl.studentIds[0]) {
                            e.preventDefault();
                            setSelectedStudentModalId(cl.studentIds[0]);
                          }
                        }}
                        tabIndex={0}
                        className="group cursor-pointer transition-colors duration-150 hover:bg-slate-800/35"
                      >
                        <td className="py-2.5 pr-3 text-slate-200">
                          <div className="flex items-center gap-2">
                            {cl.isHiddenRiskGroup && (
                              <OctagonAlert
                                className="h-3.5 w-3.5 shrink-0 text-rose-400"
                                aria-label="Hidden overloaded group"
                              />
                            )}
                            <span className="font-medium group-hover:text-cyan-300">
                              {cl.label}
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-400">
                          {cl.studentCount}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-right font-mono tabular-nums ${
                            focusWeekPeak > settings.weeklyCapHours
                              ? 'font-semibold text-rose-400'
                              : 'text-slate-300'
                          }`}
                        >
                          {focusWeekPeak.toFixed(1)}h
                        </td>
                        <td
                          className={`px-2 py-2.5 text-right font-mono tabular-nums ${
                            cl.maxWeeklyHours > settings.weeklyCapHours
                              ? 'text-rose-300'
                              : 'text-emerald-400'
                          }`}
                        >
                          {cl.maxWeeklyHours.toFixed(1)}h
                        </td>
                        <td
                          className={`py-2.5 pl-2 text-right font-mono tabular-nums ${
                            cl.overloadedStudentCount > 0
                              ? 'font-semibold text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {cl.overloadedStudentCount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Analytical Deep-Dive: Cohort Spread, 4-Tier Deadline Intelligence, Academic Analytics & Timeline */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-800/80 bg-[#070e20] p-1"
            role="tablist"
            aria-label="Analytical deep-dive views"
          >
            <button
              type="button"
              role="tab"
              aria-selected={analyticsTab === 'distribution'}
              onClick={() => setAnalyticsTab('distribution')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                analyticsTab === 'distribution'
                  ? 'bg-[#13203b] text-slate-50 shadow-[inset_0_1px_0_rgba(248,250,252,0.08)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Cohort Spread
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={analyticsTab === 'intelligence'}
              onClick={() => setAnalyticsTab('intelligence')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                analyticsTab === 'intelligence'
                  ? 'bg-[#13203b] text-slate-50 shadow-[inset_0_1px_0_rgba(248,250,252,0.08)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Deadline Intelligence
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={analyticsTab === 'analytics'}
              onClick={() => setAnalyticsTab('analytics')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                analyticsTab === 'analytics'
                  ? 'bg-[#13203b] text-slate-50 shadow-[inset_0_1px_0_rgba(248,250,252,0.08)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Activity className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Analytics &amp; Faculty
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={analyticsTab === 'timeline'}
              onClick={() => setAnalyticsTab('timeline')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                analyticsTab === 'timeline'
                  ? 'bg-[#13203b] text-slate-50 shadow-[inset_0_1px_0_rgba(248,250,252,0.08)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <GanttChart className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Lead-Up Timeline ({activeTasks.length})
            </button>
          </div>
          <span className="text-[11px] text-slate-500">
            Click any week or deadline bar to open full drilldown
          </span>
        </div>

        {analyticsTab === 'distribution' && (
          <WorkloadDistributionChart
            weeks={activeReport.weeks}
            beforeWeeks={beforeWeeks}
            weeklyCapHours={settings.weeklyCapHours}
            selectedWeekIndex={selectedWeekIndex}
            onSelectWeek={(wk) => setSelectedWeekIndex(wk)}
          />
        )}
        {analyticsTab === 'intelligence' && (
          <div className="cwr-card rounded-2xl p-6">
            <DeadlineIntelligencePanel
              intelligence={intelligenceReport}
              weeklyCapHours={settings.weeklyCapHours}
              onInspectWeek={(wk) => setSelectedWeekIndex(wk)}
            />
          </div>
        )}
        {analyticsTab === 'analytics' && (
          <div className="cwr-card rounded-2xl p-6">
            <AcademicAnalyticsPanel
              analytics={analyticsSummary}
              onInspectWeek={(wk) => setSelectedWeekIndex(wk)}
            />
          </div>
        )}
        {analyticsTab === 'timeline' && (
          <WorkloadTimelineView
            tasks={activeTasks}
            courses={activeCourses}
            report={activeReport}
            settings={settings}
            onSelectWeek={(wk) => setSelectedWeekIndex(wk)}
            onEditTask={(task) => loadTaskIntoDraft(task)}
          />
        )}
      </div>
    </div>
  );
}
