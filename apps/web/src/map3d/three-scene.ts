import {
  SNAPSHOT_STRIDE, type Basemap, type LandmarksData, type NetworkData, type Origin, type SignalView,
} from '@smtf/shared';
import * as THREE from 'three';
import { landmarks as defaultLandmarks } from '../data/hoan-kiem.ts';
import { bufferNeed, interpolate, type FramePair } from '../sim/frames.ts';
import {
  buildHeatIndex, HEAT_TAU_S, sampleHeat, type HeatIndex, type HeatSmoothState,
} from '../sim/heat.ts';
import { buildLandmarksGroup } from './landmarks3d.ts';
import { mercatorPerLocalMeter } from './mercator.ts';
import { buildJunctions, buildRoads, ROAD_Z_M, updateRoadHeat, type StaticMeshData } from './ribbon.ts';
import { buildRoadMarkings } from './road-markings.ts';
import type { Live3DState } from './scene-types.ts';
import { SIGNAL_STATE_RGB, signalPolePositions, signalStatesByNodeId } from './signals.ts';
import { ROAD_SURFACE_Z_M, vehicleDisplayScale, writeVehicleInstance } from './vehicle-matrix.ts';
import { buildVehicleGeometry, vehicleColorRgb } from './vehicle-models.ts';
import { buildWaterMesh } from './water.ts';

const HEAT_REFRESH_MS = 400;
const POLE_HEIGHT_M = 8.4;
const ARM_LEN_M = 2.8;
const POLE_SIZE_M = 0.48;
const LAMP_RADIUS_M = 1.45;

export interface SceneUpdateResult { vehicles: number; byClass: [number, number, number] }

export interface ThreeScene {
  scene: THREE.Scene;
  camera: THREE.Camera;
  update(frames: FramePair, live: Live3DState, now: number, zoom: number): SceneUpdateResult;
  dispose(): void;
}

interface Batch { mesh: THREE.InstancedMesh; geometry: THREE.BufferGeometry; material: THREE.MeshLambertMaterial }

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function staticColorMesh(data: StaticMeshData): THREE.Mesh {
  const lin = new Float32Array(data.colors.length);
  for (let i = 0; i < data.colors.length; i++) lin[i] = srgbToLinear(data.colors[i]!);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  g.setAttribute('color', new THREE.BufferAttribute(lin, 3));
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

export function createThreeScene(
  network: NetworkData, basemap: Basemap, initialVehicles = 0, landmarks: LandmarksData = defaultLandmarks,
): ThreeScene {
  const origin: Origin = [network.bbox[0], network.bbox[1]];
  const u = mercatorPerLocalMeter(origin[1]);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.85));
  const sun = new THREE.DirectionalLight(0xfffbeb, 1.35);
  sun.position.set(-1, -1, 2.5);
  scene.add(sun);

  scene.add(buildWaterMesh(basemap, origin, u));
  scene.add(staticColorMesh(buildJunctions(network, origin, u)));

  const roads = buildRoads(network, origin, u);
  const roadColors = new THREE.BufferAttribute(new Float32Array(roads.colors.length), 3);
  const writeRoadColors = (): void => {
    const dst = roadColors.array as Float32Array;
    for (let i = 0; i < roads.colors.length; i++) dst[i] = srgbToLinear(roads.colors[i]!);
    roadColors.needsUpdate = true;
  };
  writeRoadColors();
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute('position', new THREE.BufferAttribute(roads.positions, 3));
  roadGeometry.setAttribute('color', roadColors);
  roadGeometry.computeBoundingSphere();
  const roadMesh = new THREE.Mesh(roadGeometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  roadMesh.frustumCulled = false;
  scene.add(roadMesh);

  scene.add(staticColorMesh(buildRoadMarkings(network, origin, u)));
  scene.add(buildLandmarksGroup(landmarks, origin, u));

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpAxis = new THREE.Vector3(0, 0, 1);
  const tmpScale = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  // Cột đèn đặt ngoài mép vỉa hè + cần vươn hướng vào ngã tư.
  const signalNodes = network.nodes.filter((n) => n.signal);
  const signalCount = signalNodes.length;
  const polesMap = signalPolePositions(network, origin);
  const poleMat = new THREE.MeshLambertMaterial({ color: '#475569' });
  const poleMesh = new THREE.InstancedMesh(unitBox, poleMat, Math.max(1, signalCount));
  const armMesh = new THREE.InstancedMesh(unitBox, poleMat, Math.max(1, signalCount));
  const lampMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), Math.max(1, signalCount),
  );
  poleMesh.frustumCulled = armMesh.frustumCulled = lampMesh.frustumCulled = false;
  poleMesh.count = armMesh.count = lampMesh.count = signalCount;
  for (let i = 0; i < signalCount; i++) {
    const node = signalNodes[i]!;
    const p = polesMap.get(node.id);
    const pe = p ? p.poleEast : 0;
    const pn = p ? p.poleNorth : 0;
    const armAng = p ? p.armAngle : 0;
    tmpMat.compose(
      tmpPos.set(pe * u, -pn * u, (ROAD_Z_M + POLE_HEIGHT_M / 2) * u),
      tmpQuat.identity(),
      tmpScale.set(POLE_SIZE_M * u, POLE_SIZE_M * u, POLE_HEIGHT_M * u),
    );
    poleMesh.setMatrixAt(i, tmpMat);
    const armMidE = pe + Math.cos(armAng) * (ARM_LEN_M / 2);
    const armMidN = pn + Math.sin(armAng) * (ARM_LEN_M / 2);
    tmpMat.compose(
      tmpPos.set(armMidE * u, -armMidN * u, (ROAD_Z_M + POLE_HEIGHT_M - 0.3) * u),
      tmpQuat.setFromAxisAngle(tmpAxis, -armAng),
      tmpScale.set(ARM_LEN_M * u, 0.3 * u, 0.3 * u),
    );
    armMesh.setMatrixAt(i, tmpMat);
    const tipE = pe + Math.cos(armAng) * ARM_LEN_M;
    const tipN = pn + Math.sin(armAng) * ARM_LEN_M;
    tmpMat.compose(
      tmpPos.set(tipE * u, -tipN * u, (ROAD_Z_M + POLE_HEIGHT_M - 0.4) * u),
      tmpQuat.identity(),
      tmpScale.set(LAMP_RADIUS_M * u, LAMP_RADIUS_M * u, LAMP_RADIUS_M * u),
    );
    lampMesh.setMatrixAt(i, tmpMat);
    lampMesh.setColorAt(i, tmpColor.setRGB(SIGNAL_STATE_RGB[0]![0], SIGNAL_STATE_RGB[0]![1], SIGNAL_STATE_RGB[0]![2], THREE.SRGBColorSpace));
  }
  poleMesh.instanceMatrix.needsUpdate = armMesh.instanceMatrix.needsUpdate = lampMesh.instanceMatrix.needsUpdate = true;
  if (lampMesh.instanceColor) lampMesh.instanceColor.needsUpdate = true;
  scene.add(poleMesh, armMesh, lampMesh);

  // Một InstancedMesh mỗi loại xe (đa khối + bảng màu từng xe).
  const batches: Batch[] = [];
  const initialCap = Math.max(256, initialVehicles + 16);
  for (let cls = 0; cls < 3; cls++) {
    const geometry = buildVehicleGeometry(cls);
    const material = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    const mesh = new THREE.InstancedMesh(geometry, material, initialCap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    batches.push({ mesh, geometry, material });
  }
  const ensureCapacity = (batch: Batch, needed: number): void => {
    const capacity = batch.mesh.instanceMatrix.count;
    if (needed <= capacity) return;
    const next = new THREE.InstancedMesh(batch.geometry, batch.material, Math.max(needed, capacity * 2));
    next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    next.frustumCulled = false;
    next.count = 0;
    scene.remove(batch.mesh);
    batch.mesh.dispose();
    scene.add(next);
    batch.mesh = next;
  };

  let lastSignals: SignalView | null | undefined;
  const applySignals = (signals: SignalView | null): void => {
    const states = signalStatesByNodeId(network.nodes, signals);
    for (let i = 0; i < signalCount; i++) {
      const rgb = SIGNAL_STATE_RGB[states.get(signalNodes[i]!.id) ?? 0] ?? SIGNAL_STATE_RGB[0]!;
      lampMesh.setColorAt(i, tmpColor.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace));
    }
    if (lampMesh.instanceColor) lampMesh.instanceColor.needsUpdate = true;
  };

  let heatIndex: HeatIndex | null = null;
  let smoothed: HeatSmoothState | null = null;
  let heatApplied = false;
  let lastHeatAt = -Infinity;
  let scratch = new Float32Array(0);

  const update = (frames: FramePair, live: Live3DState, now: number, zoom: number): SceneUpdateResult => {
    if (live.signals !== lastSignals) {
      lastSignals = live.signals;
      applySignals(live.signals);
    }
    if (live.showHeat) {
      if (!heatIndex) heatIndex = buildHeatIndex(network, origin);
      const f = frames.curr;
      if (f && now - lastHeatAt >= HEAT_REFRESH_MS) {
        lastHeatAt = now;
        const next = sampleHeat(heatIndex, f.buf, f.count, f.simTimeS, smoothed, HEAT_TAU_S);
        if (next !== smoothed) {
          smoothed = next;
          updateRoadHeat(roads, smoothed.values, true);
          writeRoadColors();
          heatApplied = true;
        }
      }
    } else if (heatApplied) {
      updateRoadHeat(roads, null, false);
      writeRoadColors();
      heatApplied = false;
      smoothed = null;
      lastHeatAt = -Infinity;
    }

    const counts: [number, number, number] = [0, 0, 0];
    let total = 0;
    const frame = frames.curr;
    if (live.showVehicles && frame) {
      const need = bufferNeed(frames);
      if (scratch.length < need) scratch = new Float32Array(need * 2);
      const n = interpolate(frames, now, scratch);
      for (let k = 0; k < n; k++) {
        const o = k * SNAPSHOT_STRIDE;
        if (!Number.isFinite(scratch[o + 1]!) || !Number.isFinite(scratch[o + 2]!)) continue;
        const raw = scratch[o + 4]!;
        const cls = raw === 0 || raw === 2 ? raw : 1;
        counts[cls] = counts[cls]! + 1;
        total++;
      }
      for (let cls = 0; cls < 3; cls++) ensureCapacity(batches[cls]!, counts[cls]!);
      const cursors = [0, 0, 0];
      const sizeScale = vehicleDisplayScale(zoom);
      for (let k = 0; k < n; k++) {
        const o = k * SNAPSHOT_STRIDE;
        const x = scratch[o + 1]!;
        const y = scratch[o + 2]!;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const raw = scratch[o + 4]!;
        const cls = raw === 0 || raw === 2 ? raw : 1;
        const idx = cursors[cls]!;
        cursors[cls] = idx + 1;
        const mesh = batches[cls]!.mesh;
        const arr = mesh.instanceMatrix.array as Float32Array;
        writeVehicleInstance(arr, idx, x, y, scratch[o + 3]!, cls, u, ROAD_SURFACE_Z_M, sizeScale);
        const rgb = vehicleColorRgb(scratch[o]!, cls);
        mesh.setColorAt(idx, tmpColor.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace));
      }
      for (let cls = 0; cls < 3; cls++) {
        const mesh = batches[cls]!.mesh;
        mesh.count = counts[cls]!;
        mesh.visible = counts[cls]! > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    } else {
      for (const batch of batches) {
        batch.mesh.count = 0;
        batch.mesh.visible = false;
      }
    }
    return { vehicles: total, byClass: counts };
  };

  const dispose = (): void => {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
      const material = mesh.material;
      if (Array.isArray(material)) for (const m of material) materials.add(m);
      else if (material) materials.add(material);
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return { scene, camera: new THREE.Camera(), update, dispose };
}
