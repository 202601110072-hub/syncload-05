import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { WeekAggregate } from '../../engine';
import { useReducedMotion, useWebGLStatus } from '../../hooks/useWebGLStatus';
import {
  StudioEnvironment,
  createWeekLabelsTexture,
  writeLoadColor,
} from './sceneUtils';

interface FacultyPreview3DProps {
  baselineWeeks: WeekAggregate[];
  proposedWeeks: WeekAggregate[];
  targetWeekIndex: number;
  weeklyCapHours: number;
  isPreviewingAlternative: boolean;
}

const CAP_Y = 3.1;
const MAX_H = 5.4;
const SPACING = 0.88;
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function MiniSkylineInner({
  baselineWeeks,
  proposedWeeks,
  targetWeekIndex,
  weeklyCapHours,
  isPreviewingAlternative,
  isSoftwareGl,
  reducedMotion,
}: FacultyPreview3DProps & { isSoftwareGl: boolean; reducedMotion: boolean }) {
  const { gl } = useThree();
  const count = proposedWeeks.length;
  const baseRef = useRef<THREE.InstancedMesh>(null);
  const deltaRef = useRef<THREE.InstancedMesh>(null);
  const markerRef = useRef<THREE.Mesh>(null);

  const curBaseRef = useRef<Float32Array>(new Float32Array(count));
  const curPropRef = useRef<Float32Array>(new Float32Array(count));

  const labelTex = useMemo(
    () => createWeekLabelsTexture(count, gl.capabilities.getMaxAnisotropy()),
    [count, gl],
  );
  useEffect(() => () => labelTex.dispose(), [labelTex]);

  const { boxGeo, capEdgesGeo } = useMemo(() => {
    const g = new THREE.BoxGeometry(0.62, 1, 0.78);
    g.translate(0, 0.5, 0);
    const tmp = new THREE.BoxGeometry(count * SPACING + 0.8, 0.015, 1.5);
    const edges = new THREE.EdgesGeometry(tmp);
    tmp.dispose();
    return { boxGeo: g, capEdgesGeo: edges };
  }, [count]);
  useEffect(() => {
    return () => {
      boxGeo.dispose();
      capEdgesGeo.dispose();
    };
  }, [boxGeo, capEdgesGeo]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const baseMesh = baseRef.current;
    const deltaMesh = deltaRef.current;
    if (!baseMesh || !deltaMesh) return;

    for (let i = 0; i < count; i++) {
      const bVal = baselineWeeks[i]?.peakStudentHours ?? 0;
      const pVal = proposedWeeks[i]?.peakStudentHours ?? 0;
      const bH = Math.max(0.12, Math.min(MAX_H, (bVal / weeklyCapHours) * CAP_Y));
      const pH = Math.max(0.12, Math.min(MAX_H, (pVal / weeklyCapHours) * CAP_Y));

      if (curBaseRef.current[i] === 0 || reducedMotion) {
        curBaseRef.current[i] = bH;
        curPropRef.current[i] = pH;
      } else {
        curBaseRef.current[i] = THREE.MathUtils.damp(curBaseRef.current[i], bH, 8, dt);
        curPropRef.current[i] = THREE.MathUtils.damp(curPropRef.current[i], pH, 8, dt);
      }

      const x = (i - (count - 1) / 2) * SPACING;
      const isTarget = i + 1 === targetWeekIndex;
      const hBase = curBaseRef.current[i];
      const hProp = curPropRef.current[i];
      const addedH = Math.max(0, hProp - hBase);

      _dummy.position.set(x, 0.06, 0);
      _dummy.scale.set(isTarget ? 1.08 : 0.96, hBase, isTarget ? 1.08 : 0.96);
      _dummy.updateMatrix();
      baseMesh.setMatrixAt(i, _dummy.matrix);

      const baseRatio = bVal / weeklyCapHours;
      writeLoadColor(baseRatio, bVal > weeklyCapHours + 1e-4, _color);
      if (!isTarget) {
        _color.multiplyScalar(0.5);
      }
      baseMesh.setColorAt(i, _color);

      if (addedH > 0.03) {
        const pulse =
          !reducedMotion && pVal > weeklyCapHours ? 1 + 0.065 * Math.sin(t * 4.6) : 1;
        _dummy.position.set(x, 0.06 + hBase, 0);
        _dummy.scale.set(1.1 * pulse, addedH, 1.1 * pulse);
      } else {
        _dummy.position.set(x, -10, 0);
        _dummy.scale.set(0.0001, 0.0001, 0.0001);
      }
      _dummy.updateMatrix();
      deltaMesh.setMatrixAt(i, _dummy.matrix);
      _color.set(
        pVal > weeklyCapHours + 1e-4
          ? '#fb7185'
          : isPreviewingAlternative
            ? '#34d399'
            : '#22d3ee',
      );
      deltaMesh.setColorAt(i, _color);
    }

    baseMesh.instanceMatrix.needsUpdate = true;
    if (baseMesh.instanceColor) baseMesh.instanceColor.needsUpdate = true;
    deltaMesh.instanceMatrix.needsUpdate = true;
    if (deltaMesh.instanceColor) deltaMesh.instanceColor.needsUpdate = true;

    if (markerRef.current && targetWeekIndex >= 1 && targetWeekIndex <= count) {
      const targetX = (targetWeekIndex - 1 - (count - 1) / 2) * SPACING;
      markerRef.current.position.x = reducedMotion
        ? targetX
        : THREE.MathUtils.damp(markerRef.current.position.x, targetX, 10, dt);
    }
  });

  const spanW = count * SPACING + 0.8;

  return (
    <>
      <color attach="background" args={['#020617']} />
      <fog attach="fog" args={['#020617', 14, 30]} />
      <StudioEnvironment intensity={0.65} />
      <hemisphereLight args={['#a5f3fc', '#020617', 0.9]} />
      <directionalLight position={[8, 14, 10]} intensity={1.45} color="#fff6e9" />
      <directionalLight position={[-8, 6, -8]} intensity={0.65} color="#22d3ee" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[spanW + 8, 10]} />
        <meshStandardMaterial color="#050c1d" roughness={0.88} metalness={0.18} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 1.06]}>
        <planeGeometry args={[count * SPACING, 0.72]} />
        <meshBasicMaterial map={labelTex} transparent depthWrite={false} />
      </mesh>

      <mesh ref={markerRef} position={[0, 0.03, 0]}>
        <boxGeometry args={[0.84, 0.06, 1.08]} />
        <meshBasicMaterial color={isPreviewingAlternative ? '#10b981' : '#22d3ee'} />
      </mesh>

      <group position={[0, 0.06 + CAP_Y, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[spanW, 1.5]} />
          <meshBasicMaterial
            color="#f43f5e"
            transparent
            opacity={0.075}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <lineSegments geometry={capEdgesGeo}>
          <lineBasicMaterial color="#fb7185" transparent opacity={0.72} />
        </lineSegments>
      </group>

      <instancedMesh ref={baseRef} args={[boxGeo, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial roughness={0.34} metalness={0.28} />
      </instancedMesh>

      <instancedMesh ref={deltaRef} args={[boxGeo, undefined, count]} frustumCulled={false}>
        <meshStandardMaterial
          roughness={0.18}
          metalness={0.44}
          emissive="#0f172a"
          emissiveIntensity={0.5}
        />
      </instancedMesh>

      <OrbitControls
        enablePan={false}
        enableZoom={false}
        enableDamping={!isSoftwareGl && !reducedMotion}
        target={[0, 1.8, 0]}
        minPolarAngle={0.45}
        maxPolarAngle={Math.PI / 2 - 0.12}
      />
    </>
  );
}

export function FacultyPreview3D(props: FacultyPreview3DProps) {
  const { supported, isSoftwareGl } = useWebGLStatus();
  const reducedMotion = useReducedMotion();
  const [lost, setLost] = useState(false);

  if (!supported || lost) {
    const maxVal = Math.max(
      props.weeklyCapHours * 1.4,
      ...props.proposedWeeks.map((w) => w.peakStudentHours),
    );
    return (
      <div className="flex h-56 items-end gap-1.5 rounded-xl border border-slate-800/80 bg-[#020617] p-4">
        {props.proposedWeeks.map((w, i) => {
          const base = props.baselineWeeks[i]?.peakStudentHours ?? 0;
          const isTarget = w.weekIndex === props.targetWeekIndex;
          const over = w.peakStudentHours > props.weeklyCapHours;
          return (
            <div key={w.weekIndex} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <div className="relative flex w-full flex-1 items-end">
                <div
                  className={`w-full rounded-t transition-all duration-300 ${
                    over
                      ? 'pattern-danger border border-rose-400/70'
                      : isTarget
                        ? 'bg-cyan-400'
                        : 'bg-emerald-500/50'
                  }`}
                  style={{ height: `${Math.max(4, (w.peakStudentHours / maxVal) * 100)}%` }}
                  title={`Wk ${w.weekIndex}: ${base.toFixed(1)}h → ${w.peakStudentHours.toFixed(1)}h`}
                />
              </div>
              <span
                className={`font-mono text-[10px] ${
                  isTarget ? 'font-semibold text-cyan-300' : 'text-slate-500'
                }`}
              >
                {w.weekIndex}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="relative h-60 w-full overflow-hidden rounded-xl border border-slate-800/80 bg-[#020617] shadow-[inset_0_1px_0_rgba(248,250,252,0.05)]"
      aria-label="Live 3D mini skyline preview highlighting the target week impact of this deadline."
    >
      <Canvas
        dpr={isSoftwareGl ? 1 : [1, 2]}
        camera={{ position: [0.2, 6.2, 12.2], fov: 36, near: 0.2, far: 80 }}
        gl={{
          antialias: !isSoftwareGl,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setLost(true);
          });
          gl.domElement.addEventListener('webglcontextrestored', () => setLost(false));
        }}
      >
        <MiniSkylineInner
          {...props}
          isSoftwareGl={isSoftwareGl}
          reducedMotion={reducedMotion}
        />
      </Canvas>
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-3 rounded-lg border border-slate-800/85 bg-[#040917]/95 px-3 py-1.5 text-[11px] font-medium text-slate-300">
        <span>
          3D impact · Target{' '}
          <span className="font-mono text-cyan-300">W{String(props.targetWeekIndex).padStart(2, '0')}</span>
        </span>
        {props.isPreviewingAlternative && (
          <span className="border-l border-slate-700 pl-2.5 text-emerald-300">
            Previewing suggestion
          </span>
        )}
      </div>
    </div>
  );
}
