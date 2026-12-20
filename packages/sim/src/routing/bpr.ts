import type { RoutingGraph } from './graph.ts';

// Hàm chi phí BPR (spec mục 5.1): t = t₀ · (1 + w · 0,15 · (v/c)^4), tỉ số v/c chặn trên 3.
// w = 1 cho dòng đều; w < 1 (dự phòng 5.4: cứu thương w = 0,2) giữ t ≥ t₀ để heuristic còn admissible.
export interface BprOptions {
  alpha?: number;            // 0,15
  beta?: number;             // 4
  maxRatio?: number;         // 3
  congestionWeight?: number; // 1
}

const BPR_ALPHA = 0.15;
const BPR_BETA = 4;
const BPR_MAX_RATIO = 3;

export function bprTime(t0: number, v: number, c: number, opts: BprOptions = {}): number {
  if (!Number.isFinite(t0) || t0 < 0) throw new Error(`BPR: t0 không hợp lệ: ${t0}`);
  if (!Number.isFinite(c) || c <= 0) throw new Error(`BPR: sức chứa phải > 0, nhận ${c}`);
  if (!Number.isFinite(v) || v < 0) throw new Error(`BPR: lưu lượng phải hữu hạn và ≥ 0, nhận ${v}`);
  const alpha = opts.alpha ?? BPR_ALPHA;
  const beta = opts.beta ?? BPR_BETA;
  const maxRatio = opts.maxRatio ?? BPR_MAX_RATIO;
  const weight = opts.congestionWeight ?? 1;
  if (!(alpha >= 0) || !(beta > 0) || !(maxRatio > 0) || !(weight >= 0)) throw new Error('BPR: tham số không hợp lệ');
  const ratio = Math.min(v / c, maxRatio);
  return t0 * (1 + weight * alpha * ratio ** beta);
}

/** Điền chi phí cạnh hiện tại từ mảng tải dự báo (PCU mỗi cạnh). */
export function fillEdgeCosts(
  g: RoutingGraph, forecastPcu: Float64Array, out: Float64Array, opts?: BprOptions,
): void {
  const E = g.edgeCount;
  if (forecastPcu.length < E || out.length < E) {
    throw new Error(`fillEdgeCosts: cần mảng dài ≥ ${E} (dự báo ${forecastPcu.length}, đích ${out.length})`);
  }
  for (let e = 0; e < E; e++) out[e] = bprTime(g.t0[e]!, forecastPcu[e]!, g.capacityPcu[e]!, opts);
}
