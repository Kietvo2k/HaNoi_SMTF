import { Color } from 'three';
import { addBox, type RGB, type V3 } from './box.ts';
import { MeshBuilder } from './mesh-builder.ts';
import type { VehicleKind } from './vehicle-pose.ts';

// Mô hình xe dựng từ các hộp có màu đỉnh (sơn nướng sẵn theo biến thể), hướng +x, đáy y = 0, gốc ở tâm.
// `glow` > 0 đánh dấu đèn pha/đèn hậu: sáng lên ban đêm (shader xe nhân với độ đêm).
export const VARIANTS: Readonly<Record<VehicleKind, number>> = { moto: 5, car: 6, bus: 3, truck: 2, ambulance: 1 };

export interface VehicleModel { pos: Float32Array; nrm: Float32Array; col: Float32Array; glow: Float32Array; idx: Uint32Array }

const lin = (hex: string): RGB => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};
const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const Z: V3 = [0, 0, 1];

class Model {
  readonly mb = new MeshBuilder(true);
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, hex: string, glow = 0): void {
    addBox(this.mb, [cx, cy, cz], X, Y, Z, [hx, hy, hz], lin(hex), glow);
  }

  done(): VehicleModel {
    return { pos: Float32Array.from(this.mb.pos), nrm: Float32Array.from(this.mb.nrm), col: Float32Array.from(this.mb.col), glow: Float32Array.from(this.mb.win), idx: Uint32Array.from(this.mb.idx) };
  }
}

const GLASS = '#1c2a38';
const TYRE = '#141414';
const HEAD = '#fff0c4';
const TAIL = '#ff2a1c';

const MOTO: ReadonlyArray<readonly [string, string, string]> = [
  ['#b3261e', '#2b3a55', '#f2f2f2'], ['#23272e', '#d6a51d', '#222222'], ['#cfd3d6', '#3d6f4f', '#d94a3a'],
  ['#1f4e8c', '#b8b8b8', '#1a1a1a'], ['#e8e2d0', '#8c2a2a', '#e6e6e6'],
];
const CAR = ['#e8e8e8', '#1c1c1c', '#9aa0a6', '#b02a2a', '#2f5aa6', '#2e9b4e'];
const BUS: ReadonlyArray<readonly [string, string]> = [['#2f7fb8', '#f4f4f4'], ['#4aa35a', '#f4f4f4'], ['#e3b023', '#f4f4f4']];
const TRUCK: ReadonlyArray<readonly [string, string]> = [['#2f5f94', '#cfc7b4'], ['#b4452f', '#e4e0d4']];

function moto(v: number, d: number): VehicleModel {
  const [paint, jacket, helmet] = MOTO[v % MOTO.length]!;
  const m = new Model();
  m.box(-0.6, 0.3, 0, 0.3, 0.3, 0.06, TYRE);
  m.box(0.62, 0.3, 0, 0.3, 0.3, 0.06, TYRE);
  m.box(-0.05, 0.55, 0, 0.55, 0.2, 0.17, paint);
  m.box(-0.2, 1.2, 0, 0.16, 0.3, 0.22, jacket);
  m.box(-0.2, 1.68, 0, 0.14, 0.14, 0.14, helmet);
  if (d >= 1) {
    m.box(0.5, 0.85, 0, 0.06, 0.3, 0.14, paint);
    m.box(0.48, 1.15, 0, 0.06, 0.05, 0.35, '#222222');
    m.box(-0.1, 0.95, 0, 0.28, 0.12, 0.2, '#2a3350');
    if (v >= 3) {
      m.box(-0.55, 1.15, 0, 0.14, 0.28, 0.2, '#6a6a72');
      m.box(-0.55, 1.6, 0, 0.12, 0.12, 0.12, '#3a3a3a');
    }
  }
  if (d >= 2) {
    m.box(0.1, 1.2, 0, 0.3, 0.06, 0.3, jacket);
    m.box(-0.25, 0.78, 0, 0.38, 0.06, 0.15, '#222222');
    m.box(0.93, 0.85, 0, 0.03, 0.07, 0.07, HEAD, 1);
    m.box(-0.92, 0.7, 0, 0.03, 0.04, 0.08, TAIL, 1);
  }
  return m.done();
}

function car(v: number, d: number): VehicleModel {
  const paint = CAR[v % CAR.length]!;
  const m = new Model();
  m.box(0, 0.2, 0, 2.0, 0.2, 0.8, '#1a1a1a');
  m.box(0, 0.62, 0, 2.2, 0.28, 0.88, paint);
  m.box(-0.15, 1.08, 0, 1.1, 0.26, 0.78, GLASS);
  m.box(-0.15, 1.36, 0, 1.0, 0.03, 0.74, paint);
  if (d >= 1) {
    for (const x of [1.35, -1.35]) for (const z of [0.82, -0.82]) m.box(x, 0.32, z, 0.32, 0.32, 0.12, TYRE);
  }
  if (d >= 2) {
    for (const z of [0.6, -0.6]) {
      m.box(2.2, 0.7, z, 0.03, 0.08, 0.18, HEAD, 1);
      m.box(-2.2, 0.7, z, 0.03, 0.08, 0.18, TAIL, 1);
    }
    m.box(2.22, 0.45, 0, 0.02, 0.07, 0.6, '#222222');
  }
  return m.done();
}

function bus(v: number, d: number): VehicleModel {
  const [paint, white] = BUS[v % BUS.length]!;
  const m = new Model();
  m.box(0, 1.05, 0, 5.8, 0.65, 1.25, paint);
  m.box(0, 2.15, 0, 5.7, 0.5, 1.26, GLASS);
  m.box(0, 2.8, 0, 5.8, 0.18, 1.25, white);
  m.box(0, 0.25, 0, 5.2, 0.25, 1.0, '#1a1a1a');
  if (d >= 1) {
    for (const x of [3.8, -3.4]) for (const z of [1.15, -1.15]) m.box(x, 0.5, z, 0.5, 0.5, 0.15, TYRE);
    m.box(0, 0.72, 0, 5.81, 0.1, 1.255, white);
  }
  if (d >= 2) {
    m.box(5.81, 1.95, 0, 0.01, 0.6, 1.1, GLASS);
    for (const z of [0.8, -0.8]) {
      m.box(5.82, 0.85, z, 0.02, 0.1, 0.18, HEAD, 1);
      m.box(-5.82, 0.85, z, 0.02, 0.1, 0.18, TAIL, 1);
    }
  }
  return m.done();
}

function truck(v: number, d: number): VehicleModel {
  const [cab, box] = TRUCK[v % TRUCK.length]!;
  const m = new Model();
  m.box(0, 0.55, 0, 2.5, 0.15, 0.8, '#222222');
  m.box(1.85, 1.3, 0, 0.65, 0.9, 0.95, cab);
  m.box(-0.6, 1.55, 0, 1.85, 1.15, 1.0, box);
  if (d >= 1) {
    for (const x of [1.6, -1.3]) for (const z of [0.9, -0.9]) m.box(x, 0.4, z, 0.4, 0.4, 0.12, TYRE);
  }
  if (d >= 2) {
    m.box(2.51, 1.5, 0, 0.01, 0.35, 0.85, GLASS);
    for (const z of [0.7, -0.7]) {
      m.box(2.51, 0.85, z, 0.02, 0.1, 0.15, HEAD, 1);
      m.box(-2.46, 0.8, z, 0.02, 0.1, 0.15, TAIL, 1);
    }
  }
  return m.done();
}

function ambulance(_v: number, d: number): VehicleModel {
  const m = new Model();
  m.box(0, 0.95, 0, 2.4, 0.55, 1.0, '#f4f4f4');
  m.box(-0.35, 1.85, 0, 2.0, 0.55, 0.98, '#f4f4f4');
  m.box(0, 1.15, 0, 2.41, 0.1, 1.005, '#c8102e');
  m.box(0, 0.4, 0, 2.2, 0.2, 0.85, '#222222');
  if (d >= 1) {
    for (const x of [1.45, -1.45]) for (const z of [0.95, -0.95]) m.box(x, 0.34, z, 0.34, 0.34, 0.12, TYRE);
    m.box(1.66, 1.8, 0, 0.01, 0.4, 0.9, GLASS);
  }
  if (d >= 2) {
    for (const z of [0.99, -0.99]) {
      m.box(-0.4, 1.9, z, 0.35, 0.1, 0.012, '#c8102e');
      m.box(-0.4, 1.9, z, 0.1, 0.35, 0.012, '#c8102e');
    }
    for (const z of [0.7, -0.7]) {
      m.box(2.4, 0.9, z, 0.02, 0.1, 0.18, HEAD, 1);
      m.box(-2.4, 0.9, z, 0.02, 0.1, 0.18, TAIL, 1);
    }
  }
  return m.done();
}

const BUILDERS: Record<VehicleKind, (v: number, d: number) => VehicleModel> = { moto, car, bus, truck, ambulance };

export function buildVehicleModel(kind: VehicleKind, variant: number, detail: 0 | 1 | 2): VehicleModel {
  return BUILDERS[kind](variant, detail);
}

/** Đèn hiệu trên nóc xe cứu thương: hai hộp (đỏ trái, xanh phải); đổi màu nhấp nháy bằng màu instance. */
export function buildBeacon(): VehicleModel {
  const m = new Model();
  m.box(0.55, 2.52, 0.38, 0.12, 0.08, 0.3, '#ffffff', 1);
  m.box(0.55, 2.52, -0.38, 0.12, 0.08, 0.3, '#ffffff', 1);
  return m.done();
}
