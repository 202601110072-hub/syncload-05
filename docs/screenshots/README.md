# SyncLoad Screenshots (`docs/screenshots/`)

> **Status: Pending real browser capture.**  
> No fabricated, placeholder, or AI-generated mockup images are stored in this repository. All screenshots added here must be captured directly from a real running SyncLoad session (`https://syncload05.netlify.app` or local `http://localhost:3000`).

## Recommended Capture Checklist

Capture at **`1440×900`** desktop viewport (PNG format, dark mode as rendered, plus optional `375×812` mobile view) using synthetic demo data only (no real student PII):

| Filename | View / Workflow to Capture | Mode | Status |
| :--- | :--- | :--- | :---: |
| `01-hod-skyline.png` | **HOD Overview → 3D Semester Skyline (Peak)** showing Weeks 6, 9, and hidden Week 11 above the `25h` weekly cap | Simulation | Pending |
| `02-flatten-peaks.png` | **HOD Overview → Flatten Peaks Proposal** showing Before/After dual-bar delta strip, stepwise sparkline, and 3D ghost outlines | Simulation | Pending |
| `03-student-constellation.png` | **HOD Overview → 3D Student Constellation (Week 11)** isolating the 12 overloaded `EL-ML + OE-FIN` students above the cap disc | Simulation | Pending |
| `04-faculty-clash-check.png` | **Faculty → Live Clash Check** with Week 13 draft, verdict card, 3D mini skyline preview, and top 3 ranked alternative dates | Simulation | Pending |
| `05-student-workload.png` | **Student → Personal Workload** with 16-week load chart, 7-day daily breakdown, and actual-effort calibration log (`k` update) | Simulation | Pending |
| `06-heatmap-distribution.png` | **HOD Overview → 2D Accessible Heatmap / Spread Chart** showing color-blind-safe patterns and `Min/Med/P90/Peak` distribution | Simulation | Pending |
| `07-csv-importer.png` | **Data & CSV → 7-Entity Multi-Table Importer** showing column mapping and line-numbered validation feedback | Simulation or Live | Pending |
| `08-about-brand-lockups.png` | **Footer → About SyncLoad Modal** displaying dark (`#101B35`) and light (`#F4F7FB`) logo lockups and color system | Either | Pending |

## How to Add Captured Screenshots

1. Save real PNG captures into this folder (`docs/screenshots/`) using the filenames above.
2. In the root `README.md`, replace the `Pending capture` text in the **Screenshots** table with standard Markdown image links, e.g.:
   ```markdown
   ![HOD 3D Semester Skyline](docs/screenshots/01-hod-skyline.png)
   ```
3. Commit and push to `https://github.com/202601110072-hub/SyncLoad`.
