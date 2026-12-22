import { rand01 } from './rand.ts';

// Tư thế xe trong cảnh 3D: sim cho toạ độ ĐẦU xe (x Đông, y Bắc) và hướng (rad, 0 = Đông, ngược chiều kim đồng hồ);
// mô hình hướng +x, gốc ở tâm đáy. Cảnh dùng z = −Bắc nên quay quanh trục Y bằng đúng góc hướng.
export type VehicleKind = 'moto' | 'car' | 'bus' | 'truck' | 'ambulance';

/** Chiều dài mô hình (m); gần chiều dài sim (xe máy 1,9; ô tô 4,5; buýt 12) để hàng chờ không chồng nhau. */
export const MODEL_LENGTH_M: Readonly<Record<VehicleKind, number>> = { moto: 1.9, car: 4.4, bus: 11.6, truck: 5.0, ambulance: 4.8 };
const TRUCK_SHARE = 0.09;

export function kindOf(simClass: number, id: number, ambulances: ReadonlySet<number>): VehicleKind {
  if (simClass === 0) return 'moto';
  if (simClass === 2) return 'bus';
  if (ambulances.has(id)) return 'ambulance';
  return rand01(id, 303) < TRUCK_SHARE ? 'truck' : 'car';
}

export const variantOf = (id: number, n: number): number => Math.floor(rand01(id, 404) * n) % n;

/** Phóng đại hiển thị theo khoảng cách camera (m): 1 khi gần, tới 1,6 ở rất xa để vẫn thấy xe. */
export function displayScale(dist: number): number {
  const t = Math.min(1, Math.max(0, (dist - 700) / 2600));
  return 1 + 0.6 * t;
}

export interface Pose { x: number; z: number; rotY: number }

export function vehiclePose(headX: number, headNorth: number, heading: number, kind: VehicleKind, scale: number): Pose {
  const h = Number.isFinite(heading) ? heading : 0;
  const half = (MODEL_LENGTH_M[kind] * scale) / 2;
  return { x: headX - Math.cos(h) * half, z: -headNorth + Math.sin(h) * half, rotY: h };
}

/** Tư thế từ TÂM xe (dùng sau khi xếp khoảng hở hàng chờ). Mô hình có gốc ở tâm. */
export function poseFromCenter(centerX: number, centerNorth: number, heading: number): Pose {
  const h = Number.isFinite(heading) ? heading : 0;
  return { x: centerX, z: -centerNorth, rotY: h };
}

/** Toạ độ tâm xe từ toạ độ đầu xe của sim (đơn vị [Đông, Bắc]). */
export function centerFromHead(headX: number, headNorth: number, heading: number, kind: VehicleKind, scale: number): [number, number] {
  const h = Number.isFinite(heading) ? heading : 0;
  const half = (MODEL_LENGTH_M[kind] * scale) / 2;
  return [headX - Math.cos(h) * half, headNorth - Math.sin(h) * half];
}
