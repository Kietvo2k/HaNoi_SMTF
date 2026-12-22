import type { CityRoad } from './city-types.ts';

// Khoảng cách tới mép lòng đường xe chạy để cây ven phố không chìa tán ra đường.
/** Bán kính tán đo trên mô hình cây (khối lá lớn nhất lệch tâm 1,3 m + bán kính 1,4 m) ở tỉ lệ 1. */
export const CANOPY_R_M = 2.7;
const MIN_SCALE = 0.6;
const MAX_SCALE = 1.3;

/** Tâm cây phải cách mép lòng đường ≥ max(0,6 × bán kính tán, bán kính tán − 1 m): tán phủ vào đường không quá 1 m. */
export function treeClearanceM(scale: number): number {
  const r = CANOPY_R_M * scale;
  return Math.max(0.6 * r, r - 1);
}

/** Tỉ lệ lớn nhất cho phép khi tâm cây cách mép lòng đường `edgeDist` m (kẹp ở 1,3; < 0,6 nghĩa là không đặt được). */
export function maxScaleAt(edgeDist: number): number {
  return Math.min(MAX_SCALE, edgeDist / (0.6 * CANOPY_R_M), (edgeDist + 1) / CANOPY_R_M);
}
export const MIN_TREE_SCALE = MIN_SCALE;

const CARRIAGEWAY = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']);
const CELL = 40;

interface Seg { ax: number; ay: number; bx: number; by: number; half: number }

/** Lưới đoạn thẳng của đường xe chạy trên mặt đất (bỏ cầu, đường ray, lối đi bộ). */
export class RoadEdgeIndex {
  private readonly cells = new Map<string, Seg[]>();

  constructor(roads: readonly CityRoad[]) {
    for (const r of roads) {
      if (r.b === 1 || !CARRIAGEWAY.has(r.k) || r.w < 3) continue;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const s: Seg = { ax: r.p[i]!, ay: r.p[i + 1]!, bx: r.p[i + 2]!, by: r.p[i + 3]!, half: r.w / 2 };
        const x0 = Math.floor(Math.min(s.ax, s.bx) / CELL), x1 = Math.floor(Math.max(s.ax, s.bx) / CELL);
        const y0 = Math.floor(Math.min(s.ay, s.by) / CELL), y1 = Math.floor(Math.max(s.ay, s.by) / CELL);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gy = y0; gy <= y1; gy++) {
            const key = `${gx},${gy}`;
            const list = this.cells.get(key);
            if (list) list.push(s);
            else this.cells.set(key, [s]);
          }
        }
      }
    }
  }

  /** Khoảng cách (m) từ điểm tới mép lòng đường gần nhất (≤ 0 = trên lòng đường); Infinity nếu không có đường trong ~40 m. */
  edgeDistance(x: number, y: number): number {
    let best = Infinity;
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const s of this.cells.get(`${cx + a},${cy + b}`) ?? []) {
          const dx = s.bx - s.ax, dy = s.by - s.ay;
          const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(x - s.ax - t * dx, y - s.ay - t * dy) - s.half;
          if (d < best) best = d;
        }
      }
    }
    return best;
  }
}
