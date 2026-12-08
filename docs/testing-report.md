# SyncLoad — Testing & Verification Report

> Evidence-based verification summary for **SyncLoad** (*Intelligent Academic Workload Optimization Platform*).  
> Live Application: [https://syncload05.netlify.app](https://syncload05.netlify.app) · Repository: [https://github.com/202601110072-hub/SyncLoad](https://github.com/202601110072-hub/SyncLoad)  
> Automated results below reflect commands actually executed against this repository. Interactive browser flows, Google Sign-In popups, live Firestore write tests, live Netlify verification, and screenshot captures are **explicitly marked as pending manual verification**.

---

## 1. Automated Verification Summary

| Check | Command / Action | Status | Exact Verified Result |
| :--- | :--- | :---: | :--- |
| **Unit Tests** | `npx vitest run` | **PASS** | **2 test files passed · 59 / 59 tests passed** (`src/engine/engine.test.ts`: 48 tests, `src/engine/v2.test.ts`: 11 tests, Vitest `v5.1.2`) |
| **Firestore Security Rules Lint** | `npx eslint firestore.rules` | **PASS** | **0 errors · 0 warnings** (`@firebase/eslint-plugin-security-rules`) |
| **TypeScript Strict Check** | `npm run lint` (`tsc --noEmit`) | **PASS** | **0 errors** (`strict: true`) |
| **Production Build** | Vite production build (`npm run build` / `compile_applet`) | **PASS** | Compiled cleanly; `public/*.svg` assets emitted into `dist/` |
| **Static Safety Hygiene Scan** | Pattern grep on `src/` | **PASS** | **0 unsafe matches** (`dangerouslySetInnerHTML`, `innerHTML`, `window.alert`, `window.open`, `animate-pulse`, `border-l-4`, `backdrop-blur`) |
| **Firestore Rules Deployment** | Firebase rules deploy *(prior database upgrade phase)* | **DEPLOYED** | Deployed to named database `ai-studio-crunchweekradar-ccebdff0-d4eb-4572-b6e3-ebac7e443212` *(immutable resource ID; `/firestore.rules` was not altered during the rebrand/audit)* |

---

## 2. Mode & Live Database Verification Boundary

| Area | Mode | Verified Automatically? | Verification Notes |
| :--- | :--- | :---: | :--- |
| Pure scheduling math, clash check, greedy optimizer, calibration | Both | **Yes** | Covered directly by 48 unit tests in `engine.test.ts` + 2 constraint tests in `v2.test.ts` |
| Simulation seed generation & `localStorage["cwr_state_v1"]` Zod validation | Simulation | **Yes** | Covered by `engine.test.ts` suites 3 and 9 |
| 7-table CSV parsing, column mapping, FK checks & duplicate detection | Live / Multi-CSV | **Yes** | Covered by `v2.test.ts` (in-memory adapter + template round-trip) |
| Firestore security rules static syntax & rule audit | Live | **Yes** | `npx eslint firestore.rules` returned 0 errors, 0 warnings |
| Google Sign-In popup & Firebase Auth session persistence | Live | **No — Manual** | Requires interactive browser session & authorized origin domain |
| Live Firestore read/write batches (`liveDb.ts`), starter sample, RBAC role promotion | Live | **No — Manual** | Not run against live Firestore in headless unit tests |
| Live HOD Flatten Peaks approval write & immutable `optimization_proposals` doc | Live | **No — Manual** | UI & rule logic implemented, requires live browser verification |
| Netlify live hosting (`https://syncload05.netlify.app`) runtime check | Deployed | **No — Manual** | Verify live site in browser after pushing latest commits |

---

## 3. Unit Test Suite Breakdown (59 Tests Total)

All 59 tests execute against the pure TypeScript engine (`src/engine/`) with zero React imports and zero mocks of core math logic.

### 3.1 Core Workload & Optimizer Suite (`src/engine/engine.test.ts` — 48 tests)

| # | Suite Name | Tests | Key Behaviors Verified |
| :---: | :--- | :---: | :--- |
| **1** | Lead-up spreading algorithm | **5** | Weight normalization to `1.0` across all 5 task types; strictly increasing `(i + 1)^1.5` ramp; exact conservation of `effectiveHours`; custom `leadDays`; zero/negative effort safety without `NaN`. |
| **2** | Shrinkage calibration & clamping | **8** | `k = 1.0` with no logs; odd/even medians; Bayesian shrinkage (`m = 3`); `(courseId, taskType)` isolation; `[0.5, 2.5]` clamping; `NaN`/`Infinity` fallback; rejection of zero/negative/non-finite logs. |
| **3** | Deterministic seed data & hidden overload detection | **5** | Byte-identical generation; 60 students, 12 courses, 9 faculty, 43 tasks, 2 fixed exams; batch overload weeks (Wks 6 & 9); hidden 12-student `EL-ML` + `OE-FIN` overload in Wk 11; weekly order invariant (`min <= median <= P90 <= peak`). |
| **4** | Date utilities & candidate filtering | **4** | Strict UTC calendar validation (rejects `2026-02-30`); weekend detection; candidate filtering skipping weekends, holidays, and past dates; Monday-anchored week indexing. |
| **5** | Clash check & lexicographic ranking | **5** | 5-tier lexicographic ranking; Wk 13 clash detection with top 3 valid alternatives; no double-counting when editing; past-date severity elevation; symmetric scoring window. |
| **6** | Flatten Peaks greedy optimizer | **5** | Reduces seeded overload within 12 moves with plain-language reasons; fixed (`movable: false`) immutability; no regression on balanced/locked schedules; strictly monotonic non-increasing objective; exact per-step `distinctMoved`. |
| **7** | Single-file CSV import/export validation | **10** | Lossless round-trip of 43 tasks; empty/header/field/date/duplicate rejection; spreadsheet formula-injection guard (`'=CMD...`); exact physical line numbers across blank lines; advisory warnings; `MAX_CSV_ROWS` (`2,000`) limit; downloadable template round-trip. |
| **8** | Headline metrics computation | **2** | Safe zeroed metrics on empty task sets; dynamic recomputation on `weeklyCapHours` changes. |
| **9** | Persisted `localStorage` payload validation | **4** | Valid payload acceptance; version/date/course/effort/duplicate rejection; orphaned log cleanup; safe fallback for invalid active demo IDs. |

### 3.2 SyncLoad Live Data & Intelligence Suite (`src/engine/v2.test.ts` — 11 tests)

| Suite Name | Tests | Key Behaviors Verified |
| :--- | :---: | :--- |
| **Live Data Adapter (`liveAdapter.ts`)** | **3** | Compact starter bundle stays strictly at 10 documents (`<= 10` budget); accurate relational join across all 7 tables plus counting of unscheduled assignments; clean empty-database adaptation. |
| **Multi-Table CSV Validation (`multiCsv.ts`)** | **3** | Lossless template round-trip across all 7 tables in strict FK dependency order (`faculty → students → subjects → enrollments → assignments → deadlines → workload_records`); custom header names via explicit column mapping; exact physical line numbers for in-file duplicates, DB duplicates, `allowUpdateExisting`, missing fields, impossible calendar dates, and FK violations. |
| **Live Analytics & Multi-Facet Filters (`analytics.ts`)** | **1** | Filter option extraction, single-subject slice recomputation through real engine, concentration bands summing exactly to `totalStudents`, faculty share distribution summing to `100%`. |
| **4-Tier Deadline Intelligence (`intelligence.ts`)** | **2** | Transparent `low` / `moderate` / `high` / `critical` week classification with explicit factor explanations and analytical indicator disclaimer; all-`low` classification on empty schedules. |
| **Explainable Flatten Peaks Constraints (`optimizer.ts`)** | **2** | Honest `unresolvableConstraints` diagnostics when all overloaded tasks are locked (`improved: false`); per-move `feasible`, `originalWeekPeakHours`, `proposedWeekPeakHours`, and `constraintsChecked` metadata on improving runs. |

---

## 4. Firestore Rules Security & Audit Notes

- Audited against 10 core data invariants and 12 adversarial payloads documented in [`/security_spec.md`](../security_spec.md).
- Authenticated `allow list` rules on `faculty`, `subjects`, `assignments`, and `deadlines` avoid static-unprovable `existing().<field> is string` assertions so bounded `getDocs(..., limit(500))` list queries work properly.
- Verified with `npx eslint firestore.rules` (0 errors, 0 warnings); file was left unmodified during the SyncLoad rebrand and submission audit.
- Review and harden `/firestore.rules` before sharing externally or connecting real institutional records.

---

## 5. Manual Verification Checklist (Pending)

Complete these interactive checks before final hackathon judging:

- [ ] **GitHub About Metadata:** On [https://github.com/202601110072-hub/SyncLoad](https://github.com/202601110072-hub/SyncLoad), set **Website** to `https://syncload05.netlify.app` and update the repository description.
- [ ] **Live Netlify Deployment:** Confirm latest SyncLoad build is live at [https://syncload05.netlify.app](https://syncload05.netlify.app), browser title reads `SyncLoad | Intelligent Academic Workload Optimization`, and `/favicon.svg` displays cleanly.
- [ ] **Mode Isolation:** Switch between **Simulation Mode** and **Live Data Mode**; verify edits in Simulation Mode never touch Live Firestore and signing out clears Live state without modifying Simulation `localStorage`.
- [ ] **Firebase Auth Domain & Google Sign-In:** Add `syncload05.netlify.app` to Firebase Authorized Domains if using Live Data Mode on Netlify; sign in as bootstrapped HOD (`202601110072@mitaoe.ac.in`), verify `HOD Admin` badge, and confirm non-admin accounts default to `student` with empty `linkedCode`.
- [ ] **Live Starter Sample & Refresh:** In an empty Live database as HOD, click **Load Starter Sample (10 docs)**, click **Refresh**, and confirm counts (`1 faculty, 1 student, 2 subjects, 2 enrollments, 2 assignments, 2 deadlines`) populate across views.
- [ ] **7-Table CSV Importer (Live Writes):** Download `syncload_*_template.csv` templates, test drag-and-drop, column mapping, intentional date/FK/duplicate rejection with exact line numbers, and clean batch import into Firestore.
- [ ] **HOD Flatten Peaks Live Approval Modal:** Run **Flatten Peaks** in Live Data Mode, confirm database deadlines do **not** change automatically, open **Review & Approve for Database**, verify keyboard focus trap (`Tab`/`Escape`), approve, and confirm the immutable entry in `optimization_proposals`.
- [ ] **Interactive Filters & WebGL / 2D Fallback:** Test multi-facet filters, **Deadline Intelligence** & **Analytics & Faculty** tabs, 3D Skyline/Constellation/Faculty preview, mobile horizontal scroll (`375px`), About SyncLoad modal light/dark lockups, and WebGL-disabled 2D fallback.
- [ ] **Real Screenshots:** Capture real browser screenshots into [`docs/screenshots/`](screenshots/README.md) and update the image links in `README.md`.
