import { SNAPSHOT_STRIDE } from '@smtf/shared';
import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial,
} from 'three';
import { bufferNeed, type FramePair } from '../sim/frames.ts';
import { patchVehicle } from './shaders.ts';
import { buildBeacon, buildVehicleModel, VARIANTS, type VehicleModel } from './vehicle-models.ts';
import type { RoadMap } from './road-map.ts';
import { sampleVehicles } from './vehicle-display.ts';
import { resolveSpacing, type SpacingItem } from './vehicle-spacing.ts';
import { centerFromHead, kindOf, MODEL_LENGTH_M, poseFromCenter, variantOf, type VehicleKind } from './vehicle-pose.ts';

// Xe sim trong cảnh thành phố: mỗi (loại, biến thể màu) một InstancedMesh. Vị trí lấy từ ảnh chụp sim, ánh xạ cho
// nút giao (dừng sau vạch), nội suy giữa hai khung, rồi tách chồng hình tất định theo id.
const KINDS: readonly VehicleKind[] = ['moto', 'car', 'bus', 'truck', 'ambulance'];
export const ROAD_Y = 0.14;

function toGeometry(m: VehicleModel): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new BufferAttribute(m.nrm, 3));
  g.setAttribute('color', new BufferAttribute(m.col, 3));
  g.setAttribute('glow', new BufferAttribute(m.glow, 1));
  g.setIndex(new BufferAttribute(m.idx, 1));
  return g;
}

interface Entry { kind: VehicleKind; mesh: InstancedMesh; geo: BufferGeometry }
export interface VehicleUpdate { vehicles: number; byClass: [number, number, number] }
export interface VehicleUpdateOpts {
  ambulances: ReadonlySet<number>;
  /** Phóng đại hiển thị theo khoảng cách camera (≥ 1). */
  scale: number;
  /** Cao độ mặt đường tại (x, Bắc): 0 trên đất, cao hơn trên cầu. */
  heightAt: (x: number, north: number) => number;
  /** Số xe tối đa hiển thị (0 = không vẽ xe). */
  show: boolean;
  /** Mốc thời gian (ms) cho đèn hiệu nhấp nháy. */
  now: number;
  /** Bản đồ nút giao để ánh xạ vị trí xe (xe dừng sau vạch, qua nút mượt). */
  roadMap?: RoadMap | null;
}

export class Vehicles3D {
  readonly group = new Group();
  private readonly entries: Entry[] = [];
  private readonly base = new Map<VehicleKind, number>();
  private readonly mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 });
  private readonly beaconMat = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  private readonly beaconGeo: BufferGeometry;
  private beacon: InstancedMesh;
  private scratch = new Float32Array(0);
  private counts = new Int32Array(0);
  private slot = new Int16Array(0);
  private readonly col = new Color();
  private readonly edgeCache = new Map<number, string>();
  private readonly spacing: SpacingItem[] = [];
  private readonly spacingPool: SpacingItem[] = [];
  private readonly spacingSlot: number[] = [];

  constructor(detail: 0 | 1 | 2) {
    patchVehicle(this.mat);
    for (const kind of KINDS) {
      this.base.set(kind, this.entries.length);
      for (let v = 0; v < VARIANTS[kind]; v++) {
        const geo = toGeometry(buildVehicleModel(kind, v, detail));
        const mesh = new InstancedMesh(geo, this.mat, 64);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.name = `xe:${kind}:${v}`;
        this.group.add(mesh);
        this.entries.push({ kind, mesh, geo });
      }
    }
    this.beaconGeo = toGeometry(buildBeacon());
    this.beacon = new InstancedMesh(this.beaconGeo, this.beaconMat, 8);
    this.beacon.frustumCulled = false;
    this.beacon.count = 0;
    this.group.add(this.beacon);
  }

  private ensure(e: Entry, needed: number): void {
    if (needed <= e.mesh.instanceMatrix.count) return;
    const next = new InstancedMesh(e.geo, this.mat, Math.max(needed, e.mesh.instanceMatrix.count * 2));
    next.instanceMatrix.setUsage(DynamicDrawUsage);
    next.frustumCulled = false;
    next.count = 0;
    next.name = e.mesh.name;
    this.group.remove(e.mesh);
    this.group.add(next);
    e.mesh.dispose();
    e.mesh = next;
  }

  update(frames: FramePair, o: VehicleUpdateOpts): VehicleUpdate {
    const frame = frames.curr;
    const byClass: [number, number, number] = [0, 0, 0];
    for (const e of this.entries) { e.mesh.count = 0; e.mesh.visible = false; }
    this.beacon.count = 0;
    this.beacon.visible = false;
    if (!o.show || !frame) return { vehicles: 0, byClass };

    const need = bufferNeed(frames);
    if (this.scratch.length < need) {
      this.scratch = new Float32Array(need * 2);
      this.slot = new Int16Array((need / SNAPSHOT_STRIDE) * 2);
    }
    if (this.slot.length < need / SNAPSHOT_STRIDE) this.slot = new Int16Array((need / SNAPSHOT_STRIDE) * 2);
    if (this.counts.length !== this.entries.length) this.counts = new Int32Array(this.entries.length);
    this.counts.fill(0);
    const n = sampleVehicles(frames, o.now, o.roadMap ?? null, this.edgeCache, this.scratch);
    let total = 0;
    let amb = 0;
    this.spacing.length = 0;
    for (let k = 0; k < n; k++) {
      const b = k * SNAPSHOT_STRIDE;
      if (!Number.isFinite(this.scratch[b + 1]!) || !Number.isFinite(this.scratch[b + 2]!)) { this.slot[k] = -1; continue; }
      const raw = this.scratch[b + 4]!;
      const cls = raw === 0 || raw === 2 ? raw : 1;
      const id = this.scratch[b]!;
      const kind = kindOf(cls, id, o.ambulances);
      const idx = this.base.get(kind)! + variantOf(id, VARIANTS[kind]);
      this.slot[k] = idx;
      this.counts[idx]!++;
      byClass[cls]!++;
      total++;
      if (kind === 'ambulance') amb++;
      const m = this.spacing.length;
      const it = this.spacingPool[m] ?? (this.spacingPool[m] = { id: 0, kind: 'moto', x: 0, north: 0, heading: 0, scale: 1 });
      it.id = id;
      it.kind = kind;
      const [cx, cn] = centerFromHead(this.scratch[b + 1]!, this.scratch[b + 2]!, this.scratch[b + 3]!, kind, o.scale);
      it.x = cx;
      it.north = cn;
      it.heading = Number.isFinite(this.scratch[b + 3]!) ? this.scratch[b + 3]! : 0;
      it.scale = o.scale;
      this.spacing.push(it);
      this.spacingSlot[m] = k;
    }
    resolveSpacing(this.spacing);
    for (const [i, e] of this.entries.entries()) this.ensure(e, this.counts[i]!);
    if (amb > this.beacon.instanceMatrix.count) {
      this.group.remove(this.beacon);
      this.beacon.dispose();
      this.beacon = new InstancedMesh(this.beaconGeo, this.beaconMat, amb * 2);
      this.beacon.frustumCulled = false;
      this.group.add(this.beacon);
    }
    const cursor = new Int32Array(this.entries.length);
    let bi = 0;
    const blink = Math.floor(o.now / 170) % 2 === 0;
    for (let m = 0; m < this.spacing.length; m++) {
      const it = this.spacing[m]!;
      const idx = this.slot[this.spacingSlot[m]!]!;
      if (idx < 0) continue;
      const e = this.entries[idx]!;
      const p = poseFromCenter(it.x, it.north, it.heading);
      const y = o.heightAt(it.x, it.north) + ROAD_Y;
      const arr = e.mesh.instanceMatrix.array as Float32Array;
      writeMatrix(arr, cursor[idx]!++, p.x, y, p.z, p.rotY, o.scale);
      if (e.kind === 'ambulance') {
        writeMatrix(this.beacon.instanceMatrix.array as Float32Array, bi, p.x, y, p.z, p.rotY, o.scale);
        this.beacon.setColorAt(bi, this.col.set(blink ? '#ff2a1a' : '#2a62ff'));
        bi++;
      }
    }
    for (const [i, e] of this.entries.entries()) {
      e.mesh.count = this.counts[i]!;
      e.mesh.visible = this.counts[i]! > 0;
      e.mesh.instanceMatrix.needsUpdate = true;
    }
    this.beacon.count = bi;
    this.beacon.visible = bi > 0;
    this.beacon.instanceMatrix.needsUpdate = true;
    if (this.beacon.instanceColor) this.beacon.instanceColor.needsUpdate = true;
    return { vehicles: total, byClass };
  }

  dispose(): void {
    for (const e of this.entries) { e.mesh.dispose(); e.geo.dispose(); }
    this.beacon.dispose();
    this.beaconGeo.dispose();
    this.mat.dispose();
    this.beaconMat.dispose();
  }
}

/** Ma trận cột (kiểu THREE.Matrix4): quay quanh Y góc `rot`, phóng đại đều `s`, tịnh tiến (x, y, z). */
export function writeMatrix(out: Float32Array, index: number, x: number, y: number, z: number, rot: number, s: number): void {
  const c = Math.cos(rot) * s;
  const sn = Math.sin(rot) * s;
  const o = index * 16;
  out[o] = c; out[o + 1] = 0; out[o + 2] = -sn; out[o + 3] = 0;
  out[o + 4] = 0; out[o + 5] = s; out[o + 6] = 0; out[o + 7] = 0;
  out[o + 8] = sn; out[o + 9] = 0; out[o + 10] = c; out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
}

export { MODEL_LENGTH_M };
