import { useRef } from 'react';
import { ArrowRight, SlidersHorizontal, X } from 'lucide-react';
import { useRadarStore } from '../../store/useRadarStore';
import { useDialogA11y } from '../../hooks/useDialogA11y';

export function SettingsModal() {
  const {
    settingsOpen,
    settings,
    reducedMotionOverride,
    setSettingsOpen,
    updateSettings,
    setReducedMotionOverride,
    setActiveRole,
    showToast,
  } = useRadarStore();

  const panelRef = useRef<HTMLDivElement>(null);
  const dirtyRef = useRef(false);

  const handleClose = (notify: boolean) => {
    setSettingsOpen(false);
    if (notify && dirtyRef.current) {
      showToast(
        `Updated workload caps: ${settings.weeklyCapHours}h/wk · ${settings.dailyCapHours}h/day · ±${settings.moveWindowDays}d window.`,
        'info',
      );
    }
    dirtyRef.current = false;
  };

  useDialogA11y(settingsOpen, () => handleClose(false), panelRef);

  if (!settingsOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020617]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-caps-title"
      onClick={() => handleClose(false)}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="cwr-enter w-full max-w-md rounded-2xl border border-slate-700/70 bg-[#040917] p-6 shadow-[inset_0_1px_0_rgba(248,250,252,0.07),0_28px_72px_-20px_rgba(2,6,23,0.95)] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800/75 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-400">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2
              id="quick-caps-title"
              className="text-base font-semibold tracking-tight text-slate-50"
            >
              Quick Workload Caps
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-100"
            aria-label="Close workload caps modal"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-xs">
          <label className="block space-y-2">
            <div className="flex justify-between text-slate-300">
              <span className="font-medium">Weekly Cap (hours)</span>
              <span className="font-mono font-semibold tabular-nums text-cyan-300">
                {settings.weeklyCapHours}h
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={40}
              step={1}
              value={settings.weeklyCapHours}
              onChange={(e) => {
                dirtyRef.current = true;
                updateSettings({ weeklyCapHours: Number(e.target.value) });
              }}
              className="h-1.5 w-full cursor-pointer rounded-full bg-slate-800 accent-cyan-400"
            />
            <div className="flex justify-between font-mono text-[10px] text-slate-500">
              <span>15h</span>
              <span>default 25h</span>
              <span>40h</span>
            </div>
          </label>

          <label className="block space-y-2">
            <div className="flex justify-between text-slate-300">
              <span className="font-medium">Daily Cap (hours)</span>
              <span className="font-mono font-semibold tabular-nums text-cyan-300">
                {settings.dailyCapHours}h
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={10}
              step={0.5}
              value={settings.dailyCapHours}
              onChange={(e) => {
                dirtyRef.current = true;
                updateSettings({ dailyCapHours: Number(e.target.value) });
              }}
              className="h-1.5 w-full cursor-pointer rounded-full bg-slate-800 accent-cyan-400"
            />
            <div className="flex justify-between font-mono text-[10px] text-slate-500">
              <span>3h</span>
              <span>default 6h</span>
              <span>10h</span>
            </div>
          </label>

          <label className="block space-y-2">
            <div className="flex justify-between text-slate-300">
              <span className="font-medium">Optimizer Move Window (±days)</span>
              <span className="font-mono font-semibold tabular-nums text-cyan-300">
                ±{settings.moveWindowDays}d
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={10}
              step={1}
              value={settings.moveWindowDays}
              onChange={(e) => {
                dirtyRef.current = true;
                updateSettings({ moveWindowDays: Number(e.target.value) });
              }}
              className="h-1.5 w-full cursor-pointer rounded-full bg-slate-800 accent-cyan-400"
            />
            <div className="flex justify-between font-mono text-[10px] text-slate-500">
              <span>±2d</span>
              <span>default ±5d</span>
              <span>±10d</span>
            </div>
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800/80 bg-[#070e20] px-3.5 py-3 text-slate-300 transition-colors hover:border-slate-700">
            <span className="font-medium">Reduce 3D &amp; counter motion</span>
            <input
              type="checkbox"
              checked={reducedMotionOverride === true}
              onChange={(e) => setReducedMotionOverride(e.target.checked ? true : null)}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-slate-800/75 pt-4 text-xs">
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setActiveRole('data');
            }}
            className="inline-flex items-center gap-1 font-medium text-cyan-400 transition-colors hover:text-cyan-300"
          >
            Edit holidays &amp; lead days
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => handleClose(true)}
            className="cwr-btn-primary min-h-[36px] rounded-xl px-4 py-1.5 font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
