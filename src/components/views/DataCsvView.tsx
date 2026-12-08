import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarOff,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Layers,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CSV_HEADERS,
  MAX_CSV_ROWS,
  TASK_TYPE_LABELS,
  exportTasksToCsv,
  generateCsvTemplate,
  getWeekIndex,
  importTasksFromCsv,
  isValidIsoDate,
  type CsvImportResult,
  type TaskType,
} from '../../engine';
import { useRadarStore } from '../../store/useRadarStore';
import { EmptyRadarState } from '../ui/StatePrimitives';
import { AdvancedCsvImporter } from './AdvancedCsvImporter';
import { LiveRoleManager } from './LiveRoleManager';

const SAMPLE_BAD_CSV = `id,courseId,title,type,effortHours,dueDate,movable,lockedReason
T-901,UNKNOWN101,Bad Course Code,assignment,5,2026-09-14,true,
T-902,CS301,Invalid Task Type,presentation,4,2026-09-15,true,
T-903,CS302,Zero Hours Task,labRecord,0,2026-09-16,true,
T-904,CS303,Impossible Calendar Date,quiz,3,2026-02-30,true,`;

const TASK_TYPES: TaskType[] = ['assignment', 'labRecord', 'project', 'quiz', 'exam'];

export function DataCsvView() {
  const {
    appMode,
    liveCounts,
    tasks,
    courses,
    logs,
    settings,
    replaceAllTasks,
    updateSettings,
    resetDemoData,
    showToast,
  } = useRadarStore();

  const [activeTab, setActiveTab] = useState<'multi' | 'quick' | 'db'>('multi');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [csvText, setCsvText] = useState('');
  const [validation, setValidation] = useState<CsvImportResult | null>(null);
  const [newHoliday, setNewHoliday] = useState('');

  const handleExport = () => {
    const csv = exportTasksToCsv(tasks);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'syncload-deadlines.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${tasks.length} deadlines to CSV.`, 'success');
  };

  const handleDownloadTemplate = () => {
    const csv = generateCsvTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'syncload-template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Downloaded sample CSV template.', 'info');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setValidation({
        ok: false,
        tasks: [],
        errors: [{ row: 1, message: 'CSV file exceeds 1 MB safety limit.' }],
        warnings: [],
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(text);
      setValidation(importTasksFromCsv(text, courses, settings));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleValidate = () => {
    setValidation(importTasksFromCsv(csvText, courses, settings));
  };

  const handleApplyImport = () => {
    const res = importTasksFromCsv(csvText, courses, settings);
    setValidation(res);
    if (!res.ok) return;
    replaceAllTasks(res.tasks);
    showToast(`Imported ${res.tasks.length} validated deadlines.`, 'success');
  };

  const handleAddHoliday = () => {
    const trimmed = newHoliday.trim();
    if (!isValidIsoDate(trimmed)) {
      showToast('Enter a valid holiday date in YYYY-MM-DD format.', 'warning');
      return;
    }
    if (settings.holidays.includes(trimmed)) {
      showToast('That holiday is already listed.', 'info');
      return;
    }
    updateSettings({
      holidays: [...settings.holidays, trimmed].sort(),
    });
    setNewHoliday('');
    showToast(`Added campus holiday ${trimmed}. Optimizer will skip this date.`, 'success');
  };

  const handleRemoveHoliday = (iso: string) => {
    updateSettings({
      holidays: settings.holidays.filter((h) => h !== iso),
    });
    showToast(`Removed campus holiday ${iso}.`, 'info');
  };

  const importSummary =
    validation?.ok && validation.tasks.length > 0
      ? (() => {
          const courseSet = new Set(validation.tasks.map((t) => t.courseId));
          const fixedCount = validation.tasks.filter((t) => !t.movable).length;
          const totalEffort = validation.tasks.reduce((a, t) => a + t.effortHours, 0);
          const wkNums = validation.tasks
            .map((t) => getWeekIndex(t.dueDate, settings.semesterStartDate))
            .filter((w) => w >= 1 && w <= settings.totalWeeks);
          const minWk = wkNums.length > 0 ? Math.min(...wkNums) : null;
          const maxWk = wkNums.length > 0 ? Math.max(...wkNums) : null;
          return {
            coursesCount: courseSet.size,
            fixedCount,
            movableCount: validation.tasks.length - fixedCount,
            totalEffort,
            weekSpan:
              minWk !== null && maxWk !== null ? `W${minWk}–W${maxWk}` : 'Outside term',
          };
        })()
      : null;

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-5 border-b border-slate-800/70 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-400">
            {appMode === 'live'
              ? `Live Firestore persistence · ${liveCounts.total} total records · ${tasks.length} scheduled deadlines`
              : `Simulation localStorage persistence · ${tasks.length} tasks · ${logs.length} actual-hour logs`}
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-slate-50 sm:text-[2.15rem] sm:leading-[1.12]">
            Data Import, Database &amp; Caps
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="cwr-btn-primary inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold tracking-tight"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Tasks CSV
          </button>
          <button
            type="button"
            onClick={() => resetDemoData()}
            className="cwr-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Reset Simulation
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div
        role="tablist"
        aria-label="Data management sections"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800/80 bg-[#070e20] p-1 w-fit"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'multi'}
          onClick={() => setActiveTab('multi')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
            activeTab === 'multi'
              ? 'bg-[#13203b] text-slate-50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          Multi-Table Importer (7 Entities)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'quick'}
          onClick={() => setActiveTab('quick')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
            activeTab === 'quick'
              ? 'bg-[#13203b] text-slate-50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          Quick Task CSV &amp; Caps
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'db'}
          onClick={() => setActiveTab('db')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
            activeTab === 'db'
              ? 'bg-[#13203b] text-slate-50'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Database className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          Database &amp; Roles
        </button>
      </div>

      {activeTab === 'multi' && <AdvancedCsvImporter />}
      {activeTab === 'db' && <LiveRoleManager />}

      {activeTab === 'quick' && (
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* CSV Importer */}
        <section className="cwr-card flex flex-col gap-4 rounded-2xl p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/70 pb-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-400">
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold tracking-tight text-slate-50">
                  Import Deadlines CSV (Zod Validated)
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Required:{' '}
                  <span className="font-mono text-slate-300">
                    {CSV_HEADERS.slice(0, 7).join(', ')}
                  </span>{' '}
                  · Optional: <span className="font-mono text-slate-300">lockedReason</span> · Max{' '}
                  <span className="font-mono text-slate-300">{MAX_CSV_ROWS.toLocaleString()}</span> rows (1 MB)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="cwr-btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                Template
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Upload deadlines CSV file"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="cwr-btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium"
              >
                <Upload className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                Upload File
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => {
                const current = exportTasksToCsv(tasks);
                setCsvText(current);
                setValidation(importTasksFromCsv(current, courses, settings));
              }}
              className="font-medium text-cyan-400 underline-offset-4 transition-colors hover:text-cyan-300 hover:underline"
            >
              Load current schedule into editor
            </button>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setCsvText(SAMPLE_BAD_CSV);
                setValidation(importTasksFromCsv(SAMPLE_BAD_CSV, courses, settings));
              }}
              className="font-medium text-amber-300 underline-offset-4 transition-colors hover:text-amber-200 hover:underline"
            >
              Test invalid CSV errors
            </button>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setValidation(null);
            }}
            rows={11}
            aria-label="CSV deadlines input"
            placeholder="Paste CSV rows here or click Upload File..."
            className="cwr-input w-full flex-1 resize-y rounded-xl p-3.5 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-600"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleValidate}
              className="cwr-btn-secondary inline-flex min-h-[38px] items-center rounded-xl px-4 py-2 text-xs font-medium"
            >
              Validate CSV
            </button>
            <button
              type="button"
              onClick={handleApplyImport}
              disabled={!validation?.ok}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-all duration-200 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:border disabled:border-slate-800 disabled:bg-slate-900 disabled:text-slate-500 disabled:shadow-none"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Replace Schedule with {validation?.ok ? validation.tasks.length : 0} Tasks
            </button>
          </div>

          {validation && (
            <div
              role="status"
              aria-live="polite"
              className={`cwr-enter rounded-xl p-4 text-xs ${
                validation.ok
                  ? 'cwr-card-safe-glow text-emerald-100'
                  : 'cwr-card-danger-glow text-rose-100'
              }`}
            >
              {validation.ok ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Validated {validation.tasks.length} tasks with zero errors. Ready to import.
                  </div>
                  {importSummary && (
                    <dl className="grid grid-cols-2 gap-2 rounded-lg border border-emerald-500/20 bg-[#020617]/60 p-2.5 font-mono text-[11px] tabular-nums sm:grid-cols-4">
                      <div>
                        <dt className="text-[10px] text-slate-400">Courses</dt>
                        <dd className="text-slate-100">{importSummary.coursesCount}</dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-slate-400">Movable / Fixed</dt>
                        <dd className="text-slate-100">
                          {importSummary.movableCount} / {importSummary.fixedCount}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-slate-400">Total Effort</dt>
                        <dd className="text-slate-100">{importSummary.totalEffort.toFixed(1)}h</dd>
                      </div>
                      <div>
                        <dt className="text-[10px] text-slate-400">Week Span</dt>
                        <dd className="text-slate-100">{importSummary.weekSpan}</dd>
                      </div>
                    </dl>
                  )}
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-2 font-semibold text-rose-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Found {validation.errors.length} validation error
                    {validation.errors.length === 1 ? '' : 's'} — import blocked
                  </div>
                  <ul className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-rose-500/20 bg-[#020617]/70 p-3 font-mono text-[11px] text-rose-200">
                    {validation.errors.map((err, idx) => (
                      <li key={idx}>
                        <span className="text-rose-400">Line {err.row}</span>
                        {err.field ? ` [${err.field}]` : ''}: {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {validation.warnings.length > 0 && (
                <ul className="mt-2.5 max-h-36 space-y-1 overflow-y-auto text-[11px] text-amber-200">
                  {validation.warnings.map((w, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* Configurable Semester Settings */}
        <section className="cwr-card flex flex-col gap-5 rounded-2xl p-6 lg:col-span-5">
          <div className="border-b border-slate-800/70 pb-4">
            <h2 className="text-base font-semibold tracking-tight text-slate-50">
              Workload Caps &amp; Rules
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Changes immediately recalculate every student&rsquo;s daily &amp; weekly load.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="space-y-1.5 text-xs">
              <span className="font-medium text-slate-300">Weekly cap (h)</span>
              <input
                type="number"
                min={5}
                max={70}
                value={settings.weeklyCapHours}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 5 && n <= 70) {
                    updateSettings({ weeklyCapHours: n });
                  }
                }}
                className="cwr-input min-h-[40px] w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-medium text-slate-300">Daily cap (h)</span>
              <input
                type="number"
                min={1}
                max={16}
                value={settings.dailyCapHours}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 1 && n <= 16) {
                    updateSettings({ dailyCapHours: n });
                  }
                }}
                className="cwr-input min-h-[40px] w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-medium text-slate-300">Move window (±d)</span>
              <input
                type="number"
                min={1}
                max={14}
                value={settings.moveWindowDays}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 1 && n <= 14) {
                    updateSettings({ moveWindowDays: n });
                  }
                }}
                className="cwr-input min-h-[40px] w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums"
              />
            </label>
          </div>

          <div className="space-y-3 border-t border-slate-800/70 pt-4">
            <h3 className="text-xs font-semibold tracking-tight text-slate-200">
              Lead-Up Spreading Windows (days)
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {TASK_TYPES.map((tp) => (
                <label key={tp} className="space-y-1 text-xs">
                  <span className="text-slate-400">{TASK_TYPE_LABELS[tp]}</span>
                  <input
                    type="number"
                    min={1}
                    max={21}
                    value={settings.leadDays[tp]}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isFinite(n) && n >= 1 && n <= 21) {
                        updateSettings({
                          leadDays: { ...settings.leadDays, [tp]: Math.round(n) },
                        });
                      }
                    }}
                    className="cwr-input w-full rounded-lg px-2.5 py-1.5 font-mono text-xs tabular-nums"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-1 flex-col space-y-3 border-t border-slate-800/70 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-tight text-slate-200">
                Campus Holidays
              </h3>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {settings.holidays.length} skipped
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Excluded from clash-check suggestions and Flatten Peaks candidates.
            </p>
            <div className="flex gap-2">
              <input
                type="date"
                value={newHoliday}
                onChange={(e) => setNewHoliday(e.target.value)}
                aria-label="Add holiday date"
                className="cwr-input min-h-[38px] flex-1 rounded-xl px-3 py-1.5 font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleAddHoliday}
                className="cwr-btn-secondary inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                Add
              </button>
            </div>
            {settings.holidays.length === 0 ? (
              <div className="rounded-xl border border-slate-800/70 bg-[#040917]">
                <EmptyRadarState
                  compact
                  tone="neutral"
                  title="No campus holidays configured"
                  description="Add dates above so the optimizer skips them."
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-800/60 rounded-xl border border-slate-800/80 bg-[#040917] px-3 text-xs">
                {settings.holidays.map((h) => (
                  <li
                    key={h}
                    className="flex items-center justify-between py-2 font-mono text-slate-300"
                  >
                    <span className="inline-flex items-center gap-2">
                      <CalendarOff className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      {h}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveHoliday(h)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label={`Remove holiday ${h}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
      )}
    </div>
  );
}
