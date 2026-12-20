import { haversineM } from '@smtf/shared';
import type { RoutingGraph, TurnPenalties } from './graph.ts';

// A* trên đồ thị trạng thái CẠNH (ref-m3 mục 1): phạt rẽ là hàm của cặp (cạnh vào, cạnh ra),
// nên mỗi cạnh là một trạng thái. Heuristic chim bay / vận tốc tối đa là admissible và nhất quán
// khi mọi chi phí cạnh t(e) ≥ t₀(e) ≥ lengthM/v_max và lengthM ≥ dây cung (kiểm lúc dựng đồ thị).
export type RouteSource = { kind: 'node'; node: number } | { kind: 'edge'; edge: number };

export interface AstarOptions {
  edgeCost: Float64Array;                  // t(e) ≥ t₀(e); các cạnh khác tắt hết
  turnPenalty: TurnPenalties;
  closedEdges?: Uint8Array;                // 1 = cấm (trừ cạnh nguồn đang chạy)
  bannedMoves?: ReadonlySet<number>;       // khoá = fromEdge · edgeCount + toEdge
  bannedNodes?: Uint8Array;                // cấm đi vào nút (dùng cho Yen)
  bannedFirstEdges?: ReadonlySet<number>;  // cấm cạnh đầu khi nguồn là nút (dùng cho Yen)
  heuristic?: (edge: number) => number;    // mặc định makeGeoHeuristic
  maxExpansions?: number;                  // mặc định 4 · số cạnh
  trackExpanded?: boolean;                 // false: bỏ qua danh sách đã duyệt (Yen gọi nội bộ)
}

export interface AstarResult {
  found: boolean;
  cost: number;                 // Infinity nếu không tìm thấy
  path: Int32Array;             // chỉ số cạnh theo thứ tự đi; rỗng nếu nguồn nút = đích
  expanded: Int32Array;         // thứ tự đóng trạng thái, cho lớp hiển thị "A* đã duyệt"
  reason?: 'unreachable' | 'budget';
}

// Bộ đệm heuristic chim bay theo (đồ thị, nút đích): mỗi cạnh chỉ tính haversine một lần.
const geoCache = new WeakMap<RoutingGraph, Map<number, Float64Array>>();

/** Heuristic chim bay từ đầu cuối cạnh tới nút đích chia vận tốc tối đa trên đồ thị. */
export function makeGeoHeuristic(g: RoutingGraph, destNode: number): (edge: number) => number {
  if (!Number.isInteger(destNode) || destNode < 0 || destNode >= g.nodeCount) {
    throw new Error(`A*: nút đích không hợp lệ: ${destNode}`);
  }
  const vMax = g.vMaxMps;
  if (!(vMax > 0)) throw new Error(`A*: vận tốc tối đa không hợp lệ: ${vMax}`);
  let byDest = geoCache.get(g);
  if (byDest === undefined) {
    byDest = new Map();
    geoCache.set(g, byDest);
  }
  let dist = byDest.get(destNode);
  if (dist === undefined) {
    const lonD = g.nodeLonLat[destNode * 2]!;
    const latD = g.nodeLonLat[destNode * 2 + 1]!;
    dist = new Float64Array(g.edgeCount);
    for (let e = 0; e < g.edgeCount; e++) {
      const node = g.edgeTo[e]!;
      dist[e] = haversineM([g.nodeLonLat[node * 2]!, g.nodeLonLat[node * 2 + 1]!], [lonD, latD]) / vMax;
    }
    byDest.set(destNode, dist);
  }
  const table = dist;
  return (edge: number): number => table[edge] ?? 0;
}

export function movementBetween(g: RoutingGraph, fromEdge: number, toEdge: number): number {
  for (let k = g.succStart[fromEdge]!; k < g.succStart[fromEdge + 1]!; k++) {
    if (g.succEdge[k] === toEdge) return g.succMove[k]!;
  }
  return -1;
}

const TURN_NAMES = ['straight', 'right', 'left', 'uturn'] as const;

function turnPenalties(pen: TurnPenalties): [number, number, number, number] {
  const out: number[] = [];
  for (const name of TURN_NAMES) {
    const p = pen[name];
    if (!Number.isFinite(p) || p < 0) throw new Error(`A*: phạt rẽ ${name} không hợp lệ: ${p}`);
    out.push(p);
  }
  return out as [number, number, number, number];
}

function turnPenaltyOf(pen: TurnPenalties, code: number): number {
  const name = TURN_NAMES[code];
  if (name === undefined) throw new Error(`A*: mã nhãn rẽ không hợp lệ: ${code}`);
  const p = pen[name];
  if (!Number.isFinite(p) || p < 0) throw new Error(`A*: phạt rẽ ${name} không hợp lệ: ${p}`);
  return p;
}

function checkedCost(edgeCost: Float64Array, e: number): number {
  const c = edgeCost[e];
  if (c === undefined || Number.isNaN(c) || c < 0) throw new Error(`A*: chi phí cạnh ${e} không hợp lệ: ${String(c)}`);
  return c;
}

// Đống nhị phân nhỏ nhất theo khoá từ điển (f, h, chỉ số cạnh), xoá lười.
interface Heap {
  f: number[];
  h: number[];
  v: number[];
  g: number[];
}

const lessKey = (af: number, ah: number, av: number, bf: number, bh: number, bv: number): boolean =>
  af < bf || (af === bf && (ah < bh || (ah === bh && av < bv)));

function push(heap: Heap, f: number, h: number, v: number, g: number): void {
  const n = heap.f.length;
  heap.f.push(f);
  heap.h.push(h);
  heap.v.push(v);
  heap.g.push(g);
  let i = n;
  while (i > 0) {
    const p = (i - 1) >> 1;
    const pf = heap.f[p]!;
    const ph = heap.h[p]!;
    const pv = heap.v[p]!;
    if (!lessKey(f, h, v, pf, ph, pv)) break;
    heap.f[i] = pf;
    heap.h[i] = ph;
    heap.v[i] = pv;
    heap.g[i] = heap.g[p]!;
    i = p;
  }
  heap.f[i] = f;
  heap.h[i] = h;
  heap.v[i] = v;
  heap.g[i] = g;
}

export function astar(g: RoutingGraph, src: RouteSource, destNode: number, o: AstarOptions): AstarResult {
  const E = g.edgeCount;
  if (!Number.isInteger(destNode) || destNode < 0 || destNode >= g.nodeCount) {
    throw new Error(`A*: nút đích không hợp lệ: ${destNode}`);
  }
  if (o.edgeCost.length < E) throw new Error(`A*: edgeCost dài ${o.edgeCost.length}, cần ≥ ${E}`);
  const hFunc = o.heuristic ?? makeGeoHeuristic(g, destNode);
  const hVal = (e: number): number => {
    const h = hFunc(e);
    if (!Number.isFinite(h) || h < 0) throw new Error(`A*: heuristic cạnh ${e} không hợp lệ: ${h}`);
    return h;
  };
  const maxExpansions = o.maxExpansions ?? 4 * E;
  if (!Number.isInteger(maxExpansions) || maxExpansions < 1) throw new Error(`A*: maxExpansions không hợp lệ: ${maxExpansions}`);
  const pens = turnPenalties(o.turnPenalty);
  const trackExpanded = o.trackExpanded !== false;
  const result = (found: boolean, cost: number, path: number[], expanded: number[], reason?: 'unreachable' | 'budget'): AstarResult => ({
    found, cost, path: Int32Array.from(path), expanded: trackExpanded ? Int32Array.from(expanded) : new Int32Array(0),
    ...(reason !== undefined ? { reason } : {}),
  });

  if (src.kind === 'node') {
    if (!Number.isInteger(src.node) || src.node < 0 || src.node >= g.nodeCount) throw new Error(`A*: nút nguồn không hợp lệ: ${src.node}`);
    if (src.node === destNode) return result(true, 0, [], []);
  } else {
    if (!Number.isInteger(src.edge) || src.edge < 0 || src.edge >= E) throw new Error(`A*: cạnh nguồn không hợp lệ: ${src.edge}`);
  }

  const edgeCost = o.edgeCost;
  const closedEdges = o.closedEdges;
  const bannedNodes = o.bannedNodes;
  const bannedMoves = o.bannedMoves;
  const gScore = new Float64Array(E).fill(Infinity);
  const prevEdge = new Int32Array(E).fill(-1);
  const done = new Uint8Array(E);
  const expanded: number[] = [];
  let expandedCount = 0;
  const heap: Heap = { f: [], h: [], v: [], g: [] };
  const hf = heap.f;
  const hh = heap.h;
  const hv = heap.v;
  const hg = heap.g;

  if (src.kind === 'node') {
    for (let k = g.nodeOutStart[src.node]!; k < g.nodeOutStart[src.node + 1]!; k++) {
      const e = g.nodeOutEdge[k]!;
      if (closedEdges?.[e] || o.bannedFirstEdges?.has(e) || bannedNodes?.[g.edgeTo[e]!]) continue;
      const tc = checkedCost(edgeCost, e);
      if (!Number.isFinite(tc)) continue;
      const h = hVal(e);
      gScore[e] = tc;
      push(heap, tc + h, h, e, tc);
    }
  } else {
    const e = src.edge;
    const h = hVal(e);
    gScore[e] = 0;
    push(heap, h, h, e, 0);
  }

  while (hf.length > 0) {
    const topV = hv[0]!;
    const topG = hg[0]!;
    const lastF = hf.pop()!;
    const lastH = hh.pop()!;
    const lastV = hv.pop()!;
    const lastG = hg.pop()!;
    const n = hf.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        let m = l;
        let mf = hf[l]!;
        let mh = hh[l]!;
        let mv = hv[l]!;
        if (r < n && lessKey(hf[r]!, hh[r]!, hv[r]!, mf, mh, mv)) {
          m = r;
          mf = hf[r]!;
          mh = hh[r]!;
          mv = hv[r]!;
        }
        if (!lessKey(mf, mh, mv, lastF, lastH, lastV)) break;
        hf[i] = mf;
        hh[i] = mh;
        hv[i] = mv;
        hg[i] = hg[m]!;
        i = m;
      }
      hf[i] = lastF;
      hh[i] = lastH;
      hv[i] = lastV;
      hg[i] = lastG;
    }
    const v = topV;
    if (done[v] || topG > gScore[v]!) continue;
    done[v] = 1;
    expandedCount++;
    if (trackExpanded) expanded.push(v);
    if (expandedCount > maxExpansions) return result(false, Infinity, [], expanded, 'budget');
    if (g.edgeTo[v] === destNode) {
      const path: number[] = [];
      let e = v;
      while (e >= 0) {
        path.push(e);
        e = prevEdge[e]!;
      }
      path.reverse();
      return result(true, gScore[v]!, path, expanded);
    }
    const gv = gScore[v]!;
    for (let k = g.succStart[v]!; k < g.succStart[v + 1]!; k++) {
      const to = g.succEdge[k]!;
      if (done[to] || closedEdges?.[to] || bannedNodes?.[g.edgeTo[to]!]) continue;
      if (bannedMoves?.has(v * E + to)) continue;
      const tc = checkedCost(edgeCost, to);
      if (!Number.isFinite(tc)) continue;
      const code = g.succTurn[k]!;
      const pen = pens[code];
      if (pen === undefined) throw new Error(`A*: mã nhãn rẽ không hợp lệ: ${code}`);
      const c = gv + pen + tc;
      const old = gScore[to]!;
      const better = c < old || (c === old && !done[to] && prevEdge[to]! >= 0 && v < prevEdge[to]!);
      if (better) {
        gScore[to] = c;
        prevEdge[to] = v;
        const h = hVal(to);
        push(heap, c + h, h, to, c);
      }
    }
  }
  return result(false, Infinity, [], expanded, 'unreachable');
}

/** Chi phí đường P theo C(P); includeFirstEdge = false dùng cho nguồn là cạnh đang chạy (bỏ t(cạnh đầu)). */
export function pathCost(
  g: RoutingGraph, path: ArrayLike<number>, o: Pick<AstarOptions, 'edgeCost' | 'turnPenalty'>, includeFirstEdge = true,
): number {
  if (path.length === 0) return 0;
  for (let k = 0; k < path.length; k++) {
    const e = path[k]!;
    if (!Number.isInteger(e) || e < 0 || e >= g.edgeCount) throw new Error(`pathCost: cạnh không hợp lệ ở vị trí ${k}: ${e}`);
    checkedCost(o.edgeCost, e);
  }
  let c = includeFirstEdge ? checkedCost(o.edgeCost, path[0]!) : 0;
  for (let k = 1; k < path.length; k++) {
    const from = path[k - 1]!;
    const to = path[k]!;
    let turn = -1;
    for (let s = g.succStart[from]!; s < g.succStart[from + 1]!; s++) if (g.succEdge[s] === to) turn = g.succTurn[s]!;
    if (turn < 0) throw new Error(`pathCost: không có Movement từ cạnh ${from} tới cạnh ${to}`);
    c += turnPenaltyOf(o.turnPenalty, turn) + checkedCost(o.edgeCost, to);
  }
  return c;
}
