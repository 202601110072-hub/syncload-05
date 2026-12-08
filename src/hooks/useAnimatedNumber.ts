import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './useWebGLStatus';

/**
 * Smoothly interpolates numeric headline readouts during Flatten Peaks and data updates.
 * Honors prefers-reduced-motion by snapping immediately.
 */
export function useAnimatedNumber(target: number, durationMs: number = 1400): number {
  const reducedMotion = useReducedMotion();
  const [value, setValue] = useState<number>(target);
  const currentRef = useRef<number>(target);

  useEffect(() => {
    if (reducedMotion || Math.abs(target - currentRef.current) < 1e-4) {
      currentRef.current = target;
      setValue(target);
      return;
    }

    const from = currentRef.current;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      // Cubic ease-out for responsive, weighty settling
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (target - from) * eased;
      currentRef.current = next;
      setValue(next);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setValue(target);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs, reducedMotion]);

  return value;
}
