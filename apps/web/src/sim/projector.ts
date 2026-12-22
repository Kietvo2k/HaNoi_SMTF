import { localToLonLat, type Origin } from '@smtf/shared';

// Đổi toạ độ cục bộ (mét) của ảnh chụp sang pixel màn hình bằng phép chiếu phối cảnh (homography) dựng từ 4 điểm mốc.
// Mặt đường phẳng nên phép này đúng ở mọi góc nghiêng và xoay; ma trận affine cũ chỉ đúng khi nhìn thẳng từ trên xuống.
export interface Projector {
  a: number; b: number; c: number; d: number; e: number; f: number; g: number; h: number;
  pxPerM: number; // tỉ lệ tại tâm khu (m → px), dùng cho kích thước chữ/nét không cần chính xác theo vị trí
}

const X0 = 600;
const Y0 = 500;
const L = 200;

export function makeProjector(origin: Origin, project: (lonLat: [number, number]) => { x: number; y: number }): Projector {
  const p00 = project(localToLonLat(origin, X0, Y0));
  const p10 = project(localToLonLat(origin, X0 + L, Y0));
  const p01 = project(localToLonLat(origin, X0, Y0 + L));
  const p11 = project(localToLonLat(origin, X0 + L, Y0 + L));
  const dx1 = p10.x - p11.x;
  const dx2 = p01.x - p11.x;
  const dy1 = p10.y - p11.y;
  const dy2 = p01.y - p11.y;
  const sx = p00.x - p10.x + p11.x - p01.x;
  const sy = p00.y - p10.y + p11.y - p01.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const gu = det === 0 ? 0 : (sx * dy2 - dx2 * sy) / det;
  const hu = det === 0 ? 0 : (dx1 * sy - sx * dy1) / det;
  // Đổi từ toạ độ đơn vị u = (x − X0)/L, v = (y − Y0)/L về mét.
  const a = (p10.x - p00.x + gu * p10.x) / L;
  const b = (p01.x - p00.x + hu * p01.x) / L;
  const d = (p10.y - p00.y + gu * p10.y) / L;
  const e = (p01.y - p00.y + hu * p01.y) / L;
  const g = gu / L;
  const h = hu / L;
  return {
    a, b, c: p00.x - a * X0 - b * Y0, d, e, f: p00.y - d * X0 - e * Y0, g, h,
    pxPerM: Math.hypot(p10.x - p00.x, p10.y - p00.y) / L,
  };
}

export function toScreen(p: Projector, x: number, y: number): [number, number] {
  const w = 1 + p.g * (x - X0) + p.h * (y - Y0);
  return [(p.a * x + p.b * y + p.c) / w, (p.d * x + p.e * y + p.f) / w];
}

/** Góc vẽ trên màn hình (rad, chiều kim đồng hồ vì trục y màn hình hướng xuống) từ hướng cục bộ tại (x, y). */
export function screenAngle(p: Projector, heading: number, x = X0, y = Y0): number {
  const s = toScreen(p, x, y);
  const t = toScreen(p, x + Math.cos(heading), y + Math.sin(heading));
  return Math.atan2(t[1] - s[1], t[0] - s[0]);
}

/** Số pixel ứng với 1 m theo hướng `heading` tại (x, y). */
export function pxAlong(p: Projector, heading: number, x: number, y: number): number {
  const s = toScreen(p, x, y);
  const t = toScreen(p, x + Math.cos(heading), y + Math.sin(heading));
  return Math.hypot(t[0] - s[0], t[1] - s[1]);
}
