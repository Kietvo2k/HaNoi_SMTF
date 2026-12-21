import {
  lonLatToLocal, SNAPSHOT_STRIDE, type Basemap, type NetworkData, type Origin, type SignalView,
} from '@smtf/shared';
import * as THREE from 'three';
import { interpolate, type FramePair } from '../sim/frames.ts';
import {
  buildHeatIndex, HEAT_TAU_S, sampleHeat, type HeatIndex, type HeatSmoothState,
} from '../sim/heat.ts';
import { mercatorPerLocalMeter } from './mercator.ts';
import { buildRoads, ROAD_Z_M, updateRoadHeat } from './ribbon.ts';
import type { Live3DState } from './scene-types.ts';
import { SIGNAL_STATE_RGB, signalStatesByNodeId } from './signals.ts';
import { ROAD_SURFACE_Z_M, VEHICLE_DIMS_M, vehicleDisplayScale, writeVehicleInstance } from './vehicle-matrix.ts';
import { buildWaterMesh } from './water.ts';

// Dựng cảnh ba chiều từ chính đồ thị network.json + basemap.json (không dữ liệu mới, không mạng).
const VEHICLE_COLORS = ['#2563eb', '#dc2626', '#d97706'] as const;
const HEAT_REFRESH_MS = 400;
// Kích thước phóng đại vừa đủ để thấy cột và màu đèn ở tầm nhìn toàn mạng (~0,65 px/mét).
const POLE_HEIGHT_M = 10;
const LAMP_HEIGHT_M = 10.6;
const POLE_SIZE_M = 0.8;
const LAMP_RADIUS_M = 2.2;

export interface SceneUpdateResult { vehicles: number; byClass: [number, number, number] }

export interface ThreeScene {
  scene: THREE.Scene;
  camera: THREE.Camera;
  update(frames: FramePair, live: Live3DState, now: number, zoom: number): SceneUpdateResult;
  dispose(): void;
}

interface Batch { mesh: THREE.InstancedMesh; material: THREE.MeshLambertMaterial }

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function createThreeScene(network: NetworkData, basemap: Basemap, initialVehicles = 0): ThreeScene {
  // Gốc khung cục bộ của ảnh chụp = góc tây-nam bbox (packages/sim/src/engine/network.ts), cùng gốc dựng hình.
  const origin: Origin = [network.bbox[0], network.bbox[1]];
  const u = mercatorPerLocalMeter(origin[1]);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.8));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-1, -1, 2.5);
  scene.add(sun);

  const water = buildWaterMesh(basemap, origin, u);
  scene.add(water);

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
  const roadMesh = new THREE.Mesh(roadGeometry, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide,
  }));
  roadMesh.frustumCulled = false;
  scene.add(roadMesh);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  // Cột đèn tại nút có đèn; bóng đèn đổi màu theo trạng thái pha hiện tại.
  const signalNodes = network.nodes.filter((n) => n.signal);
  const signalCount = signalNodes.length;
  const poleMesh = new THREE.InstancedMesh(unitBox, new THREE.MeshLambertMaterial({ color: '#64748b' }), Math.max(1, signalCount));
  const lampMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), Math.max(1, signalCount),
  );
  poleMesh.frustumCulled = false;
  lampMesh.frustumCulled = false;
  poleMesh.count = signalCount;
  lampMesh.count = signalCount;
  for (let i = 0; i < signalCount; i++) {
    const node = signalNodes[i]!;
    const [east, north] = lonLatToLocal(origin, node.lon, node.lat);
    const x = east * u;
    const y = -north * u;
    tmpMat.compose(
      tmpPos.set(x, y, (ROAD_Z_M + POLE_HEIGHT_M / 2) * u), tmpQuat.identity(),
      tmpScale.set(POLE_SIZE_M * u, POLE_SIZE_M * u, POLE_HEIGHT_M * u),
    );
    poleMesh.setMatrixAt(i, tmpMat);
    tmpMat.compose(
      tmpPos.set(x, y, (ROAD_SURFACE_Z_M + LAMP_HEIGHT_M) * u), tmpQuat.identity(),
      tmpScale.set(LAMP_RADIUS_M * u, LAMP_RADIUS_M * u, LAMP_RADIUS_M * u),
    );
    lampMesh.setMatrixAt(i, tmpMat);
    lampMesh.setColorAt(i, tmpColor.setRGB(SIGNAL_STATE_RGB[0]![0], SIGNAL_STATE_RGB[0]![1], SIGNAL_STATE_RGB[0]![2], THREE.SRGBColorSpace));
  }
  poleMesh.instanceMatrix.needsUpdate = true;
  lampMesh.instanceMatrix.needsUpdate = true;
  if (lampMesh.instanceColor) lampMesh.instanceColor.needsUpdate = true;
  scene.add(poleMesh, lampMesh);

  // Một InstancedMesh mỗi loại xe (xe máy/ô tô/buýt) = một draw call / loại.
  const batches: Batch[] = [];
  const initialCap = Math.max(256, initialVehicles + 16);
  for (let cls = 0; cls < VEHICLE_DIMS_M.length; cls++) {
    const material = new THREE.MeshLambertMaterial({ color: VEHICLE_COLORS[cls]! });
    const mesh = new THREE.InstancedMesh(unitBox, material, initialCap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    batches.push({ mesh, material });
  }
  const ensureCapacity = (batch: Batch, needed: number): void => {
    const capacity = batch.mesh.instanceMatrix.count;
    if (needed <= capacity) return;
    const next = new THREE.InstancedMesh(unitBox, batch.material, Math.max(needed, capacity * 2));
    next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    next.frustumCulled = false;
    next.count = 0;
    scene.remove(batch.mesh);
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
      const need = frame.count * SNAPSHOT_STRIDE;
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
        const arr = batches[cls]!.mesh.instanceMatrix.array as Float32Array;
        writeVehicleInstance(arr, idx, x, y, scratch[o + 3]!, cls, u, ROAD_SURFACE_Z_M, sizeScale);
      }
      for (let cls = 0; cls < 3; cls++) {
        const mesh = batches[cls]!.mesh;
        mesh.count = counts[cls]!;
        mesh.visible = counts[cls]! > 0;
        mesh.instanceMatrix.needsUpdate = true;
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
