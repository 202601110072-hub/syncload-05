# SyncLoad — System Architecture

> Architectural reference for **SyncLoad** (*Intelligent Academic Workload Optimization Platform* — React 19 + TypeScript + Vite 8 + React Three Fiber + Firebase Firestore/Auth dual-mode web application).  
> Live Application: [https://syncload05.netlify.app](https://syncload05.netlify.app) · Repository: [https://github.com/202601110072-hub/SyncLoad](https://github.com/202601110072-hub/SyncLoad) · Schema Reference: [database-schema.md](database-schema.md)

---

## 1. Architectural Principles

1. **Strictly Isolated Dual Modes** — **Simulation Mode** runs 100% offline against the deterministic synthetic seed (`cwr_state_v1` in `localStorage`). **Live Data Mode** connects to the provisioned Firebase Firestore database with Google Sign-In (`signInWithPopup`) and server-enforced RBAC rules (`/firestore.rules`). In-memory snapshots isolate both modes so synthetic and live datasets never mix. Portable PostgreSQL / Supabase SQL migrations are also included in `/database/migrations/` for external relational hosting.
2. **Pure TypeScript Mathematical Core (`src/engine/`)** — All scheduling, ramp spreading, calibration, clash checking, greedy optimization, live relational adaptation, 7-table CSV validation, multi-facet analytics, 4-tier deadline intelligence, and persistence validation reside in `src/engine/` with **zero React, DOM, or WebGL imports**. This guarantees deterministic behavior and fast headless Node unit testing (`vitest`, **59/59** tests).
3. **Unidirectional Derived State & Human-Approved Live Writes** — Raw mutable inputs live in a single Zustand v5 store (`src/store/useRadarStore.ts`). All reports, metrics, risk tiers, and analytics summaries are deterministically derived. In Live Data Mode, Flatten Peaks **never** auto-modifies database deadlines; verified HOD users must explicitly confirm updates via an accessible approval dialog that writes an immutable audit record to `optimization_proposals`.
4. **Deferred 3D Rendering & Graceful Degradation** — All three WebGL viewports (`SemesterSkyline3D`, `StudentConstellation3D`, `FacultyPreview3D`) are lazy-loaded via `React.lazy` + `Suspense`, isolated inside React `ErrorBoundary` components, and backed by an accessible 2D fallback whenever WebGL is unavailable.

---

## 2. Layered System Diagram

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                       Presentation Layer (React 19)                     │
│  ┌─────────────┐  ┌──────────────┐  ┌─────────────┐  ┌───────────────┐  │
│  │  HodView    │  │ FacultyView  │  │ StudentView │  │ DataCsvView   │  │
│  │  Heatmap2D  │  │ (Live Clash) │  │ (Log Hours) │  │ (Import/Caps) │  │
│  └──────┬──────┘  └──────┬───────┘  └──────┬──────┘  └───────┬───────┘  │
│         │                │                 │                 │          │
│  ┌──────┴────────────────┴─────────────────┴─────────────────┴───────┐  │
│  │  Overlays & Shared UI: WeekDrilldownDrawer, StudentCurveModal,    │  │
│  │  SettingsModal (all using useDialogA11y), GuidedDemoOverlay       │  │
│  └──────┬────────────────────────────────────────────────────┬───────┘  │
│         │ (React.lazy + Suspense + ErrorBoundary)            │          │
│  ┌──────▼───────────────────────┐                            │          │
│  │  3D Scenes (three-vendor)    │                            │          │
│  │  - SemesterSkyline3D         │                            │          │
│  │  - StudentConstellation3D    │                            │          │
│  │  - FacultyPreview3D          │                            │          │
│  └──────────────────────────────┘                            │          │
└──────────────────────────────────────────────────────────────┼──────────┘
                                                               │
┌──────────────────────────────────────────────────────────────▼──────────┐
│                 State & Persistence Layer (Zustand v5)                  │
│  src/store/useRadarStore.ts                                             │
│   • Canonical state: tasks, logs, settings, activeRole, UI view modes   │
│   • Derived cache: report, headlineMetrics, activeProposal              │
│   • Sync selector: getActiveScheduleView(state)                         │
│   • Snapshot hygiene: proposalApplied, lastAppliedUndoTasks             │
│   • Versioned browser storage: localStorage["cwr_state_v1"]             │
└──────────────────────────────────────────────────────────────┬──────────┘
                                                               │
┌──────────────────────────────────────────────────────────────▼──────────┐
│          Pure TypeScript Engine (src/engine/ — zero React)              │
│  config.ts · types.ts · prng.ts · dateUtils.ts · seed.ts                │
│  spread.ts · calibration.ts · load.ts · metrics.ts                      │
│  clash.ts · optimizer.ts · csv.ts · persistence.ts                      │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Module Responsibilities

### 3.1 Pure Engine (`src/engine/`)

| Module | Responsibility | Key Exports / Limits |
| :--- | :--- | :--- |
| `types.ts` | Strict TypeScript domain interfaces (`Student`, `Course`, `Task`, `Settings`, `ActualLog`, `SemesterLoadReport`, `ClashCheckResult`, `FlattenResult`, `CsvImportResult`). | Zero `any` in core domain types. |
| `config.ts` | Default caps (`6h/day`, `25h/week`, `±5d`), lead-up windows (`3/4/5/7/10d`), ramp exponent (`1.5`), Bayesian prior (`m = 3`), optimizer cap (`12` moves), default holidays, storage version (`cwr_state_v1`). | `DEPARTMENT_CONFIG`, `DEFAULT_SETTINGS`, `OPTIMIZER_CONFIG` |
| `prng.ts` | Deterministic Mulberry32 generator and deterministic array shuffle. | Seed `20260501` |
| `dateUtils.ts` | Strict UTC `YYYY-MM-DD` validation (rejects impossible dates such as `2026-02-30`), day addition/diff, weekend & holiday detection, semester week mapping (Monday–Sunday). | `isValidIsoDate`, `getValidCandidateDates`, `isWithinSemester` |
| `seed.ts` | Generates deterministic **CSE Semester 5 — Autumn 2026** cohort: 60 students (`CSE-5A`, `CSE-5B`), 9 faculty, 12 courses (6 core, 3 dept electives, 3 open electives), 43 tasks (including 2 fixed university exams), and 3 initial actual-hour logs. | `generateSeedData` |
| `spread.ts` | Distributes `effectiveHours` across the `N` calendar days ending on `dueDate` using `(i + 1)^1.5` weights normalized to `1.0`. | `computeRampWeights`, `spreadTaskLoad` |
| `calibration.ts` | Computes empirical-Bayes shrinkage multiplier `k` per `(courseId, taskType)` pair clamped to `[0.5, 2.5]`, ignoring zero, negative, and non-finite logs. | `computeCalibrations`, `computeMedian`, `clampFactor` |
| `load.ts` | Aggregates daily and weekly student loads, weekly percentiles (`min`, `median`, `P90`, `peak`), hidden elective crunch flags, and elective-combination cluster summaries using cached `O(1)` lookup maps (`comboByStudentId`). | `computeSemesterLoad` |
| `clash.ts` | Live faculty clash check scored **symmetrically across a single unified week window** (union of draft task weeks and all candidate-reachable weeks) with 5-level lexicographic ranking. Elevates past due dates to `caution`. | `runClashCheck`, `compareCandidateScores` |
| `optimizer.ts` | Deterministic greedy **Flatten Peaks** solver with flat `Float64Array` delta buffers for fast candidate scoring, exact re-sync after each accepted move, fixed-task immutability (`movable: false`), and per-step distinct moved task counts. | `flattenPeaks` |
| `metrics.ts` | Computes headline KPIs directly from `SemesterLoadReport`. | `computeHeadlineMetrics` |
| `csv.ts` | RFC 4180 CSV parser preserving exact 1-based physical starting line numbers across blank lines and multiline quoted fields; Zod row validation; advisory non-blocking warnings; downloadable template generator; spreadsheet formula-injection guard on export. | `importTasksFromCsv`, `exportTasksToCsv`, `generateCsvTemplate`, `MAX_CSV_ROWS = 2000` |
| `persistence.ts` | Pure Zod validator for serialized `localStorage` payloads. Rejects corrupt versions, malformed dates, unknown `courseId`s, duplicate task IDs, or out-of-range settings; drops orphaned logs; resets invalid active demo account IDs to safe defaults. | `validatePersistedPayload`, `MAX_PERSISTED_TASKS = 2000`, `MAX_PERSISTED_LOGS = 10000` |
| `liveAdapter.ts` | Pure relational adapter mapping the 7 academic tables (`students`, `faculty`, `subjects`, `enrollments`, `assignments`, `deadlines`, `workload_records`) to core engine types, tracking unscheduled assignments, and providing a compact 10-document starter dataset. | `adaptLiveDatasetToEngine`, `buildCompactStarterBundle`, `countLiveRecords` |
| `multiCsv.ts` | Strict 7-entity CSV import validator with auto-detected & custom column mapping, exact physical line numbers, type/date validation, in-file & DB duplicate checks (`allowUpdateExisting`), full foreign-key verification, and downloadable templates. | `validateEntityCsv`, `detectColumnMapping`, `ENTITY_IMPORT_SPECS`, `ORDERED_IMPORT_ENTITIES` |
| `analytics.ts` | Multi-facet academic filter slicing (`department`, `semester`, `section`, `subject`, `week`, `faculty`) recomputed through the real engine, plus concentration bands, faculty distribution, subject load, and collision detection. | `applyAnalyticsFilters`, `computeAcademicAnalytics`, `extractFilterOptions` |
| `intelligence.ts` | Deterministic 4-tier deadline risk engine (`low`, `moderate`, `high`, `critical`) surfacing subject clustering, faculty concentration, hidden elective crunches, explicit contributing factors, and an analytical indicator disclaimer. | `computeDeadlineIntelligence`, `RISK_DISCLAIMER` |

### 3.1b Live Database Client (`src/lib/`)

- `src/lib/firebase.ts`: Initializes Firebase app, Auth (`GoogleAuthProvider`), and Firestore with explicit named database `getFirestore(app, firebaseConfig.firestoreDatabaseId)`, startup `testConnection()` probe, structured `FirestoreErrorInfo` logger (`handleFirestoreError`), and friendly offline/quota/permission message formatting.
- `src/lib/liveDb.ts`: Bounded one-time `getDocs` loaders (`limit(500)` / `limit(1000)`), automatic student query scoping (`where('studentCode', '==', linkedCode)`), chunked FK-safe `writeBatch` imports (`<= 6` docs/batch for FK-validated collections to stay under Firestore's 20 rule-lookup cap per batch), HOD role assignment helpers, and human-approved Flatten Peaks persistence with immutable `optimization_proposals` audit entries.

### 3.2 Store & State Synchronization (`src/store/useRadarStore.ts`)

- **Preview Synchronization (`getActiveScheduleView`):** When an HOD runs **Flatten Peaks** and views the unapplied *After* preview (`skylineReplayMode === 'after'` while `!proposalApplied`), `getActiveScheduleView(state)` returns the proposal's preview `report`, proposed `tasks`, and a descriptive `previewBanner`. Both `WeekDrilldownDrawer` and `StudentCurveModal` consume this selector in `src/App.tsx`, ensuring clicked towers and student curves always match the rendered 3D skyline instead of silently showing stale baseline data.
- **Explicit Proposal Lifecycle (`proposalApplied` & `lastAppliedBeforeMovedCount`):** Tracking `proposalApplied` explicitly prevents repeat optimization runs from falsely displaying *"Applied to schedule"*. Applying a proposal stores the pre-apply `tasksMovedCount` so **Undo** restores the exact prior state.
- **Undo Snapshot Hygiene:** Any manual schedule mutation (`publishTask`, `deleteTask`, `replaceAllTasks`) invalidates `lastAppliedUndoTasks`, ensuring clicking Undo after manually publishing new deadlines cannot silently discard the newly added work.
- **Startup Corruption Recovery:** Hydrating `localStorage["cwr_state_v1"]` runs inside a `try/catch` guarded by `validatePersistedPayload()`. If stored data is malformed, tampered, or triggers an unexpected derivation error, the store clears the corrupt entry, boots cleanly into the deterministic seed dataset, and queues an explanatory warning toast.

### 3.3 Presentation, Visualizations & Accessibility

- **Explainable HOD Visuals:**
  - `FlattenProposalPanel.tsx`: Before→After headline comparison, 16-week dual-bar delta strip with per-week `±Xh` deltas, monotonic stepwise overload reduction sparkline, per-move impact readouts, plain-language rationale, and collapsible preserved fixed milestones list.
  - `WorkloadDistributionChart.tsx`: 16-week SVG spread chart (`Min → Median → P90 → Peak`, `Batch Avg` trendline, dashed cap line, optional before-flatten ghost peak markers, color-blind-safe shapes, keyboard/pointer week selection).
  - `WorkloadTimelineView.tsx`: 16-week cross-course Gantt-style lead-up ramp timeline with tapered effort bars, course/type/lock/search filters, severity icons, overloaded week shading, and Edit shortcuts into the Faculty composer.
- **Dialog Accessibility (`src/hooks/useDialogA11y.ts`):** Shared by `WeekDrilldownDrawer`, `StudentCurveModal`, and `SettingsModal`. Handles `Escape`-to-close, `document.body.style.overflow = 'hidden'` scroll locking, initial focus placement, `Tab` / `Shift+Tab` focus trap cycling, and restoring focus to the invoking trigger on close.
- **Table & Chart Alignment:** `Heatmap2DView` uses native `<td>` cells (via `React.Fragment`) instead of nested grid divs for exact column alignment and exposes `aria-sort` on all 5 sortable headers. Weekly bar charts in `Heatmap2DView` and `StudentView` place guide lines and the dashed cap line inside the exact inner relative bar container so heights align mathematically to pixels, wrapped in horizontal-scroll containers (`min-w-[520px]` / `min-w-[600px]`) for narrow viewports.
- **Color-Blind Safety:** Semantic hues (SyncLoad teal `#18B6A4`, amber `#f59e0b`, rose `#f43f5e`, SyncLoad electric cyan `#20C4E8`) are always paired with icons, diagonal/cross-hatch CSS patterns (`.pattern-safe`, `.pattern-warn`, `.pattern-danger`), or explicit text labels.

---

## 4. Lazy-Loaded 3D Pipeline & Bundle Architecture

All three WebGL viewports are imported dynamically with `React.lazy` + `Suspense`, letting Vite 8 emit separate asynchronous JavaScript chunks so 3D bundles load on demand:

- `HodView.tsx` → lazy-loads `SemesterSkyline3D` and `StudentConstellation3D` with `SkylineViewportSkeleton` fallback.
- `FacultyView.tsx` → lazy-loads `FacultyPreview3D` with a loading skeleton fallback.
- Non-3D views (`StudentView`, `Heatmap2DView`, `DataCsvView`) do not mount WebGL canvases unless the user switches to a 3D tab.
- `vite.config.ts` sets `build.chunkSizeWarningLimit = 1200` to accommodate the async Three.js + React Three Fiber chunk without hiding real warnings, and copies static brand SVGs from `public/` (`favicon.svg`, `syncload-icon.svg`, `syncload-logo-dark.svg`, `syncload-logo-light.svg`) directly into `dist/`.

Run `npm run build` locally to inspect current hashed asset sizes in `dist/assets/`.

**WebGL Safety Rules:**
- Zero `backdrop-filter` / `backdrop-blur` composited over WebGL canvases.
- `useWebGLStatus` detects missing WebGL contexts or software renderers and switches cleanly to the accessible 2D heatmap.
- Each 3D canvas is wrapped in `ErrorBoundary` to prevent shader/context faults from crashing the application.

---

## 5. Privacy, Data Boundaries & Input Safeguards

- **Synthetic Demo Accounts (Simulation Mode):** Role switching (`HOD Overview`, `Faculty`, `Student`) in Simulation Mode toggles among deterministic synthetic profiles generated from seed `20260501` — no sign-in or backend call is required.
- **Data Residency by Mode:**
  - *Simulation Mode:* Schedule edits, actual-hour logs, and settings stay strictly inside the user's browser under the legacy-compatible storage key `localStorage["cwr_state_v1"]` (retained so existing saved sessions remain valid).
  - *Live Data Mode:* Authenticated reads and writes connect to the provisioned Firebase Firestore database with Google Sign-In (`email_verified == true`) and server-enforced RBAC rules in `/firestore.rules`. Signing out clears in-memory live state without altering Simulation `localStorage`.
- **Bounded Validation Against Oversized Inputs:** CSV uploads are capped at **1 MB** raw file size and **`2,000` data rows** (`MAX_CSV_ROWS`). Persisted storage payloads are bounded at **`2,000` tasks** and **`10,000` logs**.
- **Safe Rendering & Spreadsheet Export:** React escapes all text bindings (`dangerouslySetInnerHTML` and `innerHTML` are never used). Exported CSV cells beginning with `=`, `+`, `-`, `@`, tab, or carriage return are prefixed with a leading single quote (`'`) to neutralize spreadsheet formula execution.
- **No Browser Popup Abuse:** Native `window.alert` and `window.open` are avoided so the application behaves reliably inside embedded iframes and static hosting previews.
