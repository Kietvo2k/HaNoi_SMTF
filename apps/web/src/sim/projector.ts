import { localToLonLat, type Origin } from '@smtf/shared';

// Đổi toạ độ cục bộ (mét) của ảnh chụp sang pixel màn hình. Vùng nhỏ (~1,5 km) nên phép chiếu
// Web Mercator gần như affine: lấy 3 điểm mốc qua `project` của bản đồ rồi dựng ma trận.
export interface Projector { x0: number; y0: number; ax: number; ay: number; bx: number; by: number; pxPerM: number }

const REF_M = 100;

export function makeProjector(origin: Origin, project: (lonLat: [number, number]) => { x: number; y: number }): Projector {
  const p0 = project(localToLonLat(origin, 0, 0));
  const px = project(localToLonLat(origin, REF_M, 0));
  const py = project(localToLonLat(origin, 0, REF_M));
  const ax = (px.x - p0.x) / REF_M;
  const ay = (px.y - p0.y) / REF_M;
  const bx = (py.x - p0.x) / REF_M;
  const by = (py.y - p0.y) / REF_M;
  return { x0: p0.x, y0: p0.y, ax, ay, bx, by, pxPerM: Math.hypot(ax, ay) };
}

export function toScreen(p: Projector, x: number, y: number): [number, number] {
  return [p.x0 + p.ax * x + p.bx * y, p.y0 + p.ay * x + p.by * y];
}

/** Góc vẽ trên màn hình (rad, chiều kim đồng hồ vì trục y màn hình hướng xuống) từ hướng cục bộ. */
export function screenAngle(p: Projector, heading: number): number {
  const dx = Math.cos(heading);
  const dy = Math.sin(heading);
  return Math.atan2(p.ay * dx + p.by * dy, p.ax * dx + p.bx * dy);
}
