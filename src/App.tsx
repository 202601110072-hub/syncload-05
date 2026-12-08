import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Menu,
  Play,
  X,
} from 'lucide-react';
import type { Role } from './engine';
import { auth, formatFriendlyDbError, isFirebaseConfigured, testConnection } from './lib/firebase';
import { ensureUserProfile } from './lib/liveDb';
import { getActiveScheduleView, useRadarStore } from './store/useRadarStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ModeAndAuthBar } from './components/ModeAndAuthBar';
import { HodView } from './components/views/HodView';
import { FacultyView } from './components/views/FacultyView';
import { StudentView } from './components/views/StudentView';
import { DataCsvView } from './components/views/DataCsvView';
import { WeekDrilldownDrawer } from './components/views/WeekDrilldownDrawer';
import { StudentCurveModal } from './components/views/StudentCurveModal';
import { SettingsModal } from './components/views/SettingsModal';
import { GuidedDemoOverlay } from './components/GuidedDemoOverlay';
import { SyncLoadLogo } from './components/SyncLoadLogo';
import { AboutBrandModal } from './components/AboutBrandModal';
import { BRAND } from './config/brand';

const NAV_ITEMS: { id: Role; label: string }[] = [
  { id: 'hod', label: 'HOD Overview' },
  { id: 'faculty', label: 'Faculty' },
  { id: 'student', label: 'Student' },
  { id: 'data', label: 'Data & CSV' },
];

export default function App() {
  const {
    appMode,
    activeRole,
    report,
    tasks,
    flattenProposal,
    flattenPreviewMode,
    proposalApplied,
    courses,
    students,
    settings,
    selectedWeekIndex,
    selectedStudentModalId,
    demoActive,
    toast,
    setActiveRole,
    setSelectedWeekIndex,
    setSelectedStudentModalId,
    setActiveStudentId,
    loadTaskIntoDraft,
    startGuidedDemo,
    stopGuidedDemo,
    resetDemoData,
    setAuthState,
    setLiveConnectivity,
    showToast,
    clearToast,
  } = useRadarStore();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLiveConnectivity('offline');
      setAuthState(null, null, true);
      return;
    }
    let active = true;
    void testConnection().then((status) => {
      if (active) setLiveConnectivity(status);
    });
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        setAuthState(null, null, true);
        return;
      }
      const summary = {
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        emailVerified: fbUser.emailVerified,
      };
      void ensureUserProfile(fbUser)
        .then((profile) => {
          if (active) setAuthState(summary, profile, true);
        })
        .catch((err) => {
          if (!active) return;
          setAuthState(summary, null, true);
          showToast(formatFriendlyDbError(err), 'warning');
        });
    });
    return () => {
      active = false;
      unsub();
    };
  }, [setAuthState, setLiveConnectivity, showToast]);

  const activeView = getActiveScheduleView({
    activeRole,
    report,
    tasks,
    flattenProposal,
    flattenPreviewMode,
    proposalApplied,
  });

  const selectedStudentSummary = selectedStudentModalId
    ? activeView.report.students[selectedStudentModalId] ?? null
    : null;
  const selectedRawStudent = selectedStudentModalId
    ? students.find((s) => s.id === selectedStudentModalId) ?? null
    : null;

  return (
    <div className="flex min-h-screen flex-col text-slate-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-cyan-400 focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-slate-950"
      >
        Skip to main content
      </a>

      {/* Refined Sticky 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/75 bg-[#070D1D]/95">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveRole('hod')}
            aria-label={`${BRAND.name} — ${BRAND.subtitle}`}
            className="group inline-flex shrink-0 items-center whitespace-nowrap rounded-lg py-1 text-left transition-opacity duration-200 hover:opacity-90"
          >
            <SyncLoadLogo variant="compact" surface="dark" size="md" />
          </button>

          {/* Zone 2: Clean Native Role Switcher */}
          <nav
            aria-label="Primary role navigation"
            className="hidden items-center gap-1 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeRole === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveRole(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors duration-200 ${
                    active
                      ? 'text-slate-50'
                      : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 -bottom-[13px] h-[2px] rounded-full bg-[#20C4E8]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => (demoActive ? stopGuidedDemo() : startGuidedDemo())}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition-colors duration-200 ${
                demoActive
                  ? 'border border-[#20C4E8]/55 bg-[#20C4E8]/12 text-[#20C4E8] hover:bg-[#20C4E8]/20'
                  : 'cwr-btn-secondary hover:border-[#20C4E8]/50 hover:text-white'
              }`}
            >
              <Play className="h-3.5 w-3.5 text-[#20C4E8]" aria-hidden="true" />
              {demoActive ? 'Stop Demo' : 'Guided Demo'}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800/80 text-slate-300 transition-colors hover:bg-slate-800/70 hover:text-white md:hidden"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile role drawer */}
        {mobileNavOpen && (
          <nav
            aria-label="Mobile role navigation"
            className="border-t border-slate-800/75 bg-[#091124] px-4 py-3 md:hidden"
          >
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const active = activeRole === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveRole(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`min-h-[44px] rounded-xl px-3 py-2.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#20C4E8] font-semibold text-[#101B35]'
                        : 'border border-slate-800/80 bg-[#101B35] text-slate-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main
        id="main-content"
        className={`mx-auto w-full max-w-[1380px] flex-1 px-4 pt-6 sm:px-6 lg:px-8 ${
          demoActive ? 'pb-44' : 'pb-16'
        }`}
      >
        <ModeAndAuthBar />
        <ErrorBoundary title="Workspace error" onReset={() => resetDemoData()}>
          <div key={`${appMode}-${activeRole}`} className="cwr-enter">
            {activeRole === 'hod' && <HodView />}
            {activeRole === 'faculty' && <FacultyView />}
            {activeRole === 'student' && <StudentView />}
            {activeRole === 'data' && <DataCsvView />}
          </div>
        </ErrorBoundary>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-800/65 py-6 text-xs text-slate-400">
        <div className="mx-auto flex max-w-[1380px] flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <SyncLoadLogo variant="compact" surface="dark" size="sm" />
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-300">{BRAND.tagline}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              {appMode === 'live'
                ? `${BRAND.subtitle} · Live Data Mode (Firebase Firestore + Google Sign-In RBAC) · Advisory scheduling tool`
                : `${BRAND.subtitle} · Simulation Mode (deterministic synthetic dataset, local browser storage)`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-slate-400">
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              About {BRAND.name}
            </button>
            <button
              type="button"
              onClick={() => setActiveRole('data')}
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              Import &amp; Settings
            </button>
            <button
              type="button"
              onClick={() => resetDemoData()}
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              Reset Simulation
            </button>
          </div>
        </div>
      </footer>

      {/* Interactive Drawers & Modals */}
      <WeekDrilldownDrawer
        weekIndex={selectedWeekIndex}
        report={activeView.report}
        tasks={activeView.tasks}
        courses={courses}
        weeklyCapHours={settings.weeklyCapHours}
        previewBanner={activeView.previewBanner}
        onClose={() => setSelectedWeekIndex(null)}
        onEditTask={(task) => loadTaskIntoDraft(task)}
        onSelectStudent={(sid) => setSelectedStudentModalId(sid)}
      />

      <StudentCurveModal
        studentSummary={selectedStudentSummary}
        rawStudent={selectedRawStudent}
        courses={courses}
        weeklyCapHours={settings.weeklyCapHours}
        dailyCapHours={settings.dailyCapHours}
        previewBanner={activeView.previewBanner}
        onClose={() => setSelectedStudentModalId(null)}
        onOpenStudentView={(sid) => {
          setActiveStudentId(sid);
          setActiveRole('student');
        }}
      />

      <SettingsModal />

      <AboutBrandModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      {/* 90-second Guided Demo overlay */}
      <GuidedDemoOverlay />

      {/* Refined Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`cwr-enter fixed right-5 z-50 flex max-w-sm items-start gap-3 rounded-2xl border px-4 py-3.5 text-xs shadow-2xl shadow-black/80 ${
            demoActive ? 'bottom-40' : 'bottom-5'
          } ${
            toast.tone === 'success'
              ? 'border-[#18B6A4]/45 bg-[#082221] text-teal-50'
              : toast.tone === 'warning'
                ? 'border-amber-500/40 bg-[#1a1305] text-amber-100'
                : 'border-slate-700/80 bg-[#101B35] text-slate-100'
          }`}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#18B6A4]" aria-hidden="true" />
          ) : toast.tone === 'warning' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#20C4E8]" aria-hidden="true" />
          )}
          <span className="flex-1 leading-relaxed">{toast.text}</span>
          <button
            type="button"
            onClick={clearToast}
            className="rounded-md p-0.5 text-slate-400 transition-colors hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
