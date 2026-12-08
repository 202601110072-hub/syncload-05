import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  OctagonAlert,
  RotateCcw,
} from 'lucide-react';
import { formatShortDate, type WeekAggregate } from '../../engine';
import type { SkylineMetricMode } from '../../store/useRadarStore';
import { useReducedMotion, useWebGLStatus } from '../../hooks/useWebGLStatus';
import { SkylineViewportSkeleton } from '../ui/StatePrimitives';
import {
  SCENE_COLORS,
  StudioEnvironment,
  createRadarFloorTexture,
  createWeekLabelsTexture,
  writeLoadColor,
} from './sceneUtils';

interface SemesterSkyline3DProps {
  weeks: WeekAggregate[];
  beforeWeeks?: WeekAggregate[] | null;
  weeklyCapHours: number;
  studentCount: number;
  metricMode: SkylineMetricMode;
  selectedWeekIndex: number | null;
  highlightWeekIndex?: number | null;
  animTrigger: number;
  onSelectWeek: (weekIndex: number) => void;
  onMetricModeChange: (mode: SkylineMetricMode) => void;
  onFallbackTo2D: () => void;
}

type CameraPreset = 'hero' | 'low' | 'top' | 'crunch';

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  hero: { pos: [0.6, 9.6, 17.6], target: [0, 2.25, 0], label: 'Overview' },
  low: { pos: [-11.8, 4.4, 13.4], target: [0.4, 2.4, 0], label: 'Low Angle' },
  top: { pos: [0, 22.5, 6.2], target: [0, 0, 0], label: 'Overhead' },
  crunch: { pos: [2.1, 6.4, 10.4], target: [1.75, 2.65, 0], label: 'Wks 6–11' },
};

const TOWER_COUNT = 16;
const SPACING = 1.24;
const CAP_Y = 4.6;
const MAX_H = 8.4;

// Pre-allocated math helpers outside render loop (zero GC)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _white = new THREE.Color('#ffffff');
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function towerX(index: number, count: number): number {
  return (index - (count - 1) / 2) * SPACING;
}

function computeTowerHeight(
  w: WeekAggregate,
  metricMode: SkylineMetricMode,
  weeklyCap: number,
  studentCount: number,
): number {
  if (metricMode === 'overloaded') {
    const ratio = studentCount > 0 ? w.studentsOverCap / Math.max(1, studentCount) : 0;
    return Math.max(0.18, Math.min(MAX_H, ratio * 7.6 + (w.studentsOverCap > 0 ? 0.68 : 0)));
  }
  const value = metricMode === 'peak' ? w.peakStudentHours : w.batchAvgHours;
  const ratio = weeklyCap > 0 ? value / weeklyCap : 0;
  return Math.max(0.2, Math.min(MAX_H, ratio * CAP_Y));
}

function computeTowerRatio(
  w: WeekAggregate,
  metricMode: SkylineMetricMode,
  weeklyCap: number,
  studentCount: number,
): { ratio: number; isOver: boolean } {
  if (metricMode === 'overloaded') {
    const ratio = studentCount > 0 ? w.studentsOverCap / Math.max(1, studentCount) : 0;
    return {
      ratio: w.studentsOverCap > 0 ? 1 + ratio * 0.45 : 0.25,
      isOver: w.studentsOverCap > 0,
    };
  }
  const value = metricMode === 'peak' ? w.peakStudentHours : w.batchAvgHours;
  const ratio = weeklyCap > 0 ? value / weeklyCap : 0;
  const isOver = value > weeklyCap + 1e-4;
  return { ratio, isOver };
}

interface SkylineSceneInnerProps {
  weeks: WeekAggregate[];
  beforeWeeks?: WeekAggregate[] | null;
  weeklyCapHours: number;
  studentCount: number;
  metricMode: SkylineMetricMode;
  selectedWeekIndex: number | null;
  highlightWeekIndex?: number | null;
  hoveredIdx: number | null;
  setHoveredIdx: (idx: number | null) => void;
  onSelectWeek: (weekIndex: number) => void;
  cameraPreset: CameraPreset;
  cameraVersion: number;
  animTrigger: number;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
}

function SkylineSceneInner({
  weeks,
  beforeWeeks,
  weeklyCapHours,
  studentCount,
  metricMode,
  selectedWeekIndex,
  highlightWeekIndex,
  hoveredIdx,
  setHoveredIdx,
  onSelectWeek,
  cameraPreset,
  cameraVersion,
  animTrigger,
  isSoftwareGl,
  reducedMotion,
}: SkylineSceneInnerProps) {
  const { gl, camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const cameraAnimatingRef = useRef(false);

  // Composite instanced architectural week-tower layers:
  // 1. Plinth pads, 2. Chamfered core columns, 3. Top metallic collar crowns,
  // 4. Precision spine ribs, 5. Pulsing diamond halos, 6. Soft outer glow sleeves above cap,
  // 7. Wireframe before-flatten ghost silhouettes
  const plinthRef = useRef<THREE.InstancedMesh>(null);
  const coreRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const ribRef = useRef<THREE.InstancedMesh>(null);
  const haloRef = useRef<THREE.InstancedMesh>(null);
  const glowSleeveRef = useRef<THREE.InstancedMesh>(null);
  const glowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const ghostRef = useRef<THREE.InstancedMesh>(null);

  const count = weeks.length;

  const currentHeightsRef = useRef<Float32Array>(new Float32Array(TOWER_COUNT));
  const startHeightsRef = useRef<Float32Array>(new Float32Array(TOWER_COUNT));
  const targetHeightsRef = useRef<Float32Array>(new Float32Array(TOWER_COUNT));
  const waveStartTimeRef = useRef<number>(-1);
  const initializedRef = useRef<boolean>(false);

  const geometries = useMemo(() => {
    const plinth = new THREE.BoxGeometry(0.98, 0.16, 1.38);

    // Chamfered architectural column via ExtrudeGeometry (bottom-center pivot)
    const w = 0.36;
    const d = 0.52;
    const c = 0.075;
    const shape = new THREE.Shape();
    shape.moveTo(-w + c, -d);
    shape.lineTo(w - c, -d);
    shape.lineTo(w, -d + c);
    shape.lineTo(w, d - c);
    shape.lineTo(w - c, d);
    shape.lineTo(-w + c, d);
    shape.lineTo(-w, d - c);
    shape.lineTo(-w, -d + c);
    shape.closePath();

    const core = new THREE.ExtrudeGeometry(shape, {
      depth: 1,
      bevelEnabled: false,
      steps: 1,
    });
    core.rotateX(-Math.PI / 2);
    core.computeVertexNormals();

    const crown = new THREE.BoxGeometry(0.84, 0.1, 1.16);
    const rib = new THREE.BoxGeometry(0.11, 1, 1.11);
    rib.translate(0, 0.5, 0);

    const halo = new THREE.TorusGeometry(0.41, 0.04, 8, 4);
    halo.rotateX(Math.PI / 2);
    halo.rotateY(Math.PI / 4);

    // Subtle translucent glow sleeve hugging excess height on overloaded towers
    const glowSleeve = new THREE.BoxGeometry(0.92, 1, 1.24);
    glowSleeve.translate(0, 0.5, 0);

    const ghost = new THREE.BoxGeometry(0.82, 1, 1.14);
    ghost.translate(0, 0.5, 0);

    const hitBox = new THREE.BoxGeometry(1.06, MAX_H + 0.9, 1.46);
    hitBox.translate(0, (MAX_H + 0.9) / 2, 0);

    const capBoxTemp = new THREE.BoxGeometry(count * SPACING + 1.4, 0.018, 2.5);
    const capEdges = new THREE.EdgesGeometry(capBoxTemp);
    capBoxTemp.dispose();

    const runwayBoxTemp = new THREE.BoxGeometry(count * SPACING + 1.4, 0.03, 2.34);
    const runwayEdges = new THREE.EdgesGeometry(runwayBoxTemp);
    runwayBoxTemp.dispose();

    return {
      plinth,
      core,
      crown,
      rib,
      halo,
      glowSleeve,
      ghost,
      hitBox,
      capEdges,
      runwayEdges,
    };
  }, [count]);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [geometries]);

  const textures = useMemo(() => {
    const maxAniso = gl.capabilities.getMaxAnisotropy();
    return {
      floor: createRadarFloorTexture(maxAniso),
      labels: createWeekLabelsTexture(count, maxAniso),
    };
  }, [gl, count]);

  useEffect(() => {
    return () => {
      textures.floor.dispose();
      textures.labels.dispose();
    };
  }, [textures]);

  useEffect(() => {
    for (let i = 0; i < count; i++) {
      const h = computeTowerHeight(weeks[i], metricMode, weeklyCapHours, studentCount);
      targetHeightsRef.current[i] = h;
      if (!initializedRef.current) {
        currentHeightsRef.current[i] = reducedMotion ? h : 0.2;
        startHeightsRef.current[i] = currentHeightsRef.current[i];
      } else {
        startHeightsRef.current[i] = currentHeightsRef.current[i];
      }
    }
    initializedRef.current = true;
    waveStartTimeRef.current = performance.now();
  }, [weeks, metricMode, weeklyCapHours, studentCount, count, animTrigger, reducedMotion]);

  useEffect(() => {
    if (cameraVersion > 0) {
      cameraAnimatingRef.current = true;
    }
  }, [cameraPreset, cameraVersion]);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const onStart = () => {
      cameraAnimatingRef.current = false;
    };
    ctrl.addEventListener('start', onStart);
    return () => ctrl.removeEventListener('start', onStart);
  }, []);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const tClock = state.clock.elapsedTime;

    // Gentle breathing opacity on overloaded glow sleeves
    if (glowMatRef.current) {
      glowMatRef.current.opacity = reducedMotion
        ? 0.14
        : 0.11 + 0.065 * (0.5 + 0.5 * Math.sin(tClock * 2.6));
    }

    // Smooth camera preset glide
    if (cameraAnimatingRef.current && controlsRef.current) {
      const preset = CAMERA_PRESETS[cameraPreset];
      _targetPos.set(preset.pos[0], preset.pos[1], preset.pos[2]);
      _targetLook.set(preset.target[0], preset.target[1], preset.target[2]);
      if (reducedMotion) {
        camera.position.copy(_targetPos);
        controlsRef.current.target.copy(_targetLook);
        cameraAnimatingRef.current = false;
      } else {
        const k = 1 - Math.exp(-5.5 * delta);
        camera.position.lerp(_targetPos, k);
        controlsRef.current.target.lerp(_targetLook, k);
        if (
          camera.position.distanceTo(_targetPos) < 0.04 &&
          controlsRef.current.target.distanceTo(_targetLook) < 0.04
        ) {
          cameraAnimatingRef.current = false;
        }
      }
      controlsRef.current.update();
    }

    const plinth = plinthRef.current;
    const core = coreRef.current;
    const crown = crownRef.current;
    const rib = ribRef.current;
    const halo = haloRef.current;
    const glowSleeve = glowSleeveRef.current;
    const ghost = ghostRef.current;
    if (!plinth || !core || !crown || !rib || !halo || !glowSleeve || !ghost) return;

    const elapsedWave =
      waveStartTimeRef.current >= 0
        ? (performance.now() - waveStartTimeRef.current) / 1000
        : 99;

    for (let i = 0; i < count; i++) {
      const w = weeks[i];
      const x = towerX(i, count);
      const targetH = targetHeightsRef.current[i];

      let h: number;
      if (reducedMotion) {
        h = targetH;
      } else {
        // Staggered ~1.95s wave for Flatten Peaks
        const stagger = i * 0.042;
        const localT = (elapsedWave - stagger) / 1.22;
        if (localT <= 0) {
          h = startHeightsRef.current[i];
        } else if (localT >= 1) {
          h = THREE.MathUtils.damp(currentHeightsRef.current[i], targetH, 9, delta);
        } else {
          const eased =
            localT < 0.5
              ? 4 * localT * localT * localT
              : 1 - Math.pow(-2 * localT + 2, 3) / 2;
          h = startHeightsRef.current[i] + (targetH - startHeightsRef.current[i]) * eased;
        }
      }
      currentHeightsRef.current[i] = h;

      const isSelected = selectedWeekIndex === w.weekIndex;
      const isHighlighted = highlightWeekIndex === w.weekIndex;
      const isHovered = hoveredIdx === i;
      const { ratio, isOver } = computeTowerRatio(w, metricMode, weeklyCapHours, studentCount);

      const animatedRatio =
        metricMode === 'overloaded' ? ratio : Math.max(0.05, h / CAP_Y);
      const animatedOver =
        metricMode === 'overloaded' ? isOver : h > CAP_Y + 0.03;

      // 1. Base plinth pad
      const plinthScaleY = isSelected || isHovered || isHighlighted ? 1.65 : 1.0;
      _dummy.position.set(x, 0.08 * plinthScaleY, 0);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, plinthScaleY, 1);
      _dummy.updateMatrix();
      plinth.setMatrixAt(i, _dummy.matrix);
      if (isSelected || isHighlighted) {
        _color.copy(SCENE_COLORS.accent);
      } else if (isHovered) {
        _color.set('#38bdf8');
      } else if (w.isHiddenCrunch && metricMode === 'peak') {
        _color.set('#fb7185');
      } else {
        _color.set('#0f1a2e');
      }
      plinth.setColorAt(i, _color);

      // 2. Primary chamfered tower column
      const baseTop = 0.16;
      const scaleXZ = isHovered ? 1.065 : isSelected ? 1.04 : 1.0;
      _dummy.position.set(x, baseTop, 0);
      _dummy.scale.set(scaleXZ, h, scaleXZ);
      _dummy.updateMatrix();
      core.setMatrixAt(i, _dummy.matrix);

      writeLoadColor(animatedRatio, animatedOver, _color);
      if (isHovered || isSelected) {
        _color.lerp(_white, 0.18);
      }
      core.setColorAt(i, _color);

      // 3. Top metallic collar crown
      _dummy.position.set(x, baseTop + h + 0.05, 0);
      _dummy.scale.set(scaleXZ, 1, scaleXZ);
      _dummy.updateMatrix();
      crown.setMatrixAt(i, _dummy.matrix);
      if (isSelected || isHighlighted) {
        _color.set('#67e8f9');
      } else if (animatedOver) {
        _color.set('#fda4af');
      } else if (animatedRatio >= 0.78) {
        _color.set('#fcd34d');
      } else {
        _color.set('#6ee7b7');
      }
      crown.setColorAt(i, _color);

      // 4. Precision vertical spine rib
      _dummy.position.set(x, baseTop, 0);
      _dummy.scale.set(1, h, 1);
      _dummy.updateMatrix();
      rib.setMatrixAt(i, _dummy.matrix);
      _color.set(animatedOver ? '#4c0519' : '#020617');
      rib.setColorAt(i, _color);

      // 5. Over-cap warning diamond halo
      if (animatedOver) {
        const pulse = reducedMotion ? 1.0 : 1 + 0.13 * Math.sin(tClock * 3.1 + i * 0.7);
        const bob = reducedMotion ? 0.36 : 0.36 + 0.08 * Math.sin(tClock * 2.4 + i * 0.7);
        _dummy.position.set(x, baseTop + h + bob, 0);
        _dummy.rotation.set(0, reducedMotion ? 0 : tClock * 0.55 + i * 0.4, 0);
        _dummy.scale.set(pulse, 1, pulse);
      } else {
        _dummy.position.set(x, -10, 0);
        _dummy.scale.set(0.0001, 0.0001, 0.0001);
      }
      _dummy.updateMatrix();
      halo.setMatrixAt(i, _dummy.matrix);
      _color.set('#fb7185');
      halo.setColorAt(i, _color);

      // 6. Subtle animated translucent glow sleeve around the overloaded portion
      if (animatedOver) {
        const sleeveStart = metricMode === 'overloaded' ? 0 : Math.min(h, CAP_Y);
        const sleeveH = Math.max(0.18, h - sleeveStart + 0.08);
        const breath = reducedMotion ? 1.04 : 1.03 + 0.045 * Math.sin(tClock * 2.6 + i * 0.6);
        _dummy.position.set(x, baseTop + sleeveStart, 0);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(breath, sleeveH, breath);
      } else {
        _dummy.position.set(x, -10, 0);
        _dummy.scale.set(0.0001, 0.0001, 0.0001);
      }
      _dummy.updateMatrix();
      glowSleeve.setMatrixAt(i, _dummy.matrix);

      // 7. Before-flatten wireframe ghost silhouette
      const beforeW = beforeWeeks?.[i];
      if (beforeW) {
        const beforeH = computeTowerHeight(beforeW, metricMode, weeklyCapHours, studentCount);
        if (beforeH > h + 0.12) {
          _dummy.position.set(x, baseTop, 0);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1.01, beforeH, 1.01);
        } else {
          _dummy.position.set(x, -10, 0);
          _dummy.scale.set(0.0001, 0.0001, 0.0001);
        }
      } else {
        _dummy.position.set(x, -10, 0);
        _dummy.scale.set(0.0001, 0.0001, 0.0001);
      }
      _dummy.updateMatrix();
      ghost.setMatrixAt(i, _dummy.matrix);
    }

    plinth.instanceMatrix.needsUpdate = true;
    if (plinth.instanceColor) plinth.instanceColor.needsUpdate = true;
    core.instanceMatrix.needsUpdate = true;
    if (core.instanceColor) core.instanceColor.needsUpdate = true;
    crown.instanceMatrix.needsUpdate = true;
    if (crown.instanceColor) crown.instanceColor.needsUpdate = true;
    rib.instanceMatrix.needsUpdate = true;
    if (rib.instanceColor) rib.instanceColor.needsUpdate = true;
    halo.instanceMatrix.needsUpdate = true;
    if (halo.instanceColor) halo.instanceColor.needsUpdate = true;
    glowSleeve.instanceMatrix.needsUpdate = true;
    ghost.instanceMatrix.needsUpdate = true;
  });

  const handlePointerMove = (idx: number) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (hoveredIdx !== idx) {
      setHoveredIdx(idx);
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = () => {
    setHoveredIdx(null);
    document.body.style.cursor = 'default';
  };

  const handleClick = (weekIndex: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelectWeek(weekIndex);
  };

  const spanWidth = count * SPACING + 1.4;
  const showCapPlane = metricMode !== 'overloaded';

  return (
    <>
      <color attach="background" args={[SCENE_COLORS.bg]} />
      <fog attach="fog" args={[SCENE_COLORS.fog, 20, 48]} />
      <StudioEnvironment intensity={0.72} />

      {/* Warm/Cool balanced studio rig */}
      <hemisphereLight args={['#a5f3fc', '#020617', 0.85]} />
      <directionalLight
        position={[11, 19, 12]}
        intensity={1.7}
        color="#fff6e9"
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
      <directionalLight position={[-13, 10, -11]} intensity={0.85} color="#22d3ee" />

      {/* Infinite slate-950 radar deck */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow={!isSoftwareGl}>
        <planeGeometry args={[52, 52]} />
        <meshStandardMaterial
          map={textures.floor}
          roughness={0.88}
          metalness={0.16}
        />
      </mesh>

      {/* Architectural recessed runway plinth with cyan hairline edge */}
      <group position={[0, 0.015, 0]}>
        <mesh receiveShadow={!isSoftwareGl}>
          <boxGeometry args={[spanWidth, 0.03, 2.34]} />
          <meshStandardMaterial
            color="#071024"
            roughness={0.55}
            metalness={0.42}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
          />
        </mesh>
        <lineSegments geometry={geometries.runwayEdges}>
          <lineBasicMaterial color="#22d3ee" transparent opacity={0.22} />
        </lineSegments>
      </group>

      {/* Procedural week index label strip (W01..W16) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.036, 1.62]}>
        <planeGeometry args={[count * SPACING, 1.06]} />
        <meshBasicMaterial
          map={textures.labels}
          transparent
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {/* Horizontal Weekly Cap Reference Plane */}
      {showCapPlane && (
        <group position={[0, 0.16 + CAP_Y, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
            <planeGeometry args={[spanWidth, 2.5]} />
            <meshBasicMaterial
              color="#f43f5e"
              transparent
              opacity={0.065}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <lineSegments geometry={geometries.capEdges}>
            <lineBasicMaterial color="#fb7185" transparent opacity={0.68} />
          </lineSegments>
        </group>
      )}

      {/* Instanced composite 16-week towers */}
      <instancedMesh
        ref={plinthRef}
        args={[geometries.plinth, undefined, count]}
        frustumCulled={false}
        receiveShadow={!isSoftwareGl}
      >
        <meshStandardMaterial roughness={0.38} metalness={0.7} />
      </instancedMesh>

      <instancedMesh
        ref={coreRef}
        args={[geometries.core, undefined, count]}
        frustumCulled={false}
        castShadow={!isSoftwareGl}
        receiveShadow={!isSoftwareGl}
      >
        <meshStandardMaterial roughness={0.28} metalness={0.32} />
      </instancedMesh>

      <instancedMesh
        ref={crownRef}
        args={[geometries.crown, undefined, count]}
        frustumCulled={false}
      >
        <meshStandardMaterial
          roughness={0.16}
          metalness={0.86}
          emissive="#0f172a"
          emissiveIntensity={0.28}
        />
      </instancedMesh>

      <instancedMesh
        ref={ribRef}
        args={[geometries.rib, undefined, count]}
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.72} metalness={0.45} />
      </instancedMesh>

      <instancedMesh
        ref={haloRef}
        args={[geometries.halo, undefined, count]}
        frustumCulled={false}
      >
        <meshStandardMaterial
          color="#fb7185"
          emissive="#f43f5e"
          emissiveIntensity={1.35}
          roughness={0.18}
          metalness={0.55}
        />
      </instancedMesh>

      {/* Soft translucent glow sleeves wrapping overloaded peaks */}
      <instancedMesh
        ref={glowSleeveRef}
        args={[geometries.glowSleeve, undefined, count]}
        frustumCulled={false}
        renderOrder={4}
      >
        <meshBasicMaterial
          ref={glowMatRef}
          color="#fb7185"
          transparent
          opacity={0.14}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>

      {/* Before-flatten wireframe ghost silhouettes */}
      <instancedMesh
        ref={ghostRef}
        args={[geometries.ghost, undefined, count]}
        frustumCulled={false}
        renderOrder={3}
      >
        <meshBasicMaterial
          color={SCENE_COLORS.ghost}
          wireframe
          transparent
          opacity={0.3}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Simplified invisible raycast hit-boxes */}
      {weeks.map((w, i) => (
        <mesh
          key={w.weekIndex}
          geometry={geometries.hitBox}
          position={[towerX(i, count), 0, 0]}
          onPointerMove={handlePointerMove(i)}
          onPointerOut={handlePointerOut}
          onClick={handleClick(w.weekIndex)}
          visible={false}
        >
          <meshBasicMaterial transparent opacity={0} />
        </mesh>
      ))}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={[0, 2.25, 0]}
        enableDamping={!isSoftwareGl && !reducedMotion}
        dampingFactor={0.055}
        minDistance={8}
        maxDistance={32}
        minPolarAngle={0.22}
        maxPolarAngle={Math.PI / 2 - 0.06}
      />
    </>
  );
}

export function SemesterSkyline3D({
  weeks,
  beforeWeeks,
  weeklyCapHours,
  studentCount,
  metricMode,
  selectedWeekIndex,
  highlightWeekIndex,
  animTrigger,
  onSelectWeek,
  onMetricModeChange,
  onFallbackTo2D,
}: SemesterSkyline3DProps) {
  const { supported, isSoftwareGl } = useWebGLStatus();
  const reducedMotion = useReducedMotion();
  const [contextLost, setContextLost] = useState(false);
  const [ready, setReady] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('hero');
  const [cameraVersion, setCameraVersion] = useState(0);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'default';
    };
  }, []);

  if (!supported || contextLost) {
    return (
      <div className="cwr-card flex h-[480px] flex-col items-center justify-center gap-4 rounded-2xl p-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10">
          <AlertTriangle className="h-6 w-6 text-amber-400" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-base font-semibold text-slate-50">
            WebGL 3D view is unavailable
          </h3>
          <p className="max-w-md text-xs leading-relaxed text-slate-400">
            {contextLost
              ? 'The graphics context was interrupted. Switch to the interactive 2D heatmap for full functionality.'
              : 'This browser does not support WebGL rendering. Use the accessible 2D heatmap view for every feature.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onFallbackTo2D}
          className="cwr-btn-primary rounded-xl px-4 py-2 text-xs font-semibold"
        >
          Open 2D Heatmap View
        </button>
      </div>
    );
  }

  const hoveredWeek = hoveredIdx !== null ? weeks[hoveredIdx] : null;
  const hoveredBefore = hoveredIdx !== null && beforeWeeks ? beforeWeeks[hoveredIdx] : null;

  return (
    <div
      className="relative h-[470px] w-full overflow-hidden rounded-2xl border border-slate-800/70 bg-[#020617] shadow-[inset_0_1px_0_rgba(248,250,252,0.06)] sm:h-[540px]"
      aria-label="Interactive 3D Semester Skyline showing 16 week towers. Drag to orbit, scroll to zoom, click any tower to inspect."
    >
      {!ready && <SkylineViewportSkeleton label="Calibrating 3D semester skyline..." />}

      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 2]}
        camera={{ position: [0.6, 9.6, 17.6], fov: 38, near: 0.2, far: 120 }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          setReady(true);
          const canvas = gl.domElement;
          const onLost = (e: Event) => {
            e.preventDefault();
            setContextLost(true);
          };
          const onRestored = () => setContextLost(false);
          canvas.addEventListener('webglcontextlost', onLost, false);
          canvas.addEventListener('webglcontextrestored', onRestored, false);
        }}
      >
        <SkylineSceneInner
          weeks={weeks}
          beforeWeeks={beforeWeeks}
          weeklyCapHours={weeklyCapHours}
          studentCount={studentCount}
          metricMode={metricMode}
          selectedWeekIndex={selectedWeekIndex}
          highlightWeekIndex={highlightWeekIndex}
          hoveredIdx={hoveredIdx}
          setHoveredIdx={setHoveredIdx}
          onSelectWeek={onSelectWeek}
          cameraPreset={cameraPreset}
          cameraVersion={cameraVersion}
          animTrigger={animTrigger}
          isSoftwareGl={isSoftwareGl}
          reducedMotion={reducedMotion}
        />
      </Canvas>

      {/* Top-left semantic legend (opaque surface — zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-800/80 bg-[#040917]/94 px-3.5 py-2 text-[11px] font-medium text-slate-300 shadow-[inset_0_1px_0_rgba(248,250,252,0.05)]">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          Healthy
        </span>
        <span className="inline-flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          Near cap (80%+)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <OctagonAlert className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
          Over {weeklyCapHours}h cap
        </span>
        {beforeWeeks && (
          <span className="border-l border-slate-700/80 pl-3 font-mono text-[10px] text-rose-300">
            Wireframe = prior peak
          </span>
        )}
      </div>

      {/* Top-right precision hover tooltip */}
      {hoveredWeek && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-4 right-4 z-10 w-68 rounded-xl border border-slate-700/75 bg-[#040917]/96 p-4 text-xs shadow-2xl shadow-black/70"
        >
          <div className="flex items-baseline justify-between border-b border-slate-800/90 pb-2.5">
            <span className="text-sm font-semibold tracking-tight text-slate-50">
              Week {String(hoveredWeek.weekIndex).padStart(2, '0')}
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {formatShortDate(hoveredWeek.startDate)} – {formatShortDate(hoveredWeek.endDate)}
            </span>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-y-2 font-mono text-xs tabular-nums">
            <dt className="font-sans text-slate-400">Peak student</dt>
            <dd
              className={`text-right font-semibold ${
                hoveredWeek.peakStudentHours > weeklyCapHours
                  ? 'text-rose-400'
                  : hoveredWeek.peakStudentHours >= weeklyCapHours * 0.8
                    ? 'text-amber-400'
                    : 'text-emerald-400'
              }`}
            >
              {hoveredWeek.peakStudentHours.toFixed(1)}h
              {hoveredBefore &&
                Math.abs(hoveredBefore.peakStudentHours - hoveredWeek.peakStudentHours) > 0.1 && (
                  <span className="ml-1.5 text-[10px] font-normal text-slate-500 line-through">
                    {hoveredBefore.peakStudentHours.toFixed(1)}
                  </span>
                )}
            </dd>
            <dt className="font-sans text-slate-400">Batch average</dt>
            <dd className="text-right text-slate-200">
              {hoveredWeek.batchAvgHours.toFixed(1)}h
            </dd>
            <dt className="font-sans text-slate-400">Over cap</dt>
            <dd
              className={`text-right font-semibold ${
                hoveredWeek.studentsOverCap > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {hoveredWeek.studentsOverCap} / {studentCount}
            </dd>
            <dt className="font-sans text-slate-400">Deadlines due</dt>
            <dd className="text-right text-slate-200">
              {hoveredWeek.taskIdsDue.length}
            </dd>
          </dl>
          {hoveredWeek.isHiddenCrunch && (
            <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] leading-snug text-rose-200">
              Hidden elective spike: batch average looks healthy, yet {hoveredWeek.studentsOverCap} students exceed cap.
            </p>
          )}
          <p className="mt-2.5 text-[11px] font-medium text-cyan-300">
            Click tower to open drilldown
          </p>
        </div>
      )}

      {/* Collapsible unified bottom control dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3.5 z-10 flex flex-col items-center px-3">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1 rounded-lg border border-slate-800/80 bg-[#040917]/94 px-2.5 py-1 text-[11px] font-medium text-slate-400 transition-colors duration-200 hover:border-slate-700 hover:text-slate-100"
          aria-expanded={dockOpen}
        >
          {dockOpen ? (
            <>
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
              Hide controls
            </>
          ) : (
            <>
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
              Show controls
            </>
          )}
        </button>

        {dockOpen && (
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-800/85 bg-[#040917]/96 px-2.5 py-2 text-xs shadow-[inset_0_1px_0_rgba(248,250,252,0.06),0_14px_34px_-12px_rgba(0,0,0,0.9)]">
            <div
              className="flex items-center gap-0.5 rounded-lg bg-[#0b1326] p-0.5 border border-slate-800/80"
              role="group"
              aria-label="Tower height metric"
            >
              {(
                [
                  { id: 'peak', label: 'Peak Student' },
                  { id: 'average', label: 'Batch Avg' },
                  { id: 'overloaded', label: 'Overloaded Count' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onMetricModeChange(item.id)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                    metricMode === item.id
                      ? 'bg-gradient-to-b from-cyan-400 to-cyan-500 text-slate-950 font-semibold shadow-sm'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <span className="hidden h-4 w-px bg-slate-800 sm:inline-block" aria-hidden="true" />

            <div className="flex items-center gap-0.5" role="group" aria-label="Camera angle presets">
              <Compass className="mx-1 hidden h-3.5 w-3.5 text-slate-500 sm:inline" aria-hidden="true" />
              {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setCameraPreset(key);
                    setCameraVersion((v) => v + 1);
                  }}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-200 ${
                    cameraPreset === key
                      ? 'bg-slate-800/95 text-slate-50'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  {CAMERA_PRESETS[key].label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setCameraPreset('hero');
                  setCameraVersion((v) => v + 1);
                }}
                className="ml-0.5 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
                aria-label="Reset camera view"
                title="Reset camera"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
