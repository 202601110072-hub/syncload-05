import { useEffect, useState } from 'react';
import { useRadarStore } from '../store/useRadarStore';

export interface WebGLCapabilities {
  supported: boolean;
  isSoftwareGl: boolean;
  rendererLabel: string;
}

let cachedCaps: WebGLCapabilities | null = null;

export function detectWebGLCapabilities(): WebGLCapabilities {
  if (cachedCaps) return cachedCaps;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true, rendererLabel: 'ssr' };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      cachedCaps = { supported: false, isSoftwareGl: true, rendererLabel: 'none' };
      return cachedCaps;
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();

    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    cachedCaps = {
      supported: true,
      isSoftwareGl,
      rendererLabel: gpu || 'webgl',
    };
    return cachedCaps;
  } catch {
    cachedCaps = { supported: false, isSoftwareGl: true, rendererLabel: 'error' };
    return cachedCaps;
  }
}

export function useWebGLStatus(): WebGLCapabilities {
  const [caps] = useState<WebGLCapabilities>(() => detectWebGLCapabilities());
  return caps;
}

export function useReducedMotion(): boolean {
  const override = useRadarStore((s) => s.reducedMotionOverride);
  const [osReduced, setOsReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setOsReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return override !== null ? override : osReduced;
}
