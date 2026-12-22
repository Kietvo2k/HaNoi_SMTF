import { lonLatToLocal } from '@smtf/shared';
import type { P } from './ribbon.ts';

// Lớp hiển thị cho giao lộ: rút ngắn cạnh ở nút có đèn/giao lộ (nửa bề rộng đường cắt ngang + 1 m) để xe đứng
// ở cuối cạnh dừng sau vạch thay vì giữa nút; ánh xạ vị trí dọc cạnh của xe vào đoạn đã rút, nối liền sang cạnh sau.
export const LANE_M = 3.2;
export const CUTBACK_EXTRA_M = 1;
export const CUTBACK_MAX_M = 12;
/** Lùi thêm sau khoảng rút ở nút: bề rộng dải vạch dừng (0,4 m) + khe hở 1,45 m (≥ 0,5 m theo yêu cầu; đủ
 * khoảng cho cả phần đầu xe cao vươn lên theo góc nhìn xiên vẫn nằm sau mép gần vạch dừng). */
export const STOP_SETBACK_M = 1.85;

export interface MapNode { id: string; lon: number; lat: number; signal: boolean }
export interface MapEdge { id: string; from: string; to: string; lanes: number; coords: ReadonlyArray<readonly [number, number]> }
export interface MapNet { bbox: readonly number[]; nodes: readonly MapNode[]; edges: readonly MapEdge[] }

export interface CutEdge {
  id: string;
  from: string;
  to: string;
  pts: P[];
  cum: number[];
  length: number;
  lanes: number;
  /** Khoảng rút ở đầu/cuối cạnh (m) — chiều dài còn dùng để đặt xe. */
  s0: number;
  s1: number;
}
export interface LocateResult { edge: CutEdge; s: number; dist: number; cos: number }
export interface RoadMap {
  edges: CutEdge[];
  byId: Map<string, CutEdge>;
  locate(x: number, north: number, heading: number, preferId?: string): LocateResult | null;
}

const CELL = 32;
const MAX_LAT_M = 12;

function segLength(a: P, b: P): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function toLocal(origin: readonly [number, number], coords: MapEdge['coords']): P[] {
  return coords.map((c) => lonLatToLocal(origin, c[0], c[1]));
}

/** Hướng đi của cạnh tại một đầu (đầu đi ra: đoạn đầu; cuối đi vào: đoạn cuối). */
function dirAt(pts: readonly P[], atEnd: boolean): P {
  const n = pts.length;
  const a = atEnd ? pts[n - 2]! : pts[0]!;
  const b = atEnd ? pts[n - 1]! : pts[1]!;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

function cutFor(e: CutEdge, pts: readonly P[], nodeId: string, atEnd: boolean, ctx: {
  nodes: Map<string, { signal: boolean }>;
  neighbors: Map<string, Set<string>>;
  pairs: Set<string>;
  incident: Map<string, CutEdge[]>;
  ptsOf: Map<string, P[]>;
}): number {
  const node = ctx.nodes.get(nodeId);
  const deg = ctx.neighbors.get(nodeId)?.size ?? 0;
  if (!node || (!node.signal && deg < 3)) return 0;
  const d = dirAt(pts, atEnd);
  let maxW = 0;
  for (const o of ctx.incident.get(nodeId) ?? []) {
    const op = ctx.ptsOf.get(o.id)!;
    const od = o.from === nodeId ? dirAt(op, false) : [-dirAt(op, true)[0], -dirAt(op, true)[1]] as P;
    if (Math.abs(od[0] * d[0] + od[1] * d[1]) > 0.7) continue; // cùng tuyến (song song/ngược chiều)
    const width = (ctx.pairs.has(`${o.from}|${o.to}`) ? 2 : 1) * o.lanes * LANE_M;
    if (width > maxW) maxW = width;
  }
  if (maxW <= 0) return 0;
  void e;
  return Math.min(CUTBACK_MAX_M, maxW / 2 + CUTBACK_EXTRA_M);
}

/** Dựng bản đồ cạnh đã rút và chỉ mục không gian để tìm cạnh của xe từ toạ độ đầu xe. */
export function buildRoadMap(net: MapNet): RoadMap {
  const origin: readonly [number, number] = [net.bbox[0]!, net.bbox[1]!];
  const local = new Map<string, P>();
  const nodeInfo = new Map<string, { signal: boolean }>();
  for (const n of net.nodes) {
    local.set(n.id, lonLatToLocal(origin, n.lon, n.lat));
    nodeInfo.set(n.id, { signal: n.signal });
  }
  const pairs = new Set(net.edges.map((e) => `${e.from}|${e.to}`));
  const ptsOf = new Map<string, P[]>();
  const cumOf = new Map<string, number[]>();
  const edges: CutEdge[] = [];
  for (const e of net.edges) {
    if (e.coords.length < 2) continue;
    const pts = toLocal(origin, e.coords);
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1]! + segLength(pts[k - 1]!, pts[k]!));
    ptsOf.set(e.id, pts);
    cumOf.set(e.id, cum);
    edges.push({ id: e.id, from: e.from, to: e.to, pts, cum, length: cum.at(-1) ?? 0, lanes: e.lanes, s0: 0, s1: 0 });
  }
  const incident = new Map<string, CutEdge[]>();
  const neighbors = new Map<string, Set<string>>();
  for (const e of edges) {
    for (const [node, other] of [[e.from, e.to], [e.to, e.from]] as const) {
      const list = incident.get(node);
      if (list) list.push(e);
      else incident.set(node, [e]);
      let set = neighbors.get(node);
      if (!set) neighbors.set(node, (set = new Set()));
      set.add(other);
    }
  }
  const ctx = { nodes: nodeInfo, neighbors, pairs, incident, ptsOf };
  for (const e of edges) {
    const raw0 = cutFor(e, ptsOf.get(e.id)!, e.from, false, ctx);
    const raw1 = cutFor(e, ptsOf.get(e.id)!, e.to, true, ctx);
    const cap = e.length * 0.45;
    e.s0 = Math.min(raw0, cap);
    e.s1 = Math.min(raw1, cap);
  }
  const byId = new Map(edges.map((e) => [e.id, e]));
  const grid = new Map<string, number[]>();
  const addCell = (gx: number, gy: number, ei: number): void => {
    const k = `${gx},${gy}`;
    const list = grid.get(k);
    if (list) list.push(ei);
    else grid.set(k, [ei]);
  };
  edges.forEach((e, ei) => {
    for (let k = 0; k + 1 < e.pts.length; k++) {
      const a = e.pts[k]!;
      const b = e.pts[k + 1]!;
      const x0 = Math.floor((Math.min(a[0], b[0]) - 2) / CELL);
      const x1 = Math.floor((Math.max(a[0], b[0]) + 2) / CELL);
      const y0 = Math.floor((Math.min(a[1], b[1]) - 2) / CELL);
      const y1 = Math.floor((Math.max(a[1], b[1]) + 2) / CELL);
      for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) addCell(gx, gy, ei);
    }
  });

  const seen = new Int32Array(edges.length);
  let gen = 0;
  const hx = (heading: number): number => (Number.isFinite(heading) ? Math.cos(heading) : 1);
  const hy = (heading: number): number => (Number.isFinite(heading) ? Math.sin(heading) : 0);
  const project = (e: CutEdge, x: number, north: number, cx: number, cy: number): LocateResult => {
    let bestDist = Infinity;
    let bestS = 0;
    let bestCos = -1;
    for (let k = 0; k + 1 < e.pts.length; k++) {
      const a = e.pts[k]!;
      const b = e.pts[k + 1]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      if (l2 < 1e-9) continue;
      const l = Math.sqrt(l2);
      const tRaw = ((x - a[0]) * dx + (north - a[1]) * dy) / l2;
      const t = clamp(tRaw, 0, 1);
      const px = a[0] + dx * t;
      const py = a[1] + dy * t;
      const dist = Math.hypot(x - px, north - py);
      if (dist < bestDist) {
        bestDist = dist;
        bestS = e.cum[k]! + tRaw * l;
        bestCos = (dx / l) * cx + (dy / l) * cy;
      }
    }
    return { edge: e, s: bestS, dist: bestDist, cos: bestCos };
  };

  return {
    edges,
    byId,
    locate(x, north, heading, preferId) {
      if (!Number.isFinite(x) || !Number.isFinite(north)) return null;
      const cx = hx(heading);
      const cy = hy(heading);
      if (preferId !== undefined) {
        const e = byId.get(preferId);
        if (e) {
          const p = project(e, x, north, cx, cy);
          if (p.cos >= 0.3 && p.dist <= MAX_LAT_M && p.s >= -0.3 && p.s <= e.length + 0.2) {
            return { ...p, s: clamp(p.s, 0, e.length) };
          }
        }
      }
      gen++;
      const gx0 = Math.floor(x / CELL);
      const gy0 = Math.floor(north / CELL);
      let best: LocateResult | null = null;
      let bestScore = Infinity;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const ei of grid.get(`${gx0 + dx},${gy0 + dy}`) ?? []) {
            if (seen[ei] === gen) continue;
            seen[ei] = gen;
            const e = edges[ei]!;
            const p = project(e, x, north, cx, cy);
            if (p.cos < 0.2 || p.dist > MAX_LAT_M || p.s < -1 || p.s > e.length + 1) continue;
            const score = p.dist + 6 * (1 - p.cos) - 0.001 * clamp(p.s, 0, e.length);
            if (score < bestScore) {
              bestScore = score;
              best = { ...p, s: clamp(p.s, 0, e.length) };
            }
          }
        }
      }
      return best;
    },
  };
}

/** Vị trí trên tim cạnh tại chiều dài cung `s` (cho phép ngoại suy thẳng ra trước đầu cạnh khi s < 0). */
export function edgeAt(e: CutEdge, s: number): { x: number; y: number; hx: number; hy: number } {
  const pts = e.pts;
  const n = pts.length;
  const safe = Number.isFinite(s) ? s : 0;
  if (safe <= 0) {
    const a = pts[0]!;
    const b = pts[Math.min(1, n - 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dx = (b[0] - a[0]) / l;
    const dy = (b[1] - a[1]) / l;
    return { x: a[0] + dx * safe, y: a[1] + dy * safe, hx: dx, hy: dy };
  }
  if (safe >= e.length) {
    const a = pts[Math.max(0, n - 2)]!;
    const b = pts[n - 1]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const dx = (b[0] - a[0]) / l;
    const dy = (b[1] - a[1]) / l;
    const extra = safe - e.length;
    return { x: b[0] + dx * extra, y: b[1] + dy * extra, hx: dx, hy: dy };
  }
  let k = 1;
  while (k < n - 1 && e.cum[k]! < safe) k++;
  const a = pts[k - 1]!;
  const b = pts[k]!;
  const seg = e.cum[k]! - e.cum[k - 1]! || 1;
  const t = (safe - e.cum[k - 1]!) / seg;
  const dx = (b[0] - a[0]) / seg;
  const dy = (b[1] - a[1]) / seg;
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, hx: dx, hy: dy };
}

/**
 * Ánh xạ vị trí dọc cạnh sim `s` (0…L) vào đoạn đã rút: s=0 → −s0 (sau nút đầu, nối liền cạnh trước),
 * s=L → L−s1−STOP_SETBACK (toàn bộ xe dừng sau dải vạch dừng ở nút cuối). Không nén khoảng cách dọc cạnh
 * khi hai đầu cùng bề rộng nút.
 */
export function displayArc(e: CutEdge, s: number): number {
  const L = e.length || 1;
  const sc = clamp(Number.isFinite(s) ? s : 0, 0, L);
  return -(e.s0 + STOP_SETBACK_M) + (sc / L) * (L + e.s0 - e.s1);
}

/** Dời đầu xe (đã có lệch làn) theo vectơ tiếp tuyến để bám đoạn đã rút mà vẫn giữ độ lệch ngang. */
export function shiftToDisplay(e: CutEdge, s: number, x: number, north: number): { x: number; north: number } {
  const sc = clamp(Number.isFinite(s) ? s : 0, 0, e.length);
  const d = displayArc(e, sc) - sc;
  const p = edgeAt(e, sc);
  return { x: x + p.hx * d, north: north + p.hy * d };
}
