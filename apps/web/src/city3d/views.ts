// Góc nhìn có tên (dùng cho ảnh duyệt và nút chọn nhanh). Toạ độ cảnh: x Đông, z = −Bắc.
export type ViewName = 'toan-canh' | 'ho-guom' | 'song-hong';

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
  'toan-canh': { landmark: 'ho-guom', fallback: [675, 556], dist: 3000, polar: 67, azimuth: -25, shift: [350, 300] },
  'ho-guom': { landmark: 'ho-guom', fallback: [675, 556], dist: 900, polar: 62, azimuth: 25, shift: [0, -30] },
  'song-hong': { landmark: 'cau-long-bien', fallback: [1390, 2230], dist: 1700, polar: 64, azimuth: -60, shift: [-300, -150] },
};

export function cameraPlacement(target: [number, number, number], v: ViewSpec): [number, number, number] {
  const p = (v.polar * Math.PI) / 180;
  const a = (v.azimuth * Math.PI) / 180;
  return [target[0] + v.dist * Math.sin(p) * Math.sin(a), target[1] + v.dist * Math.cos(p), target[2] + v.dist * Math.sin(p) * Math.cos(a)];
}
