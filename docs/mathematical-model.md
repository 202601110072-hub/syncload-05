# SyncLoad — Mathematical Model & Optimization Specification

> Formal specification of every calculation implemented in `src/engine/` (zero React imports, deterministic TypeScript `strict: true`).  
> Live Application: [https://syncload05.netlify.app](https://syncload05.netlify.app) · Repository: [https://github.com/202601110072-hub/SyncLoad](https://github.com/202601110072-hub/SyncLoad)  
> All baseline figures below were verified against seed `20260501` (**CSE Semester 5 — Autumn 2026**, 60 students, 12 courses, 43 tasks, 3 initial logs).

---

## 1. Domain Notation

| Symbol | Type / Default | Definition |
| :---: | :--- | :--- |
| $S$ | $\|S\| = 60$ | Set of enrolled students (`CSE-5A`: 30, `CSE-5B`: 30). |
| $C$ | $\|C\| = 12$ | Set of courses (6 core, 3 dept electives, 3 open electives). Each student $s \in S$ enrolls in $C_s \subseteq C$ ($\|C_s\| = 8$). |
| $T$ | $\|T\| = 43$ | Set of scheduled tasks. Each task $t \in T$ has course $c_t$, type $\tau_t \in \{\text{assignment}, \text{labRecord}, \text{project}, \text{quiz}, \text{exam}\}$, estimated effort $E_t > 0$, due date $d_t$ (UTC ISO `YYYY-MM-DD`), and mutability flag $m_t \in \{\text{true}, \text{false}\}$. |
| $W$ | $16$ weeks | Semester weeks $w \in \{1, \dots, 16\}$, Monday–Sunday anchored at `semesterStartDate = 2026-08-10`. |
| $K_{\text{day}}$ | `6.0` h | Daily workload cap (`dailyCapHours`). |
| $K_{\text{week}}$ | `25.0` h | Weekly workload cap (`weeklyCapHours`). |
| $\Delta_{\max}$ | `5` days | Maximum shift radius around a task's original due date (`moveWindowDays`). |
| $H$ | 5 dates | Set of configured campus holidays (`2026-08-15`, `2026-09-07`, `2026-10-02`, `2026-10-20`, `2026-11-09`). |
| $d_{\text{ref}}$ | `2026-08-10` | Reference date used to distinguish past dates (`referenceDate`). |

---

## 2. Bayesian Shrinkage Effort Calibration (`src/engine/calibration.ts`)

Faculty initial effort estimates $E_t$ often differ systematically from actual student completion times. Rather than adjusting estimates from a single noisy report, SyncLoad calibrates each `(courseId, taskType)` pair independently using **empirical-Bayes shrinkage** toward a neutral prior of $1.0\times$.

### 2.1 Log Filtering
For a pair $(c, \tau)$, consider only valid logs $\ell$ matching a task $t$ with $(c_t, \tau_t) = (c, \tau)$ where:
- $E_t > 0$ and finite
- $h_\ell > 0$ and finite (zero, negative, `NaN`, and `Infinity` logs are ignored consistently with the Student UI validation)

Each valid log yields an observed ratio:

$$r_\ell = \frac{h_\ell}{E_t}$$

### 2.2 Shrinkage Multiplier Formula
Let $n$ be the number of valid ratios $\{r_1, \dots, r_n\}$ for pair $(c, \tau)$, and let $m = 3$ be the prior pseudo-count (`CALIBRATION_CONFIG.shrinkageM`).

- If $n = 0$: $k_{c,\tau} = 1.0$.
- If $n \ge 1$, compute the sample median $\tilde{r} = \text{median}(r_1, \dots, r_n)$ (midpoint of the two central values when $n$ is even):

$$k_{c,\tau} = \operatorname{clamp}\!\left(\frac{n \cdot \tilde{r} + m \cdot 1.0}{n + m},\; 0.5,\; 2.5\right)$$

If any intermediate value is non-finite (`NaN` / `±Infinity`), `clampFactor` safely falls back to `1.0`.

### 2.3 Effective Task Effort

$$E_t^{\text{eff}} = E_t \cdot k_{c_t, \tau_t}$$

### 2.4 Worked Example
Student `STU-01` logs $h = 11\text{ h}$ actual effort on `T-23` (`CS302` assignment, estimated $E = 7\text{ h}$, previously $n = 0$):
- Ratio: $r_1 = 11 / 7 \approx 1.5714$
- Median: $\tilde{r} = 1.5714$
- Shrinkage multiplier: $k = (1 \times 1.5714 + 3 \times 1.0) / (1 + 3) = 4.5714 / 4 = \mathbf{1.1429\times}$ (displayed as `1.14×`)
- If a second student logs `14h` ($r_2 = 2.0$) and a third logs `10.5h` ($r_3 = 1.5$), $\tilde{r} = 1.5714$ (robust against the extreme outlier) and $k = (3 \times 1.5714 + 3) / 6 = 1.2857\times$.

---

## 3. Lead-Up Ramp Spreading (`src/engine/spread.ts`)

Counting deadlines in the week they are due misrepresents student effort because preparation builds up in the days *before* submission—and a deadline due Monday loads the *prior* week.

Each task $t$ spreads $E_t^{\text{eff}}$ across $N_{\tau_t}$ consecutive calendar days ending on $d_t$ inclusive:

| Task Type $\tau$ | Default Lead Window $N_\tau$ |
| :--- | :---: |
| `quiz` | 3 days |
| `labRecord` | 4 days |
| `assignment` | 5 days |
| `exam` | 7 days |
| `project` | 10 days |

For day index $i \in \{0, 1, \dots, N - 1\}$ corresponding to date $d = d_t - (N - 1 - i)$ (so $i = N - 1$ is the due date $d_t$), raw weights ramp strictly upward with exponent $\alpha = 1.5$ (`CALIBRATION_CONFIG.rampExponent`):

$$\text{raw}_i = (i + 1)^{1.5}, \qquad w_i = \frac{\text{raw}_i}{\sum_{j=0}^{N-1} \text{raw}_j}, \qquad \ell_t(d) = E_t^{\text{eff}} \cdot w_i$$

### Conservation & Guard Invariants
- **Exact Mass Conservation:** $\sum_{i=0}^{N-1} w_i = 1 \implies \sum_{d} \ell_t(d) = E_t^{\text{eff}}$.
- **Strict Monotonicity:** $w_0 < w_1 < \dots < w_{N-1}$ for all $N \ge 2$.
- **Non-Positive Safety:** If $E_t^{\text{eff}} \le 0$ or non-finite, `spreadTaskLoad` emits zero contributions without producing `NaN`.

### Worked Example (`quiz`, $N = 3$, $E^{\text{eff}} = 6.0\text{ h}$, due Wed `2026-09-02`)
- Raw weights: $1^{1.5} = 1.0000$, $2^{1.5} = 2.8284$, $3^{1.5} = 5.1962$ → Sum $= 9.0246$
- Normalized weights: $w_0 = 11.08\%$, $w_1 = 31.34\%$, $w_2 = 57.58\%$
- Allocated daily hours: Mon `0.66h`, Tue `1.88h`, Wed `3.46h` → Sum $= \mathbf{6.00\text{ h}}$

---

## 4. Per-Student Load Aggregation & Hidden Crunch Detection (`src/engine/load.ts`)

For each student $s \in S$, daily load on calendar date $d$ and weekly load in semester week $w \in \{1, \dots, 16\}$ are:

$$L_s^{\text{day}}(d) = \sum_{\substack{t \in T \\ c_t \in C_s}} \ell_t(d), \qquad L_s^{\text{week}}(w) = \sum_{d \in \text{Week}(w)} L_s^{\text{day}}(d)$$

Note: Spread days falling outside the 16-week semester window are excluded from semester weekly aggregates (and flagged as advisory warnings during CSV import).

### 4.1 Weekly Cohort Statistics
Sorting $\{L_s^{\text{week}}(w) : s \in S\}$ ascending yields ordered values $x_{(1)} \le x_{(2)} \le \dots \le x_{(|S|)}$:
- **Min:** $x_{(1)}$
- **Batch Average:** $\bar{L}(w) = \frac{1}{|S|}\sum_{s \in S} L_s^{\text{week}}(w)$
- **Median:** $\text{median}(x)$
- **90th Percentile (`P90`):** index $\min(|S|-1, \lceil 0.9 \cdot |S| \rceil - 1)$
- **Peak:** $x_{(|S|)}$
- **Order Invariant (unit-tested):** $x_{(1)} \le \text{median}(x) \le \text{P90}(x) \le x_{(|S|)}$ for every week $w$.
- **Overloaded Student Count:** $O(w) = \bigl|\{s \in S : L_s^{\text{week}}(w) > K_{\text{week}} + \varepsilon\}\bigr|$
- **Total Excess Weekly Hours:** $X(w) = \sum_{s \in S} \max\bigl(0,\; L_s^{\text{week}}(w) - K_{\text{week}}\bigr)$

### 4.2 Hidden Elective Crunch Criterion
A week $w$ is classified as a **hidden elective crunch** (`isHiddenCrunch = true`) if and only if:

$$\bar{L}(w) \le K_{\text{week}} \quad \land \quad O(w) \ge 3$$

### 4.3 Verified Seeded Baseline Example (Seed `20260501`)

| Week | Min | Batch Avg | Median | P90 | Peak | Over Cap ($>25\text{h}$) | Excess Hours | Classification |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Wk 6** | `33.58h` | `33.62h` | `33.58h` | `33.72h` | `33.72h` | **60 / 60** | `517.39h` | Batch Crunch |
| **Wk 9** | `34.50h` | `34.54h` | `34.50h` | `34.64h` | `34.64h` | **60 / 60** | `572.32h` | Batch Crunch |
| **Wk 11** | `13.76h` | **`20.83h`** | `21.43h` | `31.43h` | **`31.43h`** | **12 / 60** | `77.19h` | **Hidden Elective Crunch** (`EL-ML` + `OE-FIN`) |

---

## 5. Candidate Date Filtering (`src/engine/dateUtils.ts`)

Given an anchor due date $d_0$ and window $\Delta_{\max}$, valid candidate due dates are generated from offsets $\delta \in [-\Delta_{\max}, +\Delta_{\max}]$ (optionally excluding $\delta = 0$):

A date $d = d_0 + \delta$ is **valid** iff all four rules hold:
1. **Within Semester Bounds:** `semesterStartDate <= d < semesterStartDate + 7 * totalWeeks`
2. **Not a Weekend:** UTC day-of-week $\notin \{0\text{ (Sun)}, 6\text{ (Sat)}\}$
3. **Not a Campus Holiday:** $d \notin H$
4. **Not in the Past:** $d \ge d_{\text{ref}}$

---

## 6. Symmetric Live Clash Check & Lexicographic Ranking (`src/engine/clash.ts`)

When faculty create or edit a draft task $t^*$:
- If editing an existing task (`editingTaskId`), its prior schedule entry is excluded before computing baseline loads so the task is **never double-counted**.
- **Headline verdict metrics** (`baselineStudentsOverCap`, `resultingStudentsOverCap`, `newlyCrossingCap`, `resultingPeakWeeklyLoad`) summarize impact across the draft task's own spread weeks $W_{\text{prop}}$.
- **Severity Rules:**
  - `overload`: at least one student exceeds $K_{\text{week}}$ in $W_{\text{prop}}$.
  - `caution`: no overload, **and** at least one of: peak load $\ge 0.85 \cdot K_{\text{week}}$, proposed date is a weekend, proposed date is a campus holiday, or proposed date is before $d_{\text{ref}}$ (`isPastDate`).
  - `safe`: none of the above.

### 6.1 Symmetric Unified Window Scoring
Earlier naive comparisons scored each candidate only over its own spread weeks, which could bias cross-week moves (e.g., shifting a task into a neighboring week without accounting for relief in the original week or spillback into the new week).

`runClashCheck` constructs a **single unified week window**:

$$W_{\text{uni}} = W_{\text{prop}} \;\cup\; \bigcup_{d \in \mathcal{C}} W(d)$$

where $\mathcal{C}$ is the set of valid alternative dates and $W(d)$ is the set of semester weeks touched by placing $t^*$ on date $d$. Both the draft deadline (`propUnified`) and every candidate date $d \in \mathcal{C}$ are evaluated over $W_{\text{uni}}$, ensuring `deltaStudentsOverCap` and `deltaPeakHours` are strictly apples-to-apples.

### 6.2 5-Level Lexicographic Comparator (`compareCandidateScores`)
Candidates are sorted ascending by the tuple (with floating-point tolerance $\varepsilon = 10^{-6}$):

1. `studentsOverCap` — unique affected students exceeding $K_{\text{week}}$ within $W_{\text{uni}}$
2. `peakWeeklyLoad` — maximum student weekly load (hours) within $W_{\text{uni}}$
3. `totalExcessHours` — total excess hours above $K_{\text{week}}$ within $W_{\text{uni}}$
4. `distanceDays` — $|d - d_{\text{prop}}|$ in calendar days
5. `date` — UTC ISO string ascending (deterministic tie-breaker)

The top 3 alternatives are returned to the Faculty workspace.

**Verified Demo Result** (`CS302` 6h assignment drafted on Fri `2026-11-06`, Week 13):
- Proposed date: `overload`, `0 → 24` students over cap, `29.15h` peak.
- Rank #1 alternative: `2026-11-11` (**Wed, Nov 11, Wk 14, `+5d`** — skipping weekend and Mon `2026-11-09` festival holiday): **`0` students over cap (`-24`), `23.96h` peak (`-5.19h`), `0.00h` excess**.

---

## 7. Greedy "Flatten Peaks" Semester Optimizer (`src/engine/optimizer.ts`)

Flatten Peaks seeks to reduce global semester overload while keeping fixed university milestones untouched and bounding how far any task moves.

### 7.1 Global Objective Tuple
For any candidate schedule over all 16 weeks and all $|S|$ students, let:
- $SW_{\text{over}} = \sum_{w=1}^{W} O(w)$ — total overloaded student-weeks
- $P_{\max} = \max_{w, s} L_s^{\text{week}}(w)$ — global peak student weekly load
- $X_{\text{tot}} = \sum_{w=1}^{W} X(w)$ — global total excess weekly hours
- $SD_{\text{over}}$ — global total student-days exceeding $K_{\text{day}}$

### 7.2 Algorithm Loop (Up to `maxMoves = 12`)
1. Record each task's **original anchor date** $d_t^{(0)}$ before iteration 1 so a task moved multiple times can never drift beyond $\pm \Delta_{\max}$ from its original deadline.
2. Compute exact `currentReport` and populate flat `Float64Array` buffers:
   - `weekLoads[s * W + w]` (size $60 \times 16 = 960$ doubles)
   - `dayLoads[s * D + day]` (size $60 \times 112 = 6{,}720$ doubles)
3. Repeat for `step = 1 .. maxMoves`:
   - Select the **worst overloaded week** $w^*$ maximizing `(studentsOverCap, peakStudentHours, totalExcessHours)`. Stop if $O(w^*) = 0$.
   - Collect all **movable** tasks (`movable === true`) contributing positive load to week $w^*$. Fixed tasks (`movable === false`) are strictly excluded.
   - For each eligible task $t$ and each valid candidate date $d \in \mathcal{C}(d_t^{(0)}, \Delta_{\max}) \setminus \{d_t\}$:
     - Subtract $t$'s current spread from enrolled students in `weekLoads`/`dayLoads`, add $t$'s candidate spread, score the global objective tuple in-place, and roll back the delta.
   - Pick the single move with the best strict improvement over `currentObj`. If none strictly improves `currentObj`, terminate early.
   - Commit the move, recompute the exact `nextReport` via `computeSemesterLoad`, **re-sync `weekLoads` and `dayLoads` from exact `nextReport.studentList`** (preventing accumulated IEEE-754 rounding drift), record exact distinct moved tasks `stepDistinctMoved`, and emit a plain-language reason string with per-move deltas.

### 7.3 Complexity Analysis
- Let $M_{\text{cand}} \le 2\Delta_{\max}$ be valid candidate dates per task (typically $\le 7$ after weekend/holiday filtering).
- Let $T_{w^*}$ be movable tasks contributing to week $w^*$ (typically $5\text{–}10$).
- Let $N_{\max} \le 10$ be the lead-up span and $|S| = 60$.
- Inner-loop work per step: $O(T_{w^*} \cdot M_{\text{cand}} \cdot |S| \cdot (W + N_{\max}))$ over contiguous `Float64Array` memory — executing full 12-step optimization in **~150–200 ms** under Node Vitest (and a few milliseconds in V8 JIT in modern browsers).

### 7.4 Verified Seeded Optimization Outcome (Seed `20260501`)

| Metric | Baseline (Before) | After Flatten Peaks | Delta |
| :--- | :---: | :---: | :---: |
| **Peak Weekly Load** | `34.64h` (Wk 9) | **`21.03h`** (Wk 9) | **`−13.61h`** |
| **Avg Batch Peak Load** | `34.54h` | **`20.93h`** | **`−13.61h`** |
| **Unique Students Over Cap** | `60` | **`0`** | **`−60`** |
| **Overloaded Student-Weeks** | `132` | **`0`** | **`−132`** |
| **Overload Weeks (`>25h`, `crunchWeeksCount`)** | `3` (Wks 6, 9, 11) | **`0`** | **`−3`** |
| **Hidden Overload Weeks (`hiddenCrunchWeeksCount`)** | `1` (Wk 11) | **`0`** | **`−1`** |
| **Hidden Overloaded Students** | `12` | **`0`** | **`−12`** |
| **Total Excess Weekly Hours** | `1,166.90h` | **`0.00h`** | **`−1,166.90h`** |
| **Overloaded Student-Days (`>6h`)** | `444` | **`18`** | **`−426`** |
| **Distinct Tasks Moved** | `0` | **`12`** | — |
| **Fixed University Exams Moved** | `0` | **`0`** | Guaranteed invariant |

### 7.5 Known Modeling Trade-Offs
- **Greedy vs. Exact Solver:** A greedy heuristic finds rapid, explainable, deterministic improvements with monotonic step-by-step relief, but does not guarantee a global optimum on arbitrary dense schedules (unlike an integer linear program).
- **Calendar-Day Spreading:** Lead-up spreading distributes effort over calendar days including weekends prior to a due date; future work could allow department-configurable weekend weight attenuation.

### 7.6 Unresolvable Constraint Diagnostics (`unresolvableConstraints`)
After the greedy loop terminates, `flattenPeaks` inspects every remaining week where $O(w) > 0$ or $P(w) > K_{\text{week}} + \varepsilon$ without altering the underlying optimization heuristic:
- Locked tasks (`movable === false`) contributing to overloaded weeks are emitted with `constraintType: 'locked'` and their explicit `lockedReason`.
- Remaining overloaded weeks are classified as:
  - `'move_budget_reached'` when the solver hit `maxMoves` before relieving the week,
  - `'locked'` when every contributing assessment in that week is fixed,
  - `'window_exhausted'` when no valid weekday, non-holiday, in-term candidate dates exist within $\pm \Delta_{\max}$,
  - `'no_improving_slot'` when every valid candidate shift worsens or ties the global lexicographic objective elsewhere.

Each accepted `OptimizerMove` also records `originalWeekPeakHours`, `proposedWeekPeakHours`, `constraintsChecked`, and `feasible: true` so coordinators can audit every shift before approving live database writes.

---

## 8. Four-Tier Deadline Intelligence (`src/engine/intelligence.ts`)

Every academic week is classified deterministically into `low`, `moderate`, `high`, or `critical` risk based on peak ratio $P(w) / K_{\text{week}}$, share of enrolled students over cap, concurrent due-date counts, subject-wise deadline clustering ($\ge 2$ due dates in the same subject), faculty concentration ($\ge 2$ due dates by the same instructor), and hidden elective crunch flags (`isHiddenCrunch`).

Every risk classification returns transparent plain-language `factors[]` and carries an explicit disclaimer (`RISK_DISCLAIMER`): classifications are **deterministic analytical indicators** derived from estimated task effort, lead-up ramp overlap, and configured caps — not guaranteed outcome predictions.

