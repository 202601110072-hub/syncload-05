import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// SyncLoad color-blind-safe palette: Midnight Navy / Electric Cyan / Teal / Amber / Refined Rose
export const SCENE_COLORS = {
  bg: '#070D1D',
  fog: '#070D1D',
  floor: '#091124',
  plinth: '#101B35',
  plinthSelected: '#20C4E8',
  safeLow: new THREE.Color('#118A7C'), // deep balanced teal
  safeHigh: new THREE.Color('#18B6A4'), // SyncLoad teal
  caution: new THREE.Color('#f59e0b'), // amber
  danger: new THREE.Color('#f43f5e'), // refined rose
  dangerPeak: new THREE.Color('#fb7185'), // luminous rose highlight
  accent: new THREE.Color('#20C4E8'), // SyncLoad electric cyan
  accentDeep: new THREE.Color('#149FC0'), // deep cyan
  slateDim: new THREE.Color('#1b2a4a'),
  ghost: '#fb7185',
} as const;

/**
 * Smooth, color-blind-safe semantic ramp across emerald -> amber -> refined rose.
 * Always paired in 3D with geometric crown halos, cap planes, and elevation differences.
 */
export function writeLoadColor(
  ratio: number,
  isOverCap: boolean,
  out: THREE.Color,
): THREE.Color {
  if (isOverCap || ratio > 1.001) {
    const excessT = Math.min(1, Math.max(0, (ratio - 1) / 0.45));
    return out.copy(SCENE_COLORS.danger).lerp(SCENE_COLORS.dangerPeak, excessT * 0.52);
  }
  if (ratio >= 0.78) {
    const warnT = Math.min(1, Math.max(0, (ratio - 0.78) / 0.22));
    return out.copy(SCENE_COLORS.safeHigh).lerp(SCENE_COLORS.caution, warnT);
  }
  const safeT = Math.min(1, Math.max(0, ratio / 0.78));
  return out.copy(SCENE_COLORS.safeLow).lerp(SCENE_COLORS.safeHigh, safeT);
}

/**
 * Zero-dependency procedural studio environment map via RoomEnvironment + PMREMGenerator.
 */
export function StudioEnvironment({ intensity = 0.72 }: { intensity?: number }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const rt = pmrem.fromScene(room, 0.04);
    scene.environment = rt.texture;
    scene.environmentIntensity = intensity;
    room.dispose();
    pmrem.dispose();

    return () => {
      if (scene.environment === rt.texture) {
        scene.environment = null;
      }
      rt.dispose();
    };
  }, [gl, scene, intensity]);

  return null;
}

/**
 * Crisp procedural floor label strip texture ("W1" .. "W16") rendered in JetBrains Mono.
 */
export function createWeekLabelsTexture(
  totalWeeks: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const width = 2048;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    const cellW = width / totalWeeks;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '500 40px "JetBrains Mono", ui-monospace, monospace';

    for (let i = 0; i < totalWeeks; i++) {
      const cx = cellW * (i + 0.5);
      // Precision calibration hairline tick
      ctx.fillStyle = 'rgba(34, 211, 238, 0.42)';
      ctx.fillRect(cx - 1.5, 10, 3, 18);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.92)';
      ctx.fillText(`W${String(i + 1).padStart(2, '0')}`, cx, 74);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Refined deep slate-950 architectural radar ground drafting texture.
 */
export function createRadarFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    // Deep slate-950 base with whisper-soft central cyan-slate vignette
    const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.52);
    grad.addColorStop(0, '#071126');
    grad.addColorStop(0.55, '#040a1a');
    grad.addColorStop(1, '#020617');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Ultra-fine drafting grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let p = 0; p <= size; p += step) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Precision major axes
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.1)';
    ctx.lineWidth = 1.25;
    for (let p = 0; p <= size; p += step * 4) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Concentric radar sweep rings
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.11)';
    ctx.lineWidth = 1.2;
    for (const r of [120, 230, 345, 460]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle degree ticks along outer ring
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const inner = deg % 45 === 0 ? 444 : 452;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
      ctx.lineTo(cx + Math.cos(rad) * 462, cy + Math.sin(rad) * 462);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Refined floor plate texture for elective cluster labels in the 3D Student Constellation.
 */
export function createLabelPlaneTexture(
  title: string,
  subtitle: string,
  highlight: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const width = 540;
  const height = 116;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = highlight
      ? 'rgba(244, 63, 94, 0.16)'
      : 'rgba(7, 14, 32, 0.84)';
    ctx.strokeStyle = highlight
      ? 'rgba(251, 113, 133, 0.78)'
      : 'rgba(51, 65, 85, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(6, 6, width - 12, height - 12, 16);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = highlight ? '#ffe4e6' : '#f1f5f9';
    ctx.font = '600 28px "Plus Jakarta Sans", ui-sans-serif, sans-serif';
    ctx.fillText(title, width / 2, 43);

    ctx.fillStyle = highlight ? '#fda4af' : '#94a3b8';
    ctx.font = '500 21px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(subtitle, width / 2, 80);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}
