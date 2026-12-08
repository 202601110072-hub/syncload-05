import { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { BRAND } from '../config/brand';
import { SyncLoadLogo, SyncLoadMark } from './SyncLoadLogo';

interface AboutBrandModalProps {
  open: boolean;
  onClose: () => void;
}

const PALETTE = [
  { name: 'Midnight Navy', hex: BRAND.colors.midnightNavy, role: 'Structure & typography', darkText: false },
  { name: 'Electric Cyan', hex: BRAND.colors.electricCyan, role: 'Synchronization & actions', darkText: true },
  { name: 'Teal', hex: BRAND.colors.teal, role: 'Balanced optimization', darkText: true },
  { name: 'White', hex: BRAND.colors.white, role: 'High-contrast text', darkText: true },
  { name: 'Soft Background', hex: BRAND.colors.softBackground, role: 'Light surface canvas', darkText: true },
] as const;

export function AboutBrandModal({ open, onClose }: AboutBrandModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020617]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-syncload-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cwr-enter max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/60 bg-[#0D162C] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="space-y-1">
            <h2 id="about-syncload-title" className="text-lg font-semibold tracking-tight text-white">
              About {BRAND.name}
            </h2>
            <p className="text-xs text-slate-400">
              {BRAND.subtitle} · <span className="text-[#20C4E8]">{BRAND.tagline}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800/70 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          <p className="text-sm leading-relaxed text-slate-300">
            {BRAND.description}
          </p>

          {/* Logo Lockups — Dark & Light Surface Verification */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-200">
              Brand Identity — The Intelligent Balanced Calendar
            </h3>
            <p className="text-xs leading-relaxed text-slate-400">
              Combines a geometric calendar frame, integrated bidirectional synchronization arrows, three balanced horizontal workload bars, and an optimization checkmark.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex min-h-[104px] flex-col justify-between rounded-xl border border-slate-700/60 bg-[#101B35] p-4">
                <div className="flex flex-1 items-center overflow-x-auto py-1">
                  <SyncLoadLogo variant="lockup" surface="dark" size="sm" />
                </div>
                <span className="mt-2 font-mono text-[10px] text-slate-400">
                  Dark lockup · #101B35
                </span>
              </div>
              <div className="flex min-h-[104px] flex-col justify-between rounded-xl border border-slate-300/60 bg-[#F4F7FB] p-4">
                <div className="flex flex-1 items-center overflow-x-auto py-1">
                  <SyncLoadLogo variant="lockup" surface="light" size="sm" />
                </div>
                <span className="mt-2 font-mono text-[10px] text-slate-600">
                  Light lockup · #F4F7FB
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#091124] px-4 py-3">
              <div className="flex items-center gap-4">
                <SyncLoadMark size={40} surface="badge" />
                <SyncLoadMark size={24} surface="badge" />
                <SyncLoadMark size={16} surface="badge" />
                <span className="text-xs text-slate-400">
                  Standalone icon &amp; favicon scale check (40px, 24px, 16px)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <a
                  href={BRAND.assets.icon}
                  download="syncload-icon.svg"
                  className="inline-flex items-center gap-1 text-[#20C4E8] hover:underline"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Icon SVG
                </a>
                <a
                  href={BRAND.assets.logoDark}
                  download="syncload-logo-dark.svg"
                  className="inline-flex items-center gap-1 text-[#20C4E8] hover:underline"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Dark Lockup
                </a>
                <a
                  href={BRAND.assets.logoLight}
                  download="syncload-logo-light.svg"
                  className="inline-flex items-center gap-1 text-[#20C4E8] hover:underline"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Light Lockup
                </a>
              </div>
            </div>
          </div>

          {/* Official Color Swatches */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-200">Color System</h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {PALETTE.map((swatch) => (
                <div
                  key={swatch.hex}
                  className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#091124]"
                >
                  <div
                    className="h-11 w-full"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  <div className="p-2">
                    <p className="text-[11px] font-semibold text-slate-100 leading-tight">
                      {swatch.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      {swatch.hex}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500 leading-tight">
                      {swatch.role}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
