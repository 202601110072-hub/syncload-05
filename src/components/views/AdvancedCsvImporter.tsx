import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  Info,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  ENTITY_IMPORT_SPECS,
  ORDERED_IMPORT_ENTITIES,
  detectColumnMapping,
  emptyLiveDataset,
  extractCsvHeaders,
  generateEntityCsvTemplate,
  validateEntityCsv,
  type ImportEntityType,
  type MultiCsvValidationResult,
} from '../../engine';
import { batchImportEntityRecords, type BatchImportSummary } from '../../lib/liveDb';
import { useRadarStore } from '../../store/useRadarStore';

const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB safety cap

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdvancedCsvImporter() {
  const {
    appMode,
    authUser,
    userProfile,
    liveBundle,
    liveCounts,
    settings,
    setAppMode,
    refreshLiveDataset,
    showToast,
  } = useRadarStore();

  const [selectedEntity, setSelectedEntity] = useState<ImportEntityType>('faculty');
  const [rawCsv, setRawCsv] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [allowUpdateExisting, setAllowUpdateExisting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ processed: number; total: number } | null>(null);
  const [importSummary, setImportSummary] = useState<BatchImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const spec = ENTITY_IMPORT_SPECS[selectedEntity];

  const existingCountFor = (entity: ImportEntityType): number => {
    switch (entity) {
      case 'faculty':
        return liveCounts.faculty;
      case 'students':
        return liveCounts.students;
      case 'subjects':
        return liveCounts.subjects;
      case 'enrollments':
        return liveCounts.enrollments;
      case 'assignments':
        return liveCounts.assignments;
      case 'deadlines':
        return liveCounts.deadlines;
      case 'workload_records':
        return liveCounts.workloadRecords;
    }
  };

  const applyNewCsvText = (text: string, entity: ImportEntityType, label?: string) => {
    setRawCsv(text);
    setFileName(label ?? null);
    setImportSummary(null);
    const { headers } = extractCsvHeaders(text);
    setColumnMapping(detectColumnMapping(entity, headers));
  };

  const handleSelectEntity = (entity: ImportEntityType) => {
    setSelectedEntity(entity);
    setRawCsv('');
    setFileName(null);
    setColumnMapping({});
    setImportSummary(null);
    setProgress(null);
  };

  const handleFileObject = (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      showToast('CSV file exceeds the 1 MB browser upload cap. Split into smaller batches.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      applyNewCsvText(content, selectedEntity, file.name);
    };
    reader.onerror = () => {
      showToast('Could not read the selected CSV file.', 'warning');
    };
    reader.readAsText(file);
  };

  const headerInfo = useMemo(() => extractCsvHeaders(rawCsv), [rawCsv]);

  const referenceBundle = appMode === 'live' ? liveBundle : emptyLiveDataset();

  const validation: MultiCsvValidationResult | null = useMemo(() => {
    if (!rawCsv.trim()) return null;
    return validateEntityCsv(
      selectedEntity,
      rawCsv,
      columnMapping,
      referenceBundle,
      {
        semesterStartDate: settings.semesterStartDate,
        totalWeeks: settings.totalWeeks,
        holidays: settings.holidays,
      },
      { allowUpdateExisting },
    );
  }, [rawCsv, selectedEntity, columnMapping, referenceBundle, settings, allowUpdateExisting]);

  const canWriteEntity = useMemo(() => {
    if (appMode !== 'live' || !authUser || !userProfile) return false;
    if (userProfile.role === 'hod') return true;
    if (
      userProfile.role === 'faculty' &&
      (selectedEntity === 'assignments' || selectedEntity === 'deadlines') &&
      userProfile.linkedCode.length > 0
    ) {
      return true;
    }
    if (
      userProfile.role === 'student' &&
      selectedEntity === 'workload_records' &&
      userProfile.linkedCode.length > 0
    ) {
      return true;
    }
    return false;
  }, [appMode, authUser, userProfile, selectedEntity]);

  const handleConfirmImport = async () => {
    if (!validation || !validation.ok || !authUser || !canWriteEntity) return;
    setImporting(true);
    setImportSummary(null);
    try {
      const result = await batchImportEntityRecords(
        selectedEntity,
        validation.validRecords,
        authUser.uid,
        liveBundle,
        allowUpdateExisting,
        (processed, total) => setProgress({ processed, total }),
      );
      setImportSummary(result);
      await refreshLiveDataset(true);
      if (result.failed.length === 0) {
        showToast(
          `Imported ${spec.shortLabel}: ${result.inserted} inserted, ${result.updated} updated, ${result.skipped} skipped.`,
          'success',
        );
      } else {
        showToast(
          `${spec.shortLabel} import finished with ${result.failed.length} rejected record${result.failed.length === 1 ? '' : 's'}. Review details below.`,
          'warning',
        );
      }
    } finally {
      setImporting(false);
      setProgress(null);
    }
  };

  const previewKeys = useMemo(() => {
    if (!validation || validation.validRecords.length === 0) return [];
    return Object.keys(validation.validRecords[0] as unknown as Record<string, unknown>);
  }, [validation]);

  return (
    <div className="space-y-6">
      {/* Privacy & Mode Context Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-[#050c1d] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
          <p className="leading-relaxed">
            Import structured academic CSVs in dependency order (<span className="font-mono text-slate-200">1 → 7</span>).
            Every row is validated for missing fields, data types, strict calendar dates, in-file &amp; database duplicates, and foreign keys before any write. Invalid rows are <strong className="font-semibold text-slate-100">never</strong> silently discarded. Use synthetic student codes when testing.
          </p>
        </div>
        {appMode !== 'live' && (
          <button
            type="button"
            onClick={() => setAppMode('live')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-300"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            Switch to Live Mode
          </button>
        )}
      </div>

      {/* Step 1: 7-Entity Selector in Recommended Dependency Order */}
      <div>
        <div className="mb-2 text-xs font-semibold text-slate-200">
          1. Select target table (recommended import order)
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {ORDERED_IMPORT_ENTITIES.map((entityId) => {
            const item = ENTITY_IMPORT_SPECS[entityId];
            const active = selectedEntity === entityId;
            const count = existingCountFor(entityId);
            return (
              <button
                key={entityId}
                type="button"
                onClick={() => handleSelectEntity(entityId)}
                className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-cyan-400/70 bg-cyan-400/10 text-slate-50'
                    : 'border-slate-800/80 bg-[#070f21] text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <div className="flex w-full items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>STEP {item.importOrder}</span>
                  {appMode === 'live' && (
                    <span className="tabular-nums text-cyan-300">{count}</span>
                  )}
                </div>
                <span className="mt-1 text-xs font-semibold">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Upload / Dropzone + Template Actions */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-50">
              {spec.importOrder}. {spec.label}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">{spec.description}</p>
            {spec.dependsOn.length > 0 && (
              <p className="mt-1 text-[11px] text-slate-500">
                Requires existing records in:{' '}
                <span className="font-mono text-slate-300">
                  {spec.dependsOn.map((d) => ENTITY_IMPORT_SPECS[d].shortLabel).join(', ')}
                </span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `syncload_${selectedEntity}_template.csv`,
                  generateEntityCsvTemplate(selectedEntity),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0b152a] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Download Template
            </button>
            <button
              type="button"
              onClick={() =>
                applyNewCsvText(
                  generateEntityCsvTemplate(selectedEntity),
                  selectedEntity,
                  `${selectedEntity}_sample.csv`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0b152a] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Load Sample CSV
            </button>
          </div>
        </div>

        {/* Drag & Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileObject(file);
          }}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
            dragging
              ? 'border-cyan-400 bg-cyan-400/10'
              : 'border-slate-700/80 bg-[#030816] hover:border-slate-600'
          }`}
        >
          <FileUp className="h-6 w-6 text-cyan-400" aria-hidden="true" />
          <p className="mt-2 text-xs font-medium text-slate-200">
            {fileName ? `Loaded: ${fileName}` : `Drop a ${spec.shortLabel} CSV file here`}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            UTF-8 CSV up to 1 MB · Max 2,000 rows per upload
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileObject(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-3 rounded-lg border border-slate-700 bg-[#0b152a] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/60 hover:text-white"
          >
            Choose CSV File
          </button>
        </div>

        {/* Raw CSV Editor */}
        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-300">Or paste / edit CSV content</span>
          <textarea
            value={rawCsv}
            onChange={(e) => applyNewCsvText(e.target.value, selectedEntity, fileName ?? undefined)}
            rows={5}
            placeholder={spec.sampleCsv}
            spellCheck={false}
            className="w-full rounded-xl border border-slate-800 bg-[#030816] p-3 font-mono text-xs leading-relaxed text-slate-100 placeholder:text-slate-600 focus:border-cyan-400/60 focus:outline-none"
          />
        </label>

        {selectedEntity !== 'enrollments' && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={allowUpdateExisting}
              onChange={(e) => setAllowUpdateExisting(e.target.checked)}
              className="h-4 w-4 rounded border-slate-700 bg-[#030816] text-cyan-400 focus:ring-cyan-400/50"
            />
            Allow updating existing records with matching codes (otherwise DB duplicates are flagged as errors)
          </label>
        )}
      </div>

      {/* Step 3: Interactive Column Mapping */}
      {headerInfo.headers.length > 0 && (
        <div className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-100">
                2. Verify CSV Column Mapping
              </h4>
              <p className="text-[11px] text-slate-400">
                Detected {headerInfo.headers.length} column header{headerInfo.headers.length === 1 ? '' : 's'}. Adjust if your file uses custom header names.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setColumnMapping(detectColumnMapping(selectedEntity, headerInfo.headers))
              }
              className="rounded-lg border border-slate-700/80 bg-[#0b152a] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
            >
              Auto-detect
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {spec.fields.map((field) => (
              <label key={field.key} className="flex flex-col gap-1 text-[11px]">
                <span className="font-medium text-slate-200">
                  {field.label}
                  {field.required && <span className="ml-1 text-rose-400">*</span>}
                </span>
                <select
                  value={columnMapping[field.key] ?? ''}
                  onChange={(e) =>
                    setColumnMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  className="rounded-xl border border-slate-800 bg-[#030816] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                >
                  <option value="">{field.required ? '— Select column —' : '— Omit / default —'}</option>
                  {headerInfo.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-slate-500">{field.description}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Step 4: Live Validation Report & Preview */}
      {validation && (
        <div className="rounded-2xl border border-slate-800/80 bg-[#070f21] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {validation.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-rose-400" aria-hidden="true" />
              )}
              <h4 className="text-xs font-semibold text-slate-100">
                3. Validation Summary:{' '}
                {validation.ok
                  ? `Ready to import ${validation.validRecords.length} valid row${validation.validRecords.length === 1 ? '' : 's'}`
                  : `${validation.errors.length} validation error${validation.errors.length === 1 ? '' : 's'} — fix before importing`}
              </h4>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-slate-400">
              <span>Rows: {validation.totalRows}</span>
              <span className="text-emerald-300">Valid: {validation.validRecords.length}</span>
              <span className={validation.errors.length > 0 ? 'text-rose-300' : ''}>
                Errors: {validation.errors.length}
              </span>
            </div>
          </div>

          {/* Error Breakdown Counters */}
          {validation.errors.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-[11px]">
                <div className="rounded-lg border border-slate-800 bg-[#030816] px-3 py-2">
                  <div className="text-slate-500">Missing fields</div>
                  <div className="font-mono font-semibold tabular-nums text-rose-300">
                    {validation.missingFieldCount}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#030816] px-3 py-2">
                  <div className="text-slate-500">Invalid dates</div>
                  <div className="font-mono font-semibold tabular-nums text-rose-300">
                    {validation.invalidDateCount}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#030816] px-3 py-2">
                  <div className="text-slate-500">In-file dupes</div>
                  <div className="font-mono font-semibold tabular-nums text-rose-300">
                    {validation.duplicateInFileCount}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#030816] px-3 py-2">
                  <div className="text-slate-500">DB duplicates</div>
                  <div className="font-mono font-semibold tabular-nums text-rose-300">
                    {validation.duplicateInDbCount}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#030816] px-3 py-2">
                  <div className="text-slate-500">Foreign key errors</div>
                  <div className="font-mono font-semibold tabular-nums text-rose-300">
                    {validation.foreignKeyErrorCount}
                  </div>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl border border-rose-500/30 bg-rose-950/20 p-3">
                <ul className="space-y-1.5 text-xs text-rose-100">
                  {validation.errors.slice(0, 50).map((err, i) => (
                    <li key={i} className="font-mono text-[11px] leading-relaxed">
                      <span className="font-semibold text-rose-300">Line {err.line}</span>
                      {err.field ? (
                        <span className="text-rose-200/80"> [{err.field}]</span>
                      ) : null}
                      : {err.message}
                    </li>
                  ))}
                  {validation.errors.length > 50 && (
                    <li className="text-[11px] text-rose-300">
                      …and {validation.errors.length - 50} more issue(s).
                    </li>
                  )}
                </ul>
              </div>
            </>
          )}

          {/* Advisory Warnings */}
          {validation.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                Advisory warnings ({validation.warnings.length})
              </div>
              <ul className="space-y-0.5 text-[11px] text-amber-100/90">
                {validation.warnings.slice(0, 10).map((w, i) => (
                  <li key={i}>· {w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Validated Preview Table (first 12 rows) */}
          {validation.validRecords.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#030816]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    {previewKeys.map((k) => (
                      <th key={k} className="px-3 py-2 font-mono font-medium">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {validation.validRecords.slice(0, 12).map((row, idx) => {
                    const obj = row as unknown as Record<string, unknown>;
                    return (
                      <tr key={idx} className="hover:bg-slate-800/30">
                        {previewKeys.map((k) => (
                          <td key={k} className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] text-slate-200">
                            {String(obj[k] ?? '')}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {validation.validRecords.length > 12 && (
                <div className="border-t border-slate-800 px-3 py-1.5 text-[11px] text-slate-500">
                  Showing first 12 of {validation.validRecords.length} validated rows.
                </div>
              )}
            </div>
          )}

          {/* Step 5: Explicit Confirm Import Button */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-400">
              {appMode !== 'live' ? (
                <span>Dry-run validation only — switch to Live Data Mode to write to Firestore.</span>
              ) : !authUser || !userProfile ? (
                <span>Sign in with Google above to import into Firestore.</span>
              ) : !canWriteEntity ? (
                <span>
                  Your verified role (<span className="font-mono text-slate-200">{userProfile.role}</span>) does not have write access to{' '}
                  <span className="font-mono text-slate-200">{selectedEntity}</span>.
                </span>
              ) : (
                <span>Writes in safe FK-validated batches (≤6 docs/batch for linked tables).</span>
              )}
            </div>

            <button
              type="button"
              disabled={!validation.ok || !canWriteEntity || importing}
              onClick={() => void handleConfirmImport()}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {importing && progress
                ? `Importing ${progress.processed}/${progress.total}…`
                : `Confirm Import (${validation.validRecords.length})`}
            </button>
          </div>
        </div>
      )}

      {/* Post-Import Result Summary */}
      {importSummary && (
        <div
          role="status"
          className={`rounded-2xl border p-4 text-xs space-y-2 ${
            importSummary.failed.length > 0
              ? 'border-amber-500/40 bg-amber-950/20 text-amber-100'
              : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-100'
          }`}
        >
          <div className="font-semibold">
            Import Completed · {ENTITY_IMPORT_SPECS[importSummary.entity].label}
          </div>
          <div className="flex flex-wrap gap-4 font-mono tabular-nums">
            <span>Inserted: {importSummary.inserted}</span>
            <span>Updated: {importSummary.updated}</span>
            <span>Skipped: {importSummary.skipped}</span>
            <span>Failed: {importSummary.failed.length}</span>
          </div>
          {importSummary.failed.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-amber-500/25 pt-2 font-mono text-[11px]">
              {importSummary.failed.map((f) => (
                <li key={f.id}>
                  {f.id}: {f.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
