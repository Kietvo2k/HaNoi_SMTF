import { lonLatToLocal, PCU, SNAPSHOT_STRIDE, VEHICLE_CLASSES, type NetworkData, type Origin } from '@smtf/shared';

// Nhiệt kẹt (spec mục 6): quy đổi mật độ xe trên mỗi cạnh thành v/c (proxy: mật độ PCU /
// mật độ kẹt giả định 0,14 PCU/m/làn), làm mượt hàm mũ τ = 10 s theo thời gian mô phỏng,
// thang màu xanh lá → vàng → đỏ.
export const HEAT_TAU_S = 10;
export const JAM_DENSITY_PCU_M_LANE = 0.14; // PCU/m/làn khi kẹt cứng (giả định: 1 PCU ~ 7,1 m)
const SEARCH_DIST_M = 14;
const CELL_M = 50;
const PCU_BY_CLS = VEHICLE_CLASSES.map((c) => PCU[c]);

export interface HeatEdge { id: string; lanes: number; lengthM: number; segments: Array<[number, number, number, number]> }
export interface HeatIndex { edges: HeatEdge[]; grid: Map<string, number[]> }

const cellKey = (cx: number, cy: number): string => `${cx},${cy}`;

function addToGrid(grid: Map<string, number[]>, edgeIdx: number, seg: [number, number, number, number]): void {
  const x0 = Math.floor(Math.min(seg[0], seg[2]) / CELL_M);
  const x1 = Math.floor(Math.max(seg[0], seg[2]) / CELL_M);
  const y0 = Math.floor(Math.min(seg[1], seg[3]) / CELL_M);
  const y1 = Math.floor(Math.max(seg[1], seg[3]) / CELL_M);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      const k = cellKey(cx, cy);
      const list = grid.get(k);
      if (list) list.push(edgeIdx);
      else grid.set(k, [edgeIdx]);
    }
  }
}

/** Dựng chỉ mục không gian cho cạnh (toạ độ cục bộ mét) để gán xe vào cạnh gần nhất. */
export function buildHeatIndex(network: NetworkData, origin: Origin): HeatIndex {
  const grid = new Map<string, number[]>();
  const edges: HeatEdge[] = network.edges.map((e, i) => {
    const pts = e.coords.map(([lon, lat]) => lonLatToLocal(origin, lon, lat));
    const segments: Array<[number, number, number, number]> = [];
    for (let k = 1; k < pts.length; k++) {
      const seg: [number, number, number, number] = [pts[k - 1]![0], pts[k - 1]![1], pts[k]![0], pts[k]![1]];
      segments.push(seg);
      addToGrid(grid, i, seg);
    }
    return { id: e.id, lanes: Math.max(1, e.lanes), lengthM: Math.max(1, e.lengthM), segments };
  });
  return { edges, grid };
}

function distSqToSegment(px: number, py: number, seg: [number, number, number, number]): number {
  const [ax, ay, bx, by] = seg;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

function nearestEdge(index: HeatIndex, x: number, y: number): number {
  const cx = Math.floor(x / CELL_M);
  const cy = Math.floor(y / CELL_M);
  let best = -1;
  let bestD = SEARCH_DIST_M * SEARCH_DIST_M;
  const seen = new Set<number>();
  for (let ix = cx - 1; ix <= cx + 1; ix++) {
    for (let iy = cy - 1; iy <= cy + 1; iy++) {
      for (const ei of index.grid.get(cellKey(ix, iy)) ?? []) {
        if (seen.has(ei)) continue;
        seen.add(ei);
        const edge = index.edges[ei]!;
        for (const seg of edge.segments) {
          const d = distSqToSegment(x, y, seg);
          if (d <= bestD) { bestD = d; best = ei; }
        }
      }
    }
  }
  return best;
}

/** Mã cạnh gần điểm cục bộ (x, y) trong bán kính 14 m, hoặc null. */
export function nearestEdgeId(index: HeatIndex, x: number, y: number): string | null {
  const ei = nearestEdge(index, x, y);
  return ei >= 0 ? index.edges[ei]!.id : null;
}

/** Tính v/c tức thời cho từng cạnh từ ảnh chụp xe (buf: id, x, y, hướng, loại, tốc độ). */
export function computeEdgeVc(index: HeatIndex, buf: Float32Array, count: number): Float32Array {
  const pcu = new Float64Array(index.edges.length);
  for (let k = 0; k < count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    const x = buf[o + 1]!;
    const y = buf[o + 2]!;
    const cls = buf[o + 4]!;
    const w = PCU_BY_CLS[cls];
    if (!w || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const ei = nearestEdge(index, x, y);
    if (ei >= 0) pcu[ei] = pcu[ei]! + w;
  }
  const out = new Float32Array(index.edges.length);
  for (let i = 0; i < index.edges.length; i++) {
    const e = index.edges[i]!;
    const density = pcu[i]! / (e.lengthM * e.lanes);
    out[i] = Math.min(1.5, density / JAM_DENSITY_PCU_M_LANE);
  }
  return out;
}

/** Làm mượt hàm mũ với hằng số thời gian `tauS` (mặc định 10 s): out = prev + (1 − e^(−dt/τ))·(next − prev). */
export function smoothHeat(prev: Float32Array | null, next: Float32Array, dtS: number, tauS = HEAT_TAU_S): Float32Array {
  if (!prev || prev.length !== next.length) return next.slice();
  const alpha = dtS > 0 ? 1 - Math.exp(-dtS / tauS) : 0;
  const out = new Float32Array(next.length);
  for (let i = 0; i < next.length; i++) out[i] = prev[i]! + alpha * (next[i]! - prev[i]!);
  return out;
}

export interface HeatSmoothState { values: Float32Array; simTimeS: number }

/**
 * Một lần lấy mẫu nhiệt kẹt theo THỜI GIAN MÔ PHỎNG: dt = chênh simTimeS giữa hai khung.
 * Cùng simTimeS (tạm dừng / khung trùng) ⇒ dt = 0, giữ nguyên; thời gian lùi (kịch bản mới) ⇒ đặt lại.
 */
export function sampleHeat(
  index: HeatIndex, buf: Float32Array, count: number, simTimeS: number,
  prev: HeatSmoothState | null, tauS = HEAT_TAU_S,
): HeatSmoothState {
  if (prev && prev.values.length === index.edges.length && simTimeS === prev.simTimeS) return prev;
  const raw = computeEdgeVc(index, buf, count);
  if (!prev || prev.values.length !== raw.length || simTimeS < prev.simTimeS) {
    return { values: raw.slice(), simTimeS };
  }
  return { values: smoothHeat(prev.values, raw, simTimeS - prev.simTimeS, tauS), simTimeS };
}

const STOPS: ReadonlyArray<readonly [number, readonly [number, number, number]]> = [
  [0, [22, 163, 74]],
  [0.5, [234, 179, 8]],
  [1, [220, 38, 38]],
];

/** Màu thang nhiệt kẹt: xanh lá (0) → vàng (0,5) → đỏ (1), kẹp v/c vào [0, 1]. */
export function heatColor(vc: number): string {
  const t = Number.isFinite(vc) ? Math.min(1, Math.max(0, vc)) : 0;
  let i = 1;
  while (i < STOPS.length - 1 && t > STOPS[i]![0]) i++;
  const [t0, c0] = STOPS[i - 1]!;
  const [t1, c1] = STOPS[i]!;
  const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  const rgb = [0, 1, 2].map((k) => Math.round(c0[k]! + (c1[k]! - c0[k]!) * f));
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}
