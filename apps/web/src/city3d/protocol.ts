// Giao thức giữa luồng chính và Web Worker dựng hình thành phố (M8).
export type LayerId =
  | 'green' | 'lake' | 'river' | 'sidewalk' | 'curb' | 'asphalt' | 'marking' | 'rail' | 'path' | 'deck' | 'building';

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
  /** 1 = tường có cửa sổ, 0 = mái/khác. */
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
  /** Cây: mỗi cây 4 số [x, z, tỉ lệ, biến thể 0..2]; toạ độ cảnh (z = −Bắc). */
  | { t: 'trees'; pts: Float32Array }
  /** Cột đèn: mỗi cột 3 số [x, z, góc quay]. */
  | { t: 'lamps'; pts: Float32Array }
  | { t: 'meta'; meta: CityMetaLite }
  | { t: 'done'; ms: number }
  | { t: 'error'; message: string };

export interface WorkerIn { t: 'start'; urls: CityUrls; treeDensity: number }
