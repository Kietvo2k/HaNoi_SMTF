import type { OrbitView } from '../map/view-sync.ts';

// Góc nhìn có tên (dùng cho ảnh duyệt và nút chọn nhanh). Toạ độ cảnh: x Đông, z = −Bắc.
export type ViewName = 'mac-dinh' | 'toan-canh' | 'ho-guom' | 'song-hong' | 'pho-co-xe' | 'cau-long-bien';

export interface ViewSpec {
  /** Điểm nhìn (m, [Đông, Bắc]); `landmark` ưu tiên nếu có trong dữ liệu. */
  landmark?: string;
  fallback: [number, number];
  /** Khoảng cách từ camera tới điểm nhìn (m). */
  dist: number;
  /** Góc lệch khỏi phương thẳng đứng (độ). */
  polar: number;
  /** 0 = camera ở phía Nam nhìn lên Bắc; dương quay theo chiều kim đồng hồ nhìn từ trên xuống. */
  azimuth: number;
  /** Dịch điểm nhìn (m, [Đông, Bắc]) so với địa danh. */
  shift?: [number, number];
}

/** Góc nhìn tuỳ ý (gỡ lỗi): điểm nhìn theo mét [Đông, Bắc]. */
export const customView = (x: number, y: number, dist: number, polar: number, azimuth: number): ViewSpec => ({ fallback: [x, y], dist, polar, azimuth });

export const VIEWS: Record<ViewName, ViewSpec> = {
  // Góc mở mặc định: nghiêng 58° so với phương thẳng đứng (e2e M7 kiểm 55–60°).
  'mac-dinh': { landmark: 'ho-guom', fallback: [675, 556], dist: 2600, polar: 58, azimuth: -25, shift: [350, 300] },
  'toan-canh': { landmark: 'ho-guom', fallback: [675, 556], dist: 3600, polar: 71, azimuth: -25, shift: [350, 300] },
  // Ngã tư Hàng Điếu – Hàng Nón (phố cổ, nút có đèn 4 hướng, sát Chợ Đồng Xuân).
  // Camera đứng phía sau hàng xe trên Phố Hàng Nón (hướng Tây) nhìn qua ngã tư: thấy đèn đỏ và xe dừng sau vạch.
  'pho-co-xe': { fallback: [146, 1016], dist: 62, polar: 55, azimuth: 79, shift: [6, 0] },
  // Cận cầu Long Biên: giàn thép, trụ giữa sông, đường sắt và mặt cầu nhìn từ phía đông nam.
  // Điểm nhìn là giữa lòng chính sông Hồng (không phải lạch hẹp phía tây) nơi cầu cắt qua.
  'cau-long-bien': { fallback: [1540, 2281], dist: 560, polar: 60, azimuth: 138 },
  'ho-guom': { landmark: 'ho-guom', fallback: [675, 556], dist: 900, polar: 62, azimuth: 25, shift: [0, -30] },
  'song-hong': { landmark: 'cau-long-bien', fallback: [1390, 2230], dist: 1700, polar: 64, azimuth: -60, shift: [-300, -150] },
};

export function cameraPlacement(target: [number, number, number], v: ViewSpec): [number, number, number] {
  const p = (v.polar * Math.PI) / 180;
  const a = (v.azimuth * Math.PI) / 180;
  return [target[0] + v.dist * Math.sin(p) * Math.sin(a), target[1] + v.dist * Math.cos(p), target[2] + v.dist * Math.sin(p) * Math.cos(a)];
}

/** Góc mở cảnh: lấy theo bản đồ 2D đang xem, không có thì dùng góc mặc định. */
export const openingView = (v: OrbitView | null | undefined, minDist: number): ViewName | ViewSpec =>
  (v ? customView(v.x, v.y, Math.max(minDist, v.dist), v.polar, v.azimuth) : 'mac-dinh');

type Point = { x: number; y: number; z: number };

/** Quy vị trí camera quanh điểm nhìn về khoảng cách, góc nghiêng và góc xoay. */
export function orbitOf(eye: Point, target: Point): OrbitView {
  const [dx, dy, dz] = [eye.x - target.x, eye.y - target.y, eye.z - target.z];
  const dist = Math.hypot(dx, dy, dz) || 1;
  const deg = 180 / Math.PI;
  return { x: target.x, y: -target.z, dist, polar: Math.acos(dy / dist) * deg, azimuth: Math.atan2(dx, dz) * deg };
}
