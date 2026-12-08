<p align="left">
  <img src="public/syncload-logo-dark.svg" alt="SyncLoad — Intelligent Academic Workload Optimization" width="380" />
</p>

# SyncLoad

> **Intelligent Academic Workload Optimization Platform**  
> **Detect. Analyze. Balance.**

[![Live App](https://img.shields.io/badge/Live%20App-Netlify-20C4E8?style=flat-square&logo=netlify&logoColor=101B35)](https://syncload05.netlify.app)
[![GitHub Repo](https://img.shields.io/badge/GitHub-SyncLoad-101B35?style=flat-square&logo=github)](https://github.com/202601110072-hub/SyncLoad)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict%20Mode-3178c6?style=flat-square&logo=typescript&logoColor=white)](#technology-stack)
[![Unit Tests](https://img.shields.io/badge/Vitest-59%20Passed-18B6A4?style=flat-square&logo=vitest&logoColor=white)](#testing--verification-status)

- **Live Application:** [https://syncload05.netlify.app](https://syncload05.netlify.app)
- **GitHub Repository:** [https://github.com/202601110072-hub/SyncLoad](https://github.com/202601110072-hub/SyncLoad)
- **Domain:** Higher Education Academic Operations

**SyncLoad** helps educational institutions identify academic deadline conflicts, analyze student workload patterns, and optimize assignment distribution to create balanced academic schedules across **HODs / coordinators**, **faculty**, and **students**.

All scheduling math runs in a **pure TypeScript engine** (`src/engine/`, zero React imports, verified by **59 Vitest unit tests** across 2 files) paired with lazy-loaded **React Three Fiber 3D visualizations** in a color-blind-safe dark interface.

**Technical Docs:** [System Architecture](docs/architecture.md) · [Database Schema & Security](docs/database-schema.md) · [Mathematical Model](docs/mathematical-model.md) · [Testing & Verification Report](docs/testing-report.md) · [Firestore Security Spec](security_spec.md)

---

### Table of Contents

- [Problem Statement](#problem-statement)
- [Proposed Solution](#proposed-solution)
- [Main Features and User Roles](#main-features-and-user-roles)
- [Demo Walkthrough](#demo-walkthrough)
- [Architecture Overview](#architecture-overview)
- [Mathematical Model and Optimization](#mathematical-model-and-optimization)
- [Database Architecture and Security Approach](#database-architecture-and-security-approach)
- [Technology Stack](#technology-stack)
- [Installation and Setup](#installation-and-setup)
- [Testing & Verification Status](#testing--verification-status)
- [Deployment](#deployment)
- [Screenshots](#screenshots)
- [Brand Identity & Assets](#brand-identity--assets)
- [Assumptions, Limitations & Future Scope](#assumptions-limitations--future-scope)

---

## Problem Statement

In colleges and universities, faculty members schedule assignments, lab records, projects, quizzes, and exams independently for their own courses. Nobody sees a student's combined cross-course workload until overload has already occurred.

Three root causes drive recurring academic overload peaks:

1. **No shared cross-course deadline view** — Faculty publish due dates without visibility into neighboring core or elective courses.
2. **Work accumulates *before* a due date** — Counting deadlines per week is misleading because effort ramps up across multiple days prior to submission (e.g., a 10-hour project due Monday mostly loads the *previous* week).
3. **Batch averages hide individual students** — Because students enroll in different elective combinations, a cohort's average weekly load can look completely safe while a specific elective subgroup exceeds 30+ hours in the same week.

---

## Proposed Solution

**SyncLoad** replaces reactive damage control with a shared workload coordination platform operating in **two strictly isolated modes** switched from the contextual workspace bar:

- **Simulation Mode (Offline-First):** Runs a deterministic synthetic CSE Semester 5 dataset (seed `20260501`) persisted locally in the browser (`localStorage`). Requires no login and never writes to the live database.
- **Live Data Mode (Database-Driven):** Connects to **Firebase Authentication (Google Sign-In)** and **Firebase Firestore** with server-enforced Role-Based Access Control (`/firestore.rules`), a 7-entity CSV importer, multi-facet analytics, and human-approved optimization with an immutable audit log.

Core capabilities across both modes:

- **Detect overload across ramped lead-up windows**, not just due-date counts.
- **Model workload per individual student** based on exact enrolled core and elective courses so hidden elective clusters surface immediately.
- **Warn faculty live *before* publishing** with ranked, calendar-aware alternative dates (`±moveWindowDays`, skipping weekends, campus holidays, and past dates).
- **Optimize the entire semester** via the greedy **Flatten Peaks** solver, shifting movable tasks while preserving fixed university exams (and requiring explicit HOD approval before writing in Live Data Mode).
- **Close the feedback loop with students** through `"This took me X hours"` actual-effort logging, recalibrating future course estimates via empirical-Bayes shrinkage.

---

## Main Features and User Roles

### 1. HOD / Coordinator (`HOD Overview`)

- **3D Semester Skyline (`SemesterSkyline3D`)** — 16 instanced architectural week-towers rendered procedurally with React Three Fiber, a floating weekly cap plane, translucent glow sleeves on overloaded segments above cap, diamond halos, hover tooltips, and click-to-drilldown interaction.
- **Metric Perspective Switcher** — Toggle towers live between **Peak Student**, **Batch Avg**, and **Overloaded Count** to expose hidden elective spikes that cohort averages disguise.
- **3D Student Constellation (`StudentConstellation3D`)** — Orbital 3D visualization grouping students by their exact elective combination and sliced by week, isolating overloaded elective subgroups above the cap disc.
- **Explainable "Flatten Peaks" Optimizer (`FlattenProposalPanel`)** — Greedy semester-level scheduler (up to 12 moves) with smooth staggered 3D wave animation, wireframe *"before"* ghost silhouettes, a 16-week **Before vs. After dual-bar delta strip**, a **monotonic stepwise relief sparkline**, per-move impact readouts (`−std-wks`, `−peak`, `−excess`, `Wfrom → Wto`), plain-language rationale, collapsible **preserved fixed milestones** list, honest **Unresolvable Constraints** diagnostics, **Before / After** replay toggle, and **Undo**.
- **Cohort Workload Spread Chart (`WorkloadDistributionChart`)** — 16-week SVG spread chart plotting `Min → Median → P90 → Peak` alongside the `Batch Avg` trendline, dashed weekly cap line, optional *Before-Flatten* ghost peak markers, and live hover/click drilldown.
- **Cross-Course Lead-Up Timeline (`WorkloadTimelineView`)** — 16-week Gantt-style timeline rendering tapered horizontal ramp bars ending on each task's due date, filterable by course, core/elective, movable/locked status, and search query, with one-click Edit into the Faculty composer.
- **4-Tier Deadline Intelligence & Multi-Facet Filters (`LiveAnalyticsAndRiskSection`)** — Classifies every semester week into `Low`, `Moderate`, `High`, or `Critical` risk with transparent contributing factors and an analytical indicator disclaimer; slices analytics by Department, Semester, Section, Subject, Academic Week, and Faculty.
- **Synchronized Drilldown Drawer & Student Curve Modal** — Slide-over week breakdown and 16-week personal SVG curve that stay synchronized with the active HOD preview perspective, using accessible dialog keyboard traps (`useDialogA11y`).
- **2D Accessible Heatmap & Sortable Table (`Heatmap2DView`)** — Full pattern-coded native HTML Elective Track × Week table matrix, aligned 16-week bar chart, and `aria-sort` sortable table, plus automatic fallback when WebGL is unavailable.
- **HOD Approval & Schedule Governance (ProposalReviewPanel)** — Converts Flatten Peaks optimization results into reviewable schedule proposals. HODs can inspect proposed deadline changes, compare before-and-after workload, and Approve or Reject changes with an optional reason. The official academic schedule is updated only after approval, ensuring institutional oversight and preventing unapproved changes.

### 2. Faculty (`Faculty`)

- **Deadline Composer with Live Clash Check** — Add or edit deadlines with instant cross-course impact calculation on every keystroke, quick effort presets (`2h`, `4h`, `6h`, `8h`, `12h`), lock/movable toggle with custom lock reason, and a one-click *"Load clash example (Wk 13)"* shortcut.
- **Real-Time 3D Mini Skyline Preview (`FacultyPreview3D`)** — Compact WebGL preview updating dynamically as hours or dates change, and previewing suggested alternative dates on hover.
- **Top 3 Ranked Alternative Dates** — Lexicographically ranked candidate dates inside `±moveWindowDays` (skipping weekends, campus holidays, and past dates) with exact over-cap counts, peak deltas, and excess hours, plus **Accept Date** or advisory *"Keep original date"* override.
- **Daily Lead-Up Ramp Chart** — Visualizes how calibrated effective hours distribute across the `N` days ending on the due date.
- **Scheduled Deadlines Table** — Displays estimated vs. calibrated effective hours, fixed-exam lock indicators, edit action (without double-counting the edited task), and delete protection on fixed tasks.

### 3. Student (`Student`)

- **Personal Workload Summary** — Four metric cards (Personal Peak Week, Overloaded Weeks, Overload Days `> dailyCapHours`, and Enrolled Courses composition). In Simulation Mode, switch across all 60 synthetic student profiles; in Live Data Mode, queries are strictly scoped to the signed-in student's assigned `linkedCode`.
- **16-Week Personal Load Chart** — Color-blind-safe pattern-coded bar chart computed strictly from the student's enrolled core and elective courses, with dashed weekly cap line and clickable week selection.
- **7-Day Daily Breakdown & Upcoming Overload Days** — Day-by-day effort bars with daily cap marker, per-course contribution breakdown, and clickable list of days exceeding the daily cap.
- **Actual-Effort Logging (`"This took me X hours"`)** — Inline numeric logging per task with instant calibration feedback showing the updated Bayesian shrinkage multiplier `k` (`before → after`).

### 4. Data & Administration (`Data & CSV`)

- **Multi-Table CSV Import Wizard (`AdvancedCsvImporter`)** — Imports all 7 academic entities (`Faculty → Students → Subjects → Enrollments → Assignments → Deadlines → Workload Records`) with drag-and-drop upload (1 MB cap, `2,000` rows max), auto-detected and customizable column mapping, downloadable `syncload_*_template.csv` templates, strict type/date validation, duplicate and foreign-key checks, exact physical line numbers, validated row preview, and chunked FK-safe Firestore batch writes.
- **Quick Task CSV & Semester Caps (`DataCsvView`)** — Single-file Zod-validated CSV importer/exporter (`syncload-deadlines.csv`, `syncload-template.csv`) with spreadsheet formula-injection protection, plus weekly/daily cap sliders, move window controls, per-type lead-up windows, and campus holiday management.
- **Database Status & Role Manager (`LiveRoleManager`)** — Displays live Firestore record counts, manual **Refresh**, an explicit HOD-only **10-document synthetic starter sample** loader, role/code assignment (`hod` / `faculty` / `student` + `linkedCode`), and the immutable **Optimization Approval Audit Log**.

---

## Demo Walkthrough

Open [https://syncload05.netlify.app](https://syncload05.netlify.app) (or `http://localhost:3000` locally) and click **Guided Demo** in the top bar. The walkthrough automatically runs in **Simulation Mode** so the live database is never altered.

| Step | View | What to Observe |
| :---: | :--- | :--- |
| **1** | **HOD Overview → 3D Skyline (Peak)** | Weeks **6** (`33.7h` peak) and **9** (`34.6h` peak) pierce the `25h` weekly cap because lead-up effort stacks across independent courses. |
| **2** | **HOD Overview → 3D Skyline (Batch Avg)** | Switching to **Batch Avg** makes **Week 11** look safe at **`20.8h`**, showing why cohort averages disguise individual overload. |
| **3** | **HOD Overview → 3D Constellation** | Slicing the constellation to **Week 11** isolates the **12 students** taking `EL-ML` (Machine Learning) + `OE-FIN` (Financial Engineering) rising above the cap disc at **`31.4h`**, while the other 48 students stay below. |
| **4** | **Faculty → Clash Check** | Draft a **6h** `CS302` Operating Systems assignment (*Virtual Memory Lab Assignment*) due Friday of Week 13 (`2026-11-06`). The live clash check flags **`24` students crossing the cap** (`29.1h` peak) and previews the spike in 3D. |
| **5** | **Faculty → Accept #1 Date** | Hover the top 3 alternatives to preview the 3D shift live, then accept rank **#1** (`Wed, Nov 11`, Week 14, `+5d` — skipping weekend and the Mon `2026-11-09` holiday). Overloaded students drop to **0**. |
| **6** | **HOD Overview → Flatten Peaks** | Run the greedy semester optimizer. **12 movable tasks** shift within `±5d` while both fixed exams (**Week 8** and **Week 16**) remain locked. Compare **Before / After** and test **Undo**. |
| **7** | **Student → Effort Logging** | Switch to `STU-01` (`ML + FinEng` track) and log **`11h` actual** against **`7h` estimated** on `T-23` (`CS302` assignment). Multiplier `k` updates live from **`1.00×` → `1.14×`**. |
| **8** | **Data & CSV (Optional Check)** | Export `syncload-deadlines.csv`, click **Test invalid CSV errors** to verify row-level Zod errors, or adjust caps and holidays to recompute the schedule live. |

> **Keyboard controls in Guided Demo:** `←` / `→` to step, `Esc` to exit. Use **Reset Simulation** anytime to restore the baseline dataset.

---

## Architecture Overview

SyncLoad separates UI rendering, Zustand state orchestration, Firebase persistence, and pure deterministic domain math into clean layers. See [`docs/architecture.md`](docs/architecture.md) for full diagrams and invariants.

```text
SyncLoad/
├── public/
│   ├── favicon.svg                         # Compact geometric SyncLoad favicon
│   ├── syncload-icon.svg                   # Standalone SyncLoad icon SVG
│   ├── syncload-logo-dark.svg              # Horizontal lockup (dark background)
│   └── syncload-logo-light.svg             # Horizontal lockup (light #F4F7FB background)
├── database/migrations/                    # Portable PostgreSQL / Supabase SQL migrations
│   ├── 001_initial_schema.sql              # 7 academic tables + profiles + approval log
│   ├── 002_rls_policies.sql                # Role-based Row-Level Security policies
│   └── 003_seed_synthetic_demo.sql         # Optional synthetic demo rows (no PII)
├── docs/
│   ├── architecture.md                     # Layered system architecture & lazy 3D pipeline
│   ├── database-schema.md                  # Dual Firestore + PostgreSQL schema & RBAC matrix
│   ├── mathematical-model.md               # Formal equations, invariants & worked examples
│   ├── testing-report.md                   # Automated test results & manual QA checklist
│   └── screenshots/
│       └── README.md                       # Real screenshot capture checklist (pending)
├── firestore.rules                         # Deployed Firebase Firestore security rules
├── firebase-blueprint.json                 # Intermediate schema & access blueprint
├── firebase-applet-config.json             # Provisioned Firebase client configuration
├── security_spec.md                        # Core security invariants & adversarial payload list
├── index.html                              # Entry HTML, meta tags, favicon & Google Fonts
├── metadata.json                           # Application metadata
├── package.json                            # Dependencies & scripts (name: syncload)
├── tsconfig.json                           # TypeScript strict mode configuration
├── vite.config.ts                          # Vite 8 + Tailwind CSS v4 configuration
└── src/
    ├── main.tsx                            # React 19 mount
    ├── App.tsx                             # Sticky 3-zone top bar, role routing, footer & modals
    ├── index.css                           # SyncLoad palette tokens & color-blind-safe patterns
    ├── config/
    │   └── brand.ts                        # Centralized SyncLoad copy, palette, assets & URLs
    ├── lib/
    │   ├── firebase.ts                     # Firebase Auth + named Firestore initialization
    │   └── liveDb.ts                       # Bounded queries, chunked FK-safe batches & audit log
    ├── store/
    │   └── useRadarStore.ts                # Zustand v5 store with Simulation/Live isolation
    ├── hooks/
    │   ├── useAnimatedNumber.ts            # Tabular counter interpolation
    │   ├── useDialogA11y.ts                # Escape close, scroll lock, focus trap & restore
    │   └── useWebGLStatus.ts               # WebGL capability & software-renderer guard
    ├── engine/                             # Pure TypeScript mathematical core (zero React)
    │   ├── types.ts                        # Domain data model & report interfaces
    │   ├── config.ts                       # Caps, lead windows, holidays, seed (20260501)
    │   ├── prng.ts                         # Deterministic Mulberry32 PRNG
    │   ├── dateUtils.ts                    # Strict UTC ISO date math & candidate filters
    │   ├── seed.ts                         # Synthetic CSE Semester 5 dataset generator
    │   ├── spread.ts                       # (i + 1)^1.5 lead-up ramp spreading
    │   ├── calibration.ts                  # Empirical-Bayes shrinkage calibration k
    │   ├── load.ts                         # Per-student load & hidden elective spike detection
    │   ├── clash.ts                        # Unified-window clash check & lexicographic ranking
    │   ├── optimizer.ts                    # Greedy Flatten Peaks solver (Float64Array deltas)
    │   ├── metrics.ts                      # Dynamic headline KPI calculators
    │   ├── csv.ts                          # RFC 4180 single-file task CSV validator/exporter
    │   ├── multiCsv.ts                     # 7-entity relational CSV validator & column mapper
    │   ├── liveAdapter.ts                  # Relational 7-table adapter & 10-doc starter bundle
    │   ├── analytics.ts                    # Multi-facet filter slicing & concentration bands
    │   ├── intelligence.ts                 # Deterministic 4-tier deadline risk classifier
    │   ├── persistence.ts                  # Strict Zod validator for localStorage payloads
    │   ├── index.ts                        # Engine barrel exports
    │   ├── engine.test.ts                  # 48 Vitest unit tests (core math & CSV)
    │   └── v2.test.ts                      # 11 Vitest unit tests (live adapter, 7-table CSV, risk)
    └── components/
        ├── SyncLoadLogo.tsx                # Custom geometric Intelligent Balanced Calendar SVG
        ├── AboutBrandModal.tsx             # Brand lockup preview (dark/light) & SVG downloads
        ├── ModeAndAuthBar.tsx              # Simulation / Live mode switcher & Google Auth bar
        ├── GuidedDemoOverlay.tsx           # 8-step interactive walkthrough dock
        ├── ErrorBoundary.tsx               # Graceful error boundary for workspaces & 3D views
        ├── ui/StatePrimitives.tsx          # Empty balance state & 3D skyline skeleton
        ├── scene/                          # Lazy-loaded via React.lazy + Suspense
        │   ├── sceneUtils.ts               # SyncLoad 3D palette, procedural textures & room env
        │   ├── SemesterSkyline3D.tsx       # 16-week instanced 3D skyline & wave animation
        │   ├── StudentConstellation3D.tsx  # Orbital elective-cluster 3D student view
        │   └── FacultyPreview3D.tsx        # Real-time compact clash & hover-preview skyline
        └── views/
            ├── HodView.tsx                 # HOD dashboard, KPIs, focus week & tabbed visuals
            ├── FlattenProposalPanel.tsx    # Explainable proposal, delta strip & live approval
            ├── WorkloadDistributionChart.tsx # 16-week Min/Med/P90/Peak SVG spread chart
            ├── WorkloadTimelineView.tsx    # Cross-course tapered lead-up ramp timeline
            ├── LiveAnalyticsAndRiskSection.tsx # Multi-facet filters, risk tiers & faculty load
            ├── Heatmap2DView.tsx           # Accessible pattern-coded matrix & sortable table
            ├── FacultyView.tsx             # Deadline composer, clash verdict & top-3 dates
            ├── StudentView.tsx             # Personal weekly/daily chart & effort logging
            ├── DataCsvView.tsx             # Quick CSV import/export, caps & campus holidays
            ├── AdvancedCsvImporter.tsx     # 7-entity drag-and-drop CSV import wizard
            ├── LiveRoleManager.tsx         # Live record counts, RBAC roles & audit history
            ├── WeekDrilldownDrawer.tsx     # Preview-synced week detail drawer
            ├── StudentCurveModal.tsx       # Preview-synced 16-week student curve dialog
            └── SettingsModal.tsx           # Quick cap & reduced-motion settings dialog
```

---

## Mathematical Model and Optimization

All domain calculations reside in `src/engine/` with zero React imports. See [`docs/mathematical-model.md`](docs/mathematical-model.md) for full equations and proofs.

1. **Lead-Up Ramp Spreading (`spread.ts`):** Each task spreads its `effectiveHours` over `N` calendar days ending on `dueDate` (`quiz`: 3d, `labRecord`: 4d, `assignment`: 5d, `exam`: 7d, `project`: 10d) using normalized weights:
   ```text
   raw_i    = (i + 1)^1.5        (i = 0 .. N - 1, where i = N - 1 is dueDate)
   weight_i = raw_i / sum(raw)
   hours_i  = effectiveHours * weight_i
   ```
   *Worked example (3-day quiz, `6.0h`, due Wed Sep 2):* Mon `0.66h` (`11.1%`), Tue `1.88h` (`31.3%`), Wed `3.46h` (`57.6%`) → exact sum `6.00h`.

2. **Bayesian Shrinkage Calibration (`calibration.ts`):** For each `(courseId, taskType)` pair with `n` valid positive student actual-hour logs (`r_j = actual_j / estimate_j`), prior weight `m = 3`:
   ```text
   k = clamp( (n * median(r) + m * 1.0) / (n + m), 0.5, 2.5 )
   effectiveHours = effortHours * k
   ```
   *Worked example:* One `11h` log on a `7h` `CS302` assignment (`r ≈ 1.571`) adjusts `k` gently from `1.00×` to `1.14×`.

3. **Per-Student Load & Hidden Elective Spikes (`load.ts`):** Aggregates each student's enrolled core + elective loads per UTC day and Monday–Sunday week (`dailyCapHours = 6h`, `weeklyCapHours = 25h`). A week is flagged as a hidden elective spike (`isHiddenCrunch`) when `batchAvgHours <= weeklyCapHours` while `>= 3` individual students exceed `weeklyCapHours`.

4. **Symmetric Live Clash Check (`clash.ts`):** Evaluates candidate dates inside `±moveWindowDays` (skipping UTC weekends, campus holidays, past dates, and out-of-term dates) over a single unified week window, ranked lexicographically by: `(1) students over cap, (2) peak weekly load, (3) total excess hours, (4) |day offset|, (5) ISO date ascending`.

5. **Greedy Flatten Peaks Optimizer (`optimizer.ts`):** Capped at `12` moves using flat `Float64Array` delta buffers re-synced after each accepted move. Fixed assessments (`movable: false`) are never modified. On the seeded CSE Semester 5 baseline (`60` students, `12` courses, `43` tasks, `2` fixed exams, seed `20260501`):

| Metric | Baseline (Before) | After Flatten Peaks | Delta |
| :--- | :---: | :---: | :---: |
| **Peak Weekly Load** | `34.64h` (Wk 9) | **`21.03h`** (Wk 9) | **`−13.61h`** |
| **Unique Students Over Cap** | `60` | **`0`** | **`−60`** |
| **Overloaded Student-Weeks** | `132` | **`0`** | **`−132`** |
| **Overload Weeks (`>25h`)** | `3` (Wks 6, 9, 11) | **`0`** | **`−3`** |
| **Hidden Elective Overload Weeks** | `1` (Wk 11, 12 students) | **`0`** | **`−1`** |
| **Total Excess Weekly Hours** | `1,166.90h` | **`0.00h`** | **`−1,166.90h`** |
| **Distinct Tasks Moved** | `0` | **`12`** | — |
| **Fixed University Exams Moved** | `0` | **`0`** | Locked invariant |

---

## Database Architecture and Security Approach

SyncLoad keeps **Simulation Mode** and **Live Data Mode** strictly isolated in memory and storage. Full field specs and the RBAC matrix live in [`docs/database-schema.md`](docs/database-schema.md) and [`security_spec.md`](security_spec.md).

| Mode | Storage Backend | Auth & Access Control | Isolation Guarantee |
| :--- | :--- | :--- | :--- |
| **Simulation Mode** | Browser `localStorage` (`cwr_state_v1`, validated on startup with Zod) | No login — switches among synthetic demo accounts (seed `20260501`) | Never reads or writes Firestore; Guided Demo auto-switches here |
| **Live Data Mode** | **Firebase Firestore** (7 academic collections + `users`, `admins`, `optimization_proposals`) | **Firebase Auth (Google Sign-In)** with `email_verified == true` and server-enforced `/firestore.rules` | In-memory snapshots isolate live records from local simulation state; sign-out clears live state |
| **External SQL (Optional)** | Portable PostgreSQL / Supabase DDL & RLS scripts in `/database/migrations/` | Role-based PostgreSQL RLS policies (`002_rls_policies.sql`) | Reference migration files only — no external Supabase instance is wired at runtime |

**Key security & integrity guardrails:**
- **Default-deny** Firestore security rules with strict field whitelisting (`keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`), ID format regex validation, and server timestamp checks.
- **PII isolation:** User email addresses live only in `users/{uid}/private/info` (readable only by owner or verified HOD; list denied).
- **No self-assigned privilege:** Self-registered accounts start as `student` with empty `linkedCode`; only a verified HOD may assign `faculty` / `hod` roles or link codes.
- **Referential integrity & batch chunking:** Foreign keys verified via `existsAfter` / `getAfter` in rules; client batch importer chunks FK-checked writes to `<= 6` docs per batch to stay within Firestore's 20-lookup rule limit.
- **Human-approved live optimization:** In Live Data Mode, Flatten Peaks **never** alters database deadlines automatically; HOD users must explicitly confirm updates via an approval modal that records an immutable entry in `optimization_proposals`.
- **Internal identifiers preserved intentionally:** `firebase-applet-config.json` keeps the provisioned immutable Firestore `firestoreDatabaseId` (`ai-studio-crunchweekradar-ccebdff0-d4eb-4572-b6e3-ebac7e443212`), and Simulation Mode retains `localStorage["cwr_state_v1"]` so existing saved browser sessions stay backward-compatible.

> **Privacy Notice:** All built-in demo datasets and CSV templates use synthetic, anonymized identifiers (`STU-01`, `FAC-01`). Do not upload real student PII without institutional authorization and a dedicated security review.

---

## Technology Stack

| Layer | Technology |
| :--- | :--- |
| **UI Framework** | React 19 (`^19.0.1`), TypeScript (`^7.0.2`, `strict: true`) |
| **Build Tool** | Vite 8 (`^8.3.0`) |
| **Styling & Typography** | Tailwind CSS v4 (`^4.3.3`), SyncLoad brand tokens (`#101B35`, `#20C4E8`, `#18B6A4`), `Plus Jakarta Sans` & `JetBrains Mono` |
| **3D Visualization** | Three.js (`^0.187.0`), React Three Fiber v9 (`^9.1.2`), `@react-three/drei` v10 (`^10.0.7`) |
| **State & Persistence** | Zustand v5 (`^5.0.3`), Zod-validated `localStorage` (`cwr_state_v1`), Firebase SDK (`^13.4.0` — Auth + Firestore) |
| **Validation** | Zod v3 (`^3.24.2`) |
| **Icons & Brand Assets** | Lucide React (`^0.546.0`) + custom SyncLoad SVG marks (`SyncLoadLogo.tsx`, `public/*.svg`) |
| **Testing & Rules Lint** | Vitest v5 (`^5.1.2`), ESLint (`^10.16.0`) with `@firebase/eslint-plugin-security-rules` |

---

## Installation and Setup

### Prerequisites

- **Node.js** `v18+` (developed and verified on Node `v22`) and **npm**

### Local Development

```bash
# 1. Clone the repository
git clone https://github.com/202601110072-hub/SyncLoad.git
cd SyncLoad

# 2. Install dependencies
npm install

# 3. Start the development server on http://localhost:3000
npm run dev
```

No environment variables or API keys are required to run **Simulation Mode** locally. **Live Data Mode** uses the client configuration in `firebase-applet-config.json` (ensure your deployment domain is added under **Firebase Console → Authentication → Settings → Authorized domains** if hosting on a custom/Netlify origin).

### Production Build & Preview

```bash
# Build static production assets into dist/
npm run build

# Preview the production bundle locally
npm run preview
```

---

## Testing & Verification Status

SyncLoad separates **automatically verified checks** from **manual browser workflows that still require interactive verification**. Full details and checklists are in [`docs/testing-report.md`](docs/testing-report.md).

```bash
# Run all 59 Vitest unit tests once
npm test

# Strict TypeScript type-check (tsc --noEmit)
npm run lint

# Validate Firestore security rules
npx eslint firestore.rules

# Production build check
npm run build
```

### Automated Unit Test Suites (59 / 59 Passed)

- **`src/engine/engine.test.ts` — 48 tests (9 suites):** Lead-up spreading (5), shrinkage calibration & clamping (8), deterministic seed & hidden elective spike detection (5), UTC date utilities & candidate filtering (4), symmetric clash check & lexicographic ranking (5), Flatten Peaks greedy optimizer (5), single-file CSV RFC 4180/Zod/formula-injection validation (10), headline metrics (2), and persisted `localStorage` payload validation (4).
- **`src/engine/v2.test.ts` — 11 tests (5 suites):** Live data relational adapter & 10-doc starter bundle (3), 7-entity multi-table CSV validation & FK/duplicate/line-number checks (3), multi-facet live analytics & concentration bands (1), 4-tier deadline intelligence & disclaimer (2), and explainable Flatten Peaks unresolvable constraint diagnostics (2).

### Verified vs. Pending Manual Verification

| Workflow / Check | Status | Notes |
| :--- | :---: | :--- |
| 59 engine & adapter unit tests (`npx vitest run`) | **Verified (PASS)** | 48 in `engine.test.ts` + 11 in `v2.test.ts` |
| TypeScript strict check (`tsc --noEmit`) | **Verified (PASS)** | 0 errors |
| Production build (`vite build`) | **Verified (PASS)** | Clean bundle including `public/*.svg` assets in `dist/` |
| Firestore rules lint (`npx eslint firestore.rules`) | **Verified (PASS)** | 0 errors, 0 warnings |
| Static safety grep (`src/`) | **Verified (PASS)** | 0 unsafe HTML injection, popup, or prohibited CSS patterns |
| Firestore rules deployment | **Verified (Deployed)** | Deployed previously to database `ai-studio-crunchweekradar-ccebdff0-d4eb-4572-b6e3-ebac7e443212` (rules file untouched in audit) |
| Live Google Sign-In popup & RBAC role promotion | **Pending Manual Check** | Requires interactive browser session & authorized Firebase domain |
| Live Firestore starter seed, 7-table CSV write batches & approval audit log | **Pending Manual Check** | Not executed automatically in headless tests |
| Live Netlify deployment (`https://syncload05.netlify.app`) smoke test | **Pending Manual Check** | Verify after pushing latest commits & adding Netlify domain to Firebase Auth |
| Real application screenshots (`docs/screenshots/`) | **Pending Capture** | See [`docs/screenshots/README.md`](docs/screenshots/README.md) |

---

## Deployment

SyncLoad builds to a static Single Page Application in `dist/`:

- **Live Netlify Site:** [https://syncload05.netlify.app](https://syncload05.netlify.app)
- **Build Command:** `npm run build` · **Publish Directory:** `dist`

### Updating the GitHub Repository "About" Section (Manual Step)

GitHub repository metadata cannot be modified from repository source files. Update it directly on GitHub:

1. Open [https://github.com/202601110072-hub/SyncLoad](https://github.com/202601110072-hub/SyncLoad).
2. Click the gear icon next to **About** (top right of the repository page).
3. Set **Description** to: `Intelligent Academic Workload Optimization Platform — Detect. Analyze. Balance.`
4. Set **Website** to: `https://syncload05.netlify.app`
5. Click **Save changes**.

---

## Screenshots

> **Status: Pending real browser capture.** No fake or AI-generated mockup screenshots are included. See [`docs/screenshots/README.md`](docs/screenshots/README.md) for the exact capture checklist and instructions once real screenshots are captured from the running app.

| # | Planned Capture | Target File | Status |
| :---: | :--- | :--- | :---: |
| **1** | HOD 3D Semester Skyline (Peak Load, Weeks 6, 9, and hidden Week 11) | `docs/screenshots/01-hod-skyline.png` | Pending capture |
| **2** | Flatten Peaks Proposal (Before/After delta strip, sparkline & 3D ghosts) | `docs/screenshots/02-flatten-peaks.png` | Pending capture |
| **3** | 3D Student Constellation (Week 11 — 12 overloaded `EL-ML + OE-FIN` students) | `docs/screenshots/03-student-constellation.png` | Pending capture |
| **4** | Faculty Live Clash Check (verdict card, 3D mini skyline & top 3 dates) | `docs/screenshots/04-faculty-clash-check.png` | Pending capture |
| **5** | Student Personal Workload & Effort Calibration Logging | `docs/screenshots/05-student-workload.png` | Pending capture |
| **6** | 2D Accessible Pattern Heatmap & Cohort Spread Chart | `docs/screenshots/06-heatmap-distribution.png` | Pending capture |
| **7** | 7-Entity Multi-Table CSV Importer & Validation Errors | `docs/screenshots/07-csv-importer.png` | Pending capture |
| **8** | About SyncLoad Brand Modal (Dark & Light Lockups) | `docs/screenshots/08-about-brand-lockups.png` | Pending capture |

---

## Brand Identity & Assets

- **Logo Concept:** *The Intelligent Balanced Calendar* — a custom geometric SVG uniting a calendar frame, two integrated clockwise synchronization arc arrows, three balanced horizontal workload bars, and an optimization checkmark.
- **Included Assets:** [`public/syncload-icon.svg`](public/syncload-icon.svg) · [`public/syncload-logo-dark.svg`](public/syncload-logo-dark.svg) · [`public/syncload-logo-light.svg`](public/syncload-logo-light.svg) · [`public/favicon.svg`](public/favicon.svg)
- **Color Palette:** Midnight Navy `#101B35` · Electric Cyan `#20C4E8` · Teal `#18B6A4` · White `#FFFFFF` · Soft Background `#F4F7FB`

---

## Assumptions, Limitations & Future Scope

### Current Limitations & Assumptions

- **Heuristic Optimization Bounds:** Flatten Peaks uses a deterministic greedy heuristic capped at `12` moves within each task's `±moveWindowDays` window rather than an exact integer linear program (ILP), prioritizing speed and step-by-step explainability.
- **Configurable Defaults:** Default caps (`6h/day`, `25h/week`, `±5d`), ramp exponent (`1.5`), Bayesian shrinkage prior (`m = 3`), and lead-up windows are sensible starting defaults intended for per-department calibration.
- **Advisory Governance Model:** Faculty retain final scheduling authority; clash warnings and suggested alternative dates can be accepted or overridden.
- **Automated Test Scope:** Automated tests cover the pure TypeScript calculation, adapter, validation, analytics, intelligence, and optimizer engine (`59` tests). End-to-end browser and live Firebase Auth/Firestore integration workflows are verified manually.
- **Firebase Auth Domain Requirement:** Google Sign-In in Live Data Mode only works on domains explicitly authorized in the Firebase project's Authentication settings (e.g., `syncload05.netlify.app` must be listed for Live Data Mode on Netlify; Simulation Mode works everywhere with zero auth).

### Future Scope *(not currently implemented)*

- **LMS & Calendar Integrations:** Two-way sync with Canvas, Moodle, Google Classroom, or iCal/Google Calendar feeds.
- **Reschedule Notification Workflows:** Automated email/in-app approval requests between HODs and course faculty when proposing shifts.
- **Cross-Department Shared Open Electives:** Modeling overlapping enrollments across multiple engineering and humanities departments simultaneously.
- **Additional Scheduling Constraints:** Faculty unavailability blocks, prerequisite task ordering, weekend weight attenuation, and an optional exact MILP/CP-SAT solver mode.
- **Automated UI & E2E Tests:** Playwright / React Testing Library coverage on top of the existing **59** engine unit tests.
