import { useState } from 'react';
import {
  AlertTriangle,
  Database,
  FlaskConical,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { formatFriendlyDbError, isFirebaseConfigured } from '../lib/firebase';
import { signInWithGoogle, signOutUser } from '../lib/liveDb';
import { useRadarStore } from '../store/useRadarStore';

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return 'Synced';
  }
}

function roleDisplayLabel(role: 'hod' | 'faculty' | 'student'): string {
  if (role === 'hod') return 'HOD Admin';
  if (role === 'faculty') return 'Faculty';
  return 'Student';
}

export function ModeAndAuthBar() {
  const {
    appMode,
    authReady,
    authUser,
    userProfile,
    liveCounts,
    liveSyncStatus,
    liveLastSyncedAt,
    liveError,
    liveConnectivity,
    liveBusy,
    students,
    tasks,
    setAppMode,
    refreshLiveDataset,
    resetDemoData,
    showToast,
  } = useRadarStore();

  const [authLoading, setAuthLoading] = useState(false);

  const handleSignIn = async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      showToast('Signed in with Google.', 'success');
    } catch (err) {
      showToast(formatFriendlyDbError(err), 'warning');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    try {
      await signOutUser();
      showToast('Signed out of Live Data Mode.', 'info');
    } catch (err) {
      showToast(formatFriendlyDbError(err), 'warning');
    } finally {
      setAuthLoading(false);
    }
  };

  const isSyncing = liveSyncStatus === 'loading' || liveBusy;

  return (
    <section
      aria-label="Dataset mode and authentication bar"
      className="mb-6 flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-[#0D162C] px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
    >
      {/* Left: Strictly Isolated Mode Switcher */}
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="Workspace dataset mode"
          className="inline-flex rounded-xl border border-slate-800 bg-[#091124] p-1"
        >
          <button
            type="button"
            onClick={() => setAppMode('simulation')}
            aria-pressed={appMode === 'simulation'}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              appMode === 'simulation'
                ? 'bg-[#20C4E8] text-[#101B35]'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            Simulation Mode
          </button>
          <button
            type="button"
            onClick={() => setAppMode('live')}
            aria-pressed={appMode === 'live'}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              appMode === 'live'
                ? 'bg-[#18B6A4] text-[#101B35]'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            Live Data Mode
          </button>
        </div>

        {appMode === 'simulation' ? (
          <p className="text-xs text-slate-400">
            <span className="font-semibold text-slate-200">Synthetic Dataset</span>
            {' · '}
            <span className="font-mono tabular-nums text-slate-300">
              {students.length} students, {tasks.length} tasks
            </span>
            {' · Saved locally in browser, isolated from live database.'}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {!isFirebaseConfigured || liveConnectivity === 'offline' || liveSyncStatus === 'offline' ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
                <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Firestore offline
              </span>
            ) : liveSyncStatus === 'error' ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Sync error
              </span>
            ) : authUser && userProfile ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Firestore connected
              </span>
            ) : (
              <span className="text-slate-300">
                Sign in with Google to query live Firestore tables
              </span>
            )}

            {authUser && userProfile && (
              <span className="text-slate-400">
                {'· '}
                <span className="font-mono tabular-nums text-slate-200">
                  {liveCounts.total} records
                </span>
                {' · Synced '}
                <span className="font-mono tabular-nums text-slate-300">
                  {formatSyncTime(liveLastSyncedAt)}
                </span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right: Contextual Actions (Reset in Simulation, Sync + Auth in Live) */}
      <div className="flex flex-wrap items-center gap-2">
        {appMode === 'simulation' ? (
          <button
            type="button"
            onClick={() => resetDemoData()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-[#0b152a] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Reset Simulation
          </button>
        ) : (
          <>
            {authUser && userProfile && (
              <>
                <span className="text-xs text-slate-300">
                  <span className="font-semibold text-slate-100">
                    {userProfile.displayName}
                  </span>
                  <span className="mx-1.5 text-slate-600">/</span>
                  <span className="font-mono text-[11px] text-cyan-300">
                    {roleDisplayLabel(userProfile.role)}
                    {userProfile.linkedCode ? ` · ${userProfile.linkedCode}` : ''}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => void refreshLiveDataset(false)}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-[#0b152a] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-cyan-400 ${isSyncing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {isSyncing ? 'Syncing…' : 'Refresh'}
                </button>
              </>
            )}

            {!authReady ? (
              <span className="px-2 text-xs text-slate-500">Checking session…</span>
            ) : authUser ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={authLoading}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-[#0b152a] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-white disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={authLoading || !isFirebaseConfigured}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#18B6A4] px-3.5 py-1.5 text-xs font-semibold text-[#101B35] transition-colors hover:bg-[#1FCAB6] disabled:opacity-50"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                {authLoading ? 'Signing in…' : 'Sign In with Google'}
              </button>
            )}
          </>
        )}
      </div>

      {appMode === 'live' && liveError && (
        <div
          role="alert"
          className="w-full rounded-xl border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200 lg:hidden"
        >
          {liveError}
        </div>
      )}
    </section>
  );
}
