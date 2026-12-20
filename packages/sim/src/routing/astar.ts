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
}

export interface AstarResult {
  found: boolean;
  cost: number;                 // Infinity nếu không tìm thấy
  path: Int32Array;             // chỉ số cạnh theo thứ tự đi; rỗng nếu nguồn nút = đích
  expanded: Int32Array;         // thứ tự đóng trạng thái, cho lớp hiển thị "A* đã duyệt"
  reason?: 'unreachable' | 'budget';
}

/** Heuristic chim bay từ đầu cuối cạnh tới nút đích chia vận tốc tối đa trên đồ thị. */
export function makeGeoHeuristic(g: RoutingGraph, destNode: number): (edge: number) => number {
  if (!Number.isInteger(destNode) || destNode < 0 || destNode >= g.nodeCount) {
    throw new Error(`A*: nút đích không hợp lệ: ${destNode}`);
  }
  const lonD = g.nodeLonLat[destNode * 2]!;
  const latD = g.nodeLonLat[destNode * 2 + 1]!;
  const vMax = g.vMaxMps;
  if (!(vMax > 0)) throw new Error(`A*: vận tốc tối đa không hợp lệ: ${vMax}`);
  return (edge: number): number => {
    const node = g.edgeTo[edge]!;
    const d = haversineM([g.nodeLonLat[node * 2]!, g.nodeLonLat[node * 2 + 1]!], [lonD, latD]);
    return d / vMax;
  };
}

export function movementBetween(g: RoutingGraph, fromEdge: number, toEdge: number): number {
  for (let k = g.succStart[fromEdge]!; k < g.succStart[fromEdge + 1]!; k++) {
    if (g.succEdge[k] === toEdge) return g.succMove[k]!;
  }
  return -1;
}

const TURN_NAMES = ['straight', 'right', 'left', 'uturn'] as const;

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
  heap.f.push(f);
  heap.h.push(h);
  heap.v.push(v);
  heap.g.push(g);
  let i = heap.f.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!lessKey(heap.f[i]!, heap.h[i]!, heap.v[i]!, heap.f[p]!, heap.h[p]!, heap.v[p]!)) break;
    swap(heap, i, p);
    i = p;
  }
}

function swap(heap: Heap, i: number, j: number): void {
  for (const a of [heap.f, heap.h, heap.v, heap.g]) {
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
}

function pop(heap: Heap): { f: number; h: number; v: number; g: number } | null {
  if (heap.f.length === 0) return null;
  const top = { f: heap.f[0]!, h: heap.h[0]!, v: heap.v[0]!, g: heap.g[0]! };
  const lf = heap.f.pop()!;
  const lh = heap.h.pop()!;
  const lv = heap.v.pop()!;
  const lg = heap.g.pop()!;
  if (heap.f.length > 0) {
    heap.f[0] = lf;
    heap.h[0] = lh;
    heap.v[0] = lv;
    heap.g[0] = lg;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < heap.f.length && lessKey(heap.f[l]!, heap.h[l]!, heap.v[l]!, heap.f[m]!, heap.h[m]!, heap.v[m]!)) m = l;
      if (r < heap.f.length && lessKey(heap.f[r]!, heap.h[r]!, heap.v[r]!, heap.f[m]!, heap.h[m]!, heap.v[m]!)) m = r;
      if (m === i) break;
      swap(heap, i, m);
      i = m;
    }
  }
  return top;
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

  const result = (found: boolean, cost: number, path: number[], expanded: number[], reason?: 'unreachable' | 'budget'): AstarResult => ({
    found, cost, path: Int32Array.from(path), expanded: Int32Array.from(expanded),
    ...(reason !== undefined ? { reason } : {}),
  });

  if (src.kind === 'node') {
    if (!Number.isInteger(src.node) || src.node < 0 || src.node >= g.nodeCount) throw new Error(`A*: nút nguồn không hợp lệ: ${src.node}`);
    if (src.node === destNode) return result(true, 0, [], []);
  } else {
    if (!Number.isInteger(src.edge) || src.edge < 0 || src.edge >= E) throw new Error(`A*: cạnh nguồn không hợp lệ: ${src.edge}`);
  }

  const gScore = new Float64Array(E).fill(Infinity);
  const prevEdge = new Int32Array(E).fill(-1);
  const done = new Uint8Array(E);
  const expanded: number[] = [];
  const heap: Heap = { f: [], h: [], v: [], g: [] };

  if (src.kind === 'node') {
    for (let k = g.nodeOutStart[src.node]!; k < g.nodeOutStart[src.node + 1]!; k++) {
      const e = g.nodeOutEdge[k]!;
      if (o.closedEdges?.[e] || o.bannedFirstEdges?.has(e) || o.bannedNodes?.[g.edgeTo[e]!]) continue;
      const tc = checkedCost(o.edgeCost, e);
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

  while (heap.f.length > 0) {
    const top = pop(heap)!;
    const v = top.v;
    if (done[v] || top.g > gScore[v]!) continue;
    done[v] = 1;
    expanded.push(v);
    if (expanded.length > maxExpansions) return result(false, Infinity, [], expanded, 'budget');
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
      if (done[to] || o.closedEdges?.[to] || o.bannedNodes?.[g.edgeTo[to]!]) continue;
      if (o.bannedMoves?.has(v * E + to)) continue;
      const tc = checkedCost(o.edgeCost, to);
      if (!Number.isFinite(tc)) continue;
      const pen = turnPenaltyOf(o.turnPenalty, g.succTurn[k]!);
      const c = gv + pen + tc;
      const better = c < gScore[to]! || (c === gScore[to]! && !done[to] && prevEdge[to]! >= 0 && v < prevEdge[to]!);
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
