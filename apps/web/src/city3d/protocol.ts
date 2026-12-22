// Giao thức giữa luồng chính và Web Worker dựng hình thành phố (M8).
export type LayerId =
  | 'green' | 'lake' | 'river' | 'sidewalk' | 'curb' | 'asphalt' | 'marking' | 'rail' | 'path' | 'deck' | 'building'
  | 'truss' | 'pier' | 'railing' | 'redwood';

export interface CityUrls {
  buildings: string; roads: string; water: string; green: string; trees: string; lamps: string; meta: string; network: string;
}

export interface MeshMsg {
  t: 'mesh';
  layer: LayerId;
  chunk: string;
  pos: Float32Array;
  nrm: Float32Array;
  /** Màu đỉnh tuyến tính (RGB), chỉ có ở lớp nhà. */
  col?: Float32Array;
  /** UV theo mét (u dọc tường, v theo chiều cao) cho cửa sổ. */
  uv?: Float32Array;
  /** Mã cửa sổ: 0 = trơn; k + s (k = 1 thường, 2 cửa chớp, 3 kính). */
  win?: Float32Array;
  idx: Uint32Array;
}

export interface CityMetaLite {
  boundsM: [number, number, number, number];
  counts: Record<string, number>;
  buildingQuality: Record<string, number>;
  landmarks: Array<{ id: string; name: string; x: number; y: number }>;
}

export type WorkerOut =
  | { t: 'progress'; p: number; label: string }
  | MeshMsg
  /** Cây: mỗi cây 4 số [x, z, tỉ lệ, biến thể 0..3 (3 = bụi)]; toạ độ cảnh (z = −Bắc). */
  | { t: 'trees'; pts: Float32Array }
  /** Cột đèn: mỗi cột 3 số [x, z, góc quay]. */
  | { t: 'lamps'; pts: Float32Array }
  /** Trường khoảng cách tới sông (Uint8, 4 m/đơn vị) phủ hộp [x0, Bắc0, x1, Bắc1]. */
  | { t: 'df'; nx: number; ny: number; data: Uint8Array; box: [number, number, number, number] }
  /** Lưới cao độ mặt cầu (Float32, mét) phủ hộp bắt đầu tại (x0, y0), ô `cell` m. */
  | { t: 'deck'; x0: number; y0: number; cell: number; nx: number; ny: number; data: Float32Array }
  /** Trường khoảng cách trong nước tới bờ (Uint8, 1 m/đơn vị) phủ hộp [x0, Bắc0, x1, Bắc1]. */
  | { t: 'bank'; nx: number; ny: number; data: Uint8Array; box: [number, number, number, number] }
  | { t: 'meta'; meta: CityMetaLite }
  /** Điểm neo nhãn địa danh: toạ độ [Đông, Bắc] và độ cao (m) — xem label-anchors.ts. */
  | { t: 'anchors'; anchors: Array<{ id: string; x: number; y: number; h: number }> }
  | { t: 'done'; ms: number }
  | { t: 'error'; message: string };

export interface WorkerIn { t: 'start'; urls: CityUrls; treeDensity: number; detail: 0 | 1 | 2 }
