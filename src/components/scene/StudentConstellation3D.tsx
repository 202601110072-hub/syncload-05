import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  OctagonAlert,
} from 'lucide-react';
import type { ElectiveClusterSummary, StudentLoadSummary } from '../../engine';
import { useReducedMotion, useWebGLStatus } from '../../hooks/useWebGLStatus';
import { SkylineViewportSkeleton } from '../ui/StatePrimitives';
import {
  SCENE_COLORS,
  StudioEnvironment,
  createLabelPlaneTexture,
  createRadarFloorTexture,
  writeLoadColor,
} from './sceneUtils';

interface StudentConstellation3DProps {
  students: StudentLoadSummary[];
  clusters: ElectiveClusterSummary[];
  weeklyCapHours: number;
  totalWeeks: number;
  selectedWeekFilter: number | 'peak';
  onChangeWeekFilter: (wk: number | 'peak') => void;
  onSelectStudent: (studentId: string) => void;
  onFallbackTo2D: () => void;
}

const CAP_Y = 3.5;
const MAX_Y = 6.2;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface NodeLayout {
  student: StudentLoadSummary;
  clusterIdx: number;
  x: number;
  z: number;
  anchorX: number;
  anchorZ: number;
  shortCombo: string;
}

interface ClusterAnchor {
  cluster: ElectiveClusterSummary;
  x: number;
  z: number;
  radius: number;
  shortTitle: string;
}

function shortenCombo(comboKey: string): string {
  const map: Record<string, string> = {
    'EL-ML': 'ML',
    'EL-CLD': 'Cloud',
    'EL-GFX': 'Graphics',
    'OE-FIN': 'FinEng',
    'OE-BIO': 'BioInfo',
    'OE-UX': 'UX Design',
  };
  return comboKey
    .split('+')
    .map((p) => map[p] ?? p)
    .join(' + ');
}

function buildConstellationLayout(
  students: StudentLoadSummary[],
  clusters: ElectiveClusterSummary[],
): { nodes: NodeLayout[]; anchors: ClusterAnchor[] } {
  const anchors: ClusterAnchor[] = [];
  const otherClusters = clusters.filter((c) => c.comboKey !== 'EL-ML+OE-FIN');
  const hiddenCluster = clusters.find((c) => c.comboKey === 'EL-ML+OE-FIN');

  const ordered: ElectiveClusterSummary[] = hiddenCluster
    ? [hiddenCluster, ...otherClusters]
    : [...clusters];

  const outerCount = Math.max(1, ordered.length - (hiddenCluster ? 1 : 0));
  const outerRadius = 7.45;

  ordered.forEach((cl, idx) => {
    if (hiddenCluster && idx === 0) {
      anchors.push({
        cluster: cl,
        x: 0,
        z: 0,
        radius: 2.08,
        shortTitle: shortenCombo(cl.comboKey),
      });
    } else {
      const ringIdx = hiddenCluster ? idx - 1 : idx;
      const angle = (ringIdx / outerCount) * Math.PI * 2 - Math.PI / 2;
      anchors.push({
        cluster: cl,
        x: Math.cos(angle) * outerRadius,
        z: Math.sin(angle) * outerRadius,
        radius: 1.35,
        shortTitle: shortenCombo(cl.comboKey),
      });
    }
  });

  const anchorByKey = new Map<string, { anchor: ClusterAnchor; idx: number }>();
  anchors.forEach((a, idx) => anchorByKey.set(a.cluster.comboKey, { anchor: a, idx }));

  const grouped = new Map<string, StudentLoadSummary[]>();
  for (const s of students) {
    const arr = grouped.get(s.electiveComboKey) ?? [];
    arr.push(s);
    grouped.set(s.electiveComboKey, arr);
  }

  const nodes: NodeLayout[] = [];
  for (const [key, members] of grouped.entries()) {
    const ref = anchorByKey.get(key);
    if (!ref) continue;
    const { anchor, idx: clusterIdx } = ref;
    const n = members.length;
    members.forEach((st, i) => {
      let r = anchor.radius;
      let a = (i / Math.max(1, n)) * Math.PI * 2;
      if (n >= 10) {
        if (i < 4) {
          r = anchor.radius * 0.44;
          a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        } else {
          r = anchor.radius;
          a = ((i - 4) / (n - 4)) * Math.PI * 2;
        }
      }
      nodes.push({
        student: st,
        clusterIdx,
        x: anchor.x + Math.cos(a) * r,
        z: anchor.z + Math.sin(a) * r,
        anchorX: anchor.x,
        anchorZ: anchor.z,
        shortCombo: anchor.shortTitle,
      });
    });
  }

  return { nodes, anchors };
}

function getStudentMetricHours(
  student: StudentLoadSummary,
  weekFilter: number | 'peak',
): { hours: number; weekIndex: number } {
  if (weekFilter === 'peak') {
    return { hours: student.peakWeeklyHours, weekIndex: student.peakWeekIndex };
  }
  const wk = student.weeks[weekFilter - 1];
  return { hours: wk ? wk.hours : 0, weekIndex: weekFilter };
}

function ClusterLabelPlate({
  anchor,
  overCount,
}: {
  anchor: ClusterAnchor;
  overCount: number;
}) {
  const { gl } = useThree();
  const highlight = overCount > 0;
  const tex = useMemo(
    () =>
      createLabelPlaneTexture(
        anchor.shortTitle,
        `${overCount}/${anchor.cluster.studentCount} over cap`,
        highlight,
        gl.capabilities.getMaxAnisotropy(),
      ),
    [anchor.shortTitle, anchor.cluster.studentCount, overCount, highlight, gl],
  );

  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[anchor.x, 0.045, anchor.z + anchor.radius + 0.74]}
    >
      <planeGeometry args={[2.75, 0.6]} />
      <meshBasicMaterial
        map={tex}
        transparent
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  );
}

interface InnerProps {
  nodes: NodeLayout[];
  anchors: ClusterAnchor[];
  weeklyCapHours: number;
  weekFilter: number | 'peak';
  hoveredIdx: number | null;
  setHoveredIdx: (idx: number | null) => void;
  onSelectStudent: (id: string) => void;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
}

function ConstellationInner({
  nodes,
  anchors,
  weeklyCapHours,
  weekFilter,
  hoveredIdx,
  setHoveredIdx,
  onSelectStudent,
  isSoftwareGl,
  reducedMotion,
}: InnerProps) {
  const { gl } = useThree();
  const sphereRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const stemRef = useRef<THREE.InstancedMesh>(null);
  const currentYRef = useRef<Float32Array>(new Float32Array(Math.max(1, nodes.length)));

  const floorTex = useMemo(
    () => createRadarFloorTexture(gl.capabilities.getMaxAnisotropy()),
    [gl],
  );
  useEffect(() => () => floorTex.dispose(), [floorTex]);

  const geometries = useMemo(() => {
    const sphere = new THREE.IcosahedronGeometry(0.27, 1);
    const ring = new THREE.TorusGeometry(0.42, 0.034, 8, 28);
    ring.rotateX(Math.PI / 2);
    const stem = new THREE.CylinderGeometry(0.018, 0.018, 1, 6);
    stem.translate(0, 0.5, 0);
    return { sphere, ring, stem };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [geometries]);

  const filamentGeo = useMemo(() => {
    const positions = new Float32Array(nodes.length * 6);
    nodes.forEach((n, i) => {
      positions[i * 6 + 0] = n.anchorX;
      positions[i * 6 + 1] = 0.05;
      positions[i * 6 + 2] = n.anchorZ;
      positions[i * 6 + 3] = n.x;
      positions[i * 6 + 4] = 0.05;
      positions[i * 6 + 5] = n.z;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return g;
  }, [nodes]);

  useEffect(() => () => filamentGeo.dispose(), [filamentGeo]);

  const overCountByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const n of nodes) {
      const { hours } = getStudentMetricHours(n.student, weekFilter);
      if (hours > weeklyCapHours + 1e-4) {
        map.set(n.student.electiveComboKey, (map.get(n.student.electiveComboKey) ?? 0) + 1);
      }
    }
    return map;
  }, [nodes, weekFilter, weeklyCapHours]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const sphere = sphereRef.current;
    const ring = ringRef.current;
    const stem = stemRef.current;
    if (!sphere || !ring || !stem) return;

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const { hours } = getStudentMetricHours(node.student, weekFilter);
      const ratio = weeklyCapHours > 0 ? hours / weeklyCapHours : 0;
      const isOver = hours > weeklyCapHours + 1e-4;
      const targetY = Math.max(0.45, Math.min(MAX_Y, ratio * CAP_Y));

      if (currentYRef.current[i] === 0 || reducedMotion) {
        currentYRef.current[i] = targetY;
      } else {
        currentYRef.current[i] = THREE.MathUtils.damp(
          currentYRef.current[i],
          targetY,
          5.5,
          delta,
        );
      }

      const bob = reducedMotion ? 0 : Math.sin(t * 2.0 + i * 0.55) * 0.055;
      const y = currentYRef.current[i] + bob;
      const isHovered = hoveredIdx === i;
      const nodeScale = isHovered ? 1.42 : isOver ? 1.16 : 0.96;

      _dummy.position.set(node.x, y, node.z);
      _dummy.rotation.set(0, reducedMotion ? 0 : t * 0.35 + i * 0.2, 0);
      _dummy.scale.setScalar(nodeScale);
      _dummy.updateMatrix();
      sphere.setMatrixAt(i, _dummy.matrix);

      writeLoadColor(ratio, isOver, _color);
      if (isHovered) _color.set('#22d3ee');
      sphere.setColorAt(i, _color);

      if (isOver || isHovered) {
        const pulse = reducedMotion ? 1 : 1 + 0.13 * Math.sin(t * 3.4 + i * 0.6);
        _dummy.position.set(node.x, y, node.z);
        _dummy.rotation.set(0.28, reducedMotion ? 0 : t * 0.85 + i, 0);
        _dummy.scale.setScalar(pulse * (isHovered ? 1.25 : 1));
      } else {
        _dummy.position.set(node.x, -10, node.z);
        _dummy.scale.setScalar(0.0001);
      }
      _dummy.updateMatrix();
      ring.setMatrixAt(i, _dummy.matrix);
      _color.set(isHovered ? '#22d3ee' : '#fb7185');
      ring.setColorAt(i, _color);

      _dummy.position.set(node.x, 0.04, node.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(isHovered ? 2.2 : 1, Math.max(0.1, y - 0.15), isHovered ? 2.2 : 1);
      _dummy.updateMatrix();
      stem.setMatrixAt(i, _dummy.matrix);
      _color.set(isHovered ? '#22d3ee' : isOver ? '#f43f5e' : '#1e293b');
      stem.setColorAt(i, _color);
    }

    sphere.instanceMatrix.needsUpdate = true;
    if (sphere.instanceColor) sphere.instanceColor.needsUpdate = true;
    ring.instanceMatrix.needsUpdate = true;
    if (ring.instanceColor) ring.instanceColor.needsUpdate = true;
    stem.instanceMatrix.needsUpdate = true;
    if (stem.instanceColor) stem.instanceColor.needsUpdate = true;
  });

  const onSphereMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (typeof e.instanceId === 'number' && e.instanceId !== hoveredIdx) {
      setHoveredIdx(e.instanceId);
      document.body.style.cursor = 'pointer';
    }
  };

  const onSphereOut = () => {
    setHoveredIdx(null);
    document.body.style.cursor = 'default';
  };

  const onSphereClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (typeof e.instanceId === 'number' && nodes[e.instanceId]) {
      onSelectStudent(nodes[e.instanceId].student.studentId);
    }
  };

  return (
    <>
      <color attach="background" args={[SCENE_COLORS.bg]} />
      <fog attach="fog" args={[SCENE_COLORS.fog, 22, 54]} />
      <StudioEnvironment intensity={0.72} />

      <hemisphereLight args={['#a5f3fc', '#020617', 0.9]} />
      <directionalLight position={[10, 18, 12]} intensity={1.55} color="#fff6e9" />
      <directionalLight position={[-12, 8, -10]} intensity={0.9} color="#22d3ee" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[52, 52]} />
        <meshStandardMaterial map={floorTex} roughness={0.88} metalness={0.16} />
      </mesh>

      {anchors.map((a) => {
        const over = overCountByKey.get(a.cluster.comboKey) ?? 0;
        const isRisk = over > 0;
        return (
          <group key={a.cluster.comboKey}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[a.x, 0.025, a.z]}>
              <ringGeometry args={[a.radius - 0.055, a.radius + 0.055, 48]} />
              <meshBasicMaterial
                color={isRisk ? '#f43f5e' : '#334155'}
                transparent
                opacity={isRisk ? 0.78 : 0.42}
                depthWrite={false}
              />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[a.x, 0.02, a.z]}>
              <circleGeometry args={[a.radius, 48]} />
              <meshBasicMaterial
                color={isRisk ? '#f43f5e' : '#0b1326'}
                transparent
                opacity={isRisk ? 0.11 : 0.52}
                depthWrite={false}
              />
            </mesh>
            <ClusterLabelPlate anchor={a} overCount={over} />
          </group>
        );
      })}

      <lineSegments geometry={filamentGeo}>
        <lineBasicMaterial color="#334155" transparent opacity={0.42} />
      </lineSegments>

      {/* Weekly Cap Disc */}
      <group position={[0, CAP_Y, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <circleGeometry args={[10.5, 64]} />
          <meshBasicMaterial
            color="#f43f5e"
            transparent
            opacity={0.05}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[10.42, 10.52, 64]} />
          <meshBasicMaterial color="#fb7185" transparent opacity={0.54} side={THREE.DoubleSide} />
        </mesh>
      </group>

      <instancedMesh
        ref={sphereRef}
        args={[geometries.sphere, undefined, nodes.length]}
        frustumCulled={false}
        onPointerMove={onSphereMove}
        onPointerOut={onSphereOut}
        onClick={onSphereClick}
      >
        <meshStandardMaterial roughness={0.2} metalness={0.38} />
      </instancedMesh>

      <instancedMesh
        ref={ringRef}
        args={[geometries.ring, undefined, nodes.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial
          color="#fb7185"
          emissive="#f43f5e"
          emissiveIntensity={1.25}
          roughness={0.18}
          metalness={0.62}
        />
      </instancedMesh>

      <instancedMesh
        ref={stemRef}
        args={[geometries.stem, undefined, nodes.length]}
        frustumCulled={false}
      >
        <meshBasicMaterial transparent opacity={0.58} />
      </instancedMesh>

      <OrbitControls
        makeDefault
        target={[0, 1.85, 0]}
        enableDamping={!isSoftwareGl && !reducedMotion}
        dampingFactor={0.055}
        minDistance={8}
        maxDistance={32}
        minPolarAngle={0.22}
        maxPolarAngle={Math.PI / 2 - 0.05}
      />
    </>
  );
}

export function StudentConstellation3D({
  students,
  clusters,
  weeklyCapHours,
  totalWeeks,
  selectedWeekFilter,
  onChangeWeekFilter,
  onSelectStudent,
  onFallbackTo2D,
}: StudentConstellation3DProps) {
  const { supported, isSoftwareGl } = useWebGLStatus();
  const reducedMotion = useReducedMotion();
  const [contextLost, setContextLost] = useState(false);
  const [ready, setReady] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [dockOpen, setDockOpen] = useState(true);

  const { nodes, anchors } = useMemo(
    () => buildConstellationLayout(students, clusters),
    [students, clusters],
  );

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
        <p className="max-w-md text-xs leading-relaxed text-slate-300">
          3D Student Constellation requires WebGL. Switch to the 2D Elective Cluster matrix instead.
        </p>
        <button
          type="button"
          onClick={onFallbackTo2D}
          className="cwr-btn-primary rounded-xl px-4 py-2 text-xs font-semibold"
        >
          Switch to 2D View
        </button>
      </div>
    );
  }

  const hoveredNode = hoveredIdx !== null ? nodes[hoveredIdx] : null;
  const hoveredMetric = hoveredNode
    ? getStudentMetricHours(hoveredNode.student, selectedWeekFilter)
    : null;

  return (
    <div
      className="relative h-[470px] w-full overflow-hidden rounded-2xl border border-slate-800/70 bg-[#020617] shadow-[inset_0_1px_0_rgba(248,250,252,0.06)] sm:h-[540px]"
      aria-label="Interactive 3D Student Constellation grouped by elective combination. Click any student node to open their load curve."
    >
      {!ready && <SkylineViewportSkeleton label="Mapping 60 student nodes..." />}

      <Canvas
        dpr={isSoftwareGl ? 1 : [1, 2]}
        camera={{ position: [0, 11.4, 16.6], fov: 39, near: 0.2, far: 120 }}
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
          canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          canvas.addEventListener('webglcontextrestored', () => setContextLost(false));
        }}
      >
        <ConstellationInner
          nodes={nodes}
          anchors={anchors}
          weeklyCapHours={weeklyCapHours}
          weekFilter={selectedWeekFilter}
          hoveredIdx={hoveredIdx}
          setHoveredIdx={setHoveredIdx}
          onSelectStudent={onSelectStudent}
          isSoftwareGl={isSoftwareGl}
          reducedMotion={reducedMotion}
        />
      </Canvas>

      {/* Top-left legend */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-800/80 bg-[#040917]/94 px-3.5 py-2 text-[11px] font-medium text-slate-300 shadow-[inset_0_1px_0_rgba(248,250,252,0.05)]">
        <span className="text-slate-400">
          {students.length} students · {clusters.length} elective tracks
        </span>
        <span className="inline-flex items-center gap-1.5 text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Healthy
        </span>
        <span className="inline-flex items-center gap-1.5 text-rose-400">
          <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
          Ringed = Over {weeklyCapHours}h cap
        </span>
      </div>

      {/* Hover readout */}
      {hoveredNode && hoveredMetric && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-4 right-4 z-10 w-68 rounded-xl border border-slate-700/75 bg-[#040917]/96 p-4 text-xs shadow-2xl shadow-black/70"
        >
          <div className="flex items-baseline justify-between border-b border-slate-800 pb-2">
            <span className="text-sm font-semibold tracking-tight text-slate-50">
              {hoveredNode.student.studentName}
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {hoveredNode.student.studentId}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-300">
            {hoveredNode.student.electiveComboLabel}
          </p>
          <dl className="mt-2.5 grid grid-cols-2 gap-y-1.5 font-mono tabular-nums">
            <dt className="font-sans text-slate-400">
              {selectedWeekFilter === 'peak'
                ? `Peak (Wk ${hoveredMetric.weekIndex})`
                : `Week ${selectedWeekFilter}`}
            </dt>
            <dd
              className={`text-right font-semibold ${
                hoveredMetric.hours > weeklyCapHours ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {hoveredMetric.hours.toFixed(1)}h
            </dd>
            <dt className="font-sans text-slate-400">Overloaded weeks</dt>
            <dd className="text-right text-slate-200">
              {hoveredNode.student.overloadedWeeksCount}
            </dd>
            <dt className="font-sans text-slate-400">Section</dt>
            <dd className="text-right text-slate-200">{hoveredNode.student.batch}</dd>
          </dl>
          <p className="mt-2.5 text-[11px] font-medium text-cyan-300">
            Click node to open load curve
          </p>
        </div>
      )}

      {/* Collapsible bottom dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3.5 z-10 flex flex-col items-center px-3">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1 rounded-lg border border-slate-800/80 bg-[#040917]/94 px-2.5 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-100"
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
            <span className="pl-1 text-slate-400">Slice</span>
            <div className="flex items-center gap-0.5 rounded-lg border border-slate-800/80 bg-[#0b1326] p-0.5">
              {(
                [
                  { id: 11 as const, label: 'Wk 11 (Hidden Group)' },
                  { id: 'peak' as const, label: 'Semester Peak' },
                  { id: 6 as const, label: 'Wk 6' },
                  { id: 9 as const, label: 'Wk 9' },
                ] as const
              ).map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  onClick={() => onChangeWeekFilter(opt.id)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                    selectedWeekFilter === opt.id
                      ? 'bg-gradient-to-b from-cyan-400 to-cyan-500 font-semibold text-slate-950'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center text-slate-400">
              <span className="sr-only">Pick any semester week</span>
              <select
                value={selectedWeekFilter === 'peak' ? 'peak' : String(selectedWeekFilter)}
                onChange={(e) =>
                  onChangeWeekFilter(
                    e.target.value === 'peak' ? 'peak' : Number(e.target.value),
                  )
                }
                className="cwr-input rounded-lg px-2.5 py-1.5 font-mono text-xs"
              >
                <option value="peak">Any: Peak</option>
                {Array.from({ length: totalWeeks }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Week {i + 1}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
