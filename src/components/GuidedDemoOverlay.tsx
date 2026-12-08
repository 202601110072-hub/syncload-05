import { useCallback, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { addDays, formatShortDate, runClashCheck } from '../engine';
import { useRadarStore } from '../store/useRadarStore';

interface DemoStepSpec {
  id: string;
  title: string;
  durationSec: number;
  getCaption: () => string;
  run: () => void;
}

export function GuidedDemoOverlay() {
  const {
    demoActive,
    demoStep,
    demoPlaying,
    stopGuidedDemo,
    setDemoStep,
    setDemoPlaying,
    resetDemoData,
  } = useRadarStore();

  const lastAppliedStepRef = useRef<number>(-1);
  const demoClashCountRef = useRef<number>(12);
  const demoSuggestedDateRef = useRef<string>('2026-11-11');
  const demoTaskPublishedRef = useRef<boolean>(false);
  const demoLoggedRef = useRef<boolean>(false);

  const steps: DemoStepSpec[] = [
    {
      id: 'hod-red-weeks',
      title: '1. Detect peak overload weeks in 3D',
      durationSec: 11,
      getCaption: () =>
        'Every faculty course sets deadlines independently. In the 3D Semester Skyline, Weeks 6 and 9 pierce the 25h weekly cap (33.7h and 34.6h peak) because lead-up effort stacks before due dates.',
      run: () => {
        demoTaskPublishedRef.current = false;
        demoLoggedRef.current = false;
        useRadarStore.getState().resetDemoData(true);
        const s = useRadarStore.getState();
        s.setActiveRole('hod');
        s.setHodSceneTab('skyline');
        s.setSkylineMetricMode('peak');
        s.setSelectedWeekIndex(null);
      },
    },
    {
      id: 'batch-average-hides',
      title: '2. Why batch averages mislead',
      durationSec: 11,
      getCaption: () =>
        'Switch the skyline to Batch Average and Week 11 looks completely safe at 20.8h. Counting batch averages hides the students caught between overlapping elective tracks.',
      run: () => {
        const s = useRadarStore.getState();
        s.setActiveRole('hod');
        s.setHodSceneTab('skyline');
        s.setSkylineMetricMode('average');
      },
    },
    {
      id: 'hidden-constellation',
      title: '3. Expose the hidden 12-student group',
      durationSec: 12,
      getCaption: () =>
        'In the 3D Student Constellation (sliced to Week 11), the 12 students taking Machine Learning + Financial Engineering rise above the red cap disc at 31.4h while the other 48 students stay safely below.',
      run: () => {
        const s = useRadarStore.getState();
        s.setActiveRole('hod');
        s.setSkylineMetricMode('peak');
        s.setHodSceneTab('constellation');
      },
    },
    {
      id: 'faculty-clash-check',
      title: '4. Faculty adds an assignment — live clash check',
      durationSec: 12,
      getCaption: () =>
        `Before Dr. Priya Nair publishes a 6h Operating Systems assignment in Week 13, the engine warns that ${demoClashCountRef.current} students would cross the 25h cap — and highlights the spike live in the 3D mini skyline.`,
      run: () => {
        const s = useRadarStore.getState();
        const dueDate = addDays(s.settings.semesterStartDate, 12 * 7 + 4);
        const res = runClashCheck(
          {
            id: '__DEMO_FAC__',
            courseId: 'CS302',
            title: 'Virtual Memory Lab Assignment',
            type: 'assignment',
            effortHours: 6,
            dueDate,
            movable: true,
          },
          s.tasks,
          s.students,
          s.courses,
          s.logs,
          s.settings,
        );
        demoClashCountRef.current = res.newlyCrossingCapCount || res.resultingStudentsOverCap;
        if (res.topAlternatives[0]) {
          demoSuggestedDateRef.current = res.topAlternatives[0].date;
        }
        s.setActiveRole('faculty');
        s.setActiveFacultyId('FAC-2');
        s.updateFacultyDraft({
          id: null,
          courseId: 'CS302',
          title: 'Virtual Memory Lab Assignment',
          type: 'assignment',
          effortHours: 6,
          dueDate,
          movable: true,
          hoveredAltDate: null,
        });
      },
    },
    {
      id: 'faculty-accept-date',
      title: '5. Accept the #1 suggested date',
      durationSec: 11,
      getCaption: () =>
        `Accepting rank #1 (${formatShortDate(demoSuggestedDateRef.current)}, +5d, skipping weekends & holidays) drops overloaded students to zero. The assignment is published without creating a new overload week.`,
      run: () => {
        const s = useRadarStore.getState();
        s.setActiveRole('faculty');
        const suggested = demoSuggestedDateRef.current;
        s.updateFacultyDraft({ dueDate: suggested, hoveredAltDate: null });
        if (!demoTaskPublishedRef.current) {
          demoTaskPublishedRef.current = true;
          s.publishTask({
            courseId: 'CS302',
            title: 'Virtual Memory Lab Assignment',
            type: 'assignment',
            effortHours: 6,
            dueDate: suggested,
            movable: true,
          });
        }
      },
    },
    {
      id: 'flatten-peaks',
      title: '6. Generate a Flatten Peaks approval proposal',
      durationSec: 12,
      getCaption: () =>
        'Back on the HOD Skyline, Flatten Peaks creates a formal Pending Approval proposal shifting up to 12 movable tasks within ±5 days while leaving fixed exams and the active schedule untouched until the HOD approves.',
      run: () => {
        const s = useRadarStore.getState();
        s.setActiveRole('hod');
        s.setHodSceneTab('skyline');
        s.setSkylineMetricMode('peak');
        s.runFlattenPeaks();
      },
    },
    {
      id: 'student-calibration',
      title: '7. Student logs hours — estimates recalibrate',
      durationSec: 12,
      getCaption: () =>
        'Switching to a student from the ML + FinEng track, logging 11 actual hours on a 6h assignment recalibrates the course multiplier k using Bayesian shrinkage (m = 3), keeping future clash checks honest.',
      run: () => {
        const s = useRadarStore.getState();
        s.setActiveRole('student');
        s.setActiveStudentId('STU-01');
        if (!demoLoggedRef.current) {
          demoLoggedRef.current = true;
          s.logActualHours('T-23', 'STU-01', 11);
          s.showToast(
            'Demo log recorded: 11h actual vs 7h estimate on CS302 assignment (k updated from 1.00× to 1.14×).',
            'success',
          );
        }
      },
    },
    {
      id: 'demo-complete',
      title: '8. Explore freely or reset demo data',
      durationSec: 9,
      getCaption: () =>
        'That is the full 90-second loop: see peaks early, reveal hidden elective clusters, prevent clashes before publishing, flatten the skyline, and calibrate from real student hours.',
      run: () => {
        const s = useRadarStore.getState();
        s.setActiveRole('hod');
        s.setHodSceneTab('skyline');
        s.setDemoPlaying(false);
      },
    },
  ];

  const totalSteps = steps.length;
  const safeIdx = Math.max(0, Math.min(totalSteps - 1, demoStep));
  const current = steps[safeIdx];

  // Run step side-effect exactly once per step transition
  useEffect(() => {
    if (!demoActive) {
      lastAppliedStepRef.current = -1;
      return;
    }
    if (lastAppliedStepRef.current !== safeIdx) {
      lastAppliedStepRef.current = safeIdx;
      steps[safeIdx].run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoActive, safeIdx]);

  // Auto-advance timer when playing
  useEffect(() => {
    if (!demoActive || !demoPlaying) return;
    if (safeIdx >= totalSteps - 1) return;
    const timer = window.setTimeout(() => {
      setDemoStep(safeIdx + 1);
    }, current.durationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [demoActive, demoPlaying, safeIdx, totalSteps, current.durationSec, setDemoStep]);

  const handleNext = useCallback(() => {
    if (safeIdx < totalSteps - 1) {
      setDemoStep(safeIdx + 1);
    } else {
      stopGuidedDemo();
    }
  }, [safeIdx, totalSteps, setDemoStep, stopGuidedDemo]);

  const handlePrev = useCallback(() => {
    if (safeIdx > 0) {
      setDemoStep(safeIdx - 1);
    }
  }, [safeIdx, setDemoStep]);

  // Keyboard navigation while Guided Demo is open
  useEffect(() => {
    if (!demoActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stopGuidedDemo();
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [demoActive, handleNext, handlePrev, stopGuidedDemo]);

  if (!demoActive) return null;

  return (
    <aside
      aria-label="Guided 90-second product walkthrough"
      className="cwr-card-accent cwr-enter fixed inset-x-0 bottom-4 z-40 mx-auto w-[min(800px,94vw)] rounded-2xl bg-[#040917]/98 p-4.5 shadow-[0_24px_64px_-16px_rgba(2,6,23,0.95)]"
    >
      {/* Thin step progress rail */}
      <div className="mb-3.5 grid grid-cols-8 gap-1.5">
        {steps.map((st, idx) => (
          <button
            key={st.id}
            type="button"
            onClick={() => setDemoStep(idx)}
            aria-label={`Jump to step ${idx + 1}: ${st.title}`}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              idx < safeIdx
                ? 'bg-emerald-400/90 hover:bg-emerald-300'
                : idx === safeIdx
                  ? 'bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.65)]'
                  : 'bg-slate-800 hover:bg-slate-700'
            }`}
            title={st.title}
          />
        ))}
      </div>

      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-semibold tabular-nums text-cyan-300">
              Guided Demo · {safeIdx + 1}/{totalSteps}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="font-semibold tracking-tight text-slate-50">
              {current.title}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            {current.getCaption()}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrev}
            disabled={safeIdx === 0}
            className="cwr-btn-secondary inline-flex h-9 w-9 items-center justify-center rounded-xl disabled:cursor-not-allowed disabled:opacity-35"
            aria-label="Previous demo step"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          {safeIdx < totalSteps - 1 ? (
            <button
              type="button"
              onClick={() => setDemoPlaying(!demoPlaying)}
              className="cwr-btn-secondary inline-flex h-9 w-9 items-center justify-center rounded-xl"
              aria-label={demoPlaying ? 'Pause guided demo' : 'Play guided demo'}
            >
              {demoPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                resetDemoData();
                stopGuidedDemo();
              }}
              className="cwr-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={handleNext}
            className="cwr-btn-primary inline-flex h-9 items-center gap-1 rounded-xl px-3.5 text-xs font-semibold tracking-tight"
          >
            {safeIdx < totalSteps - 1 ? (
              <>
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              'Finish'
            )}
          </button>

          <button
            type="button"
            onClick={stopGuidedDemo}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-100"
            aria-label="Exit guided demo"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}
