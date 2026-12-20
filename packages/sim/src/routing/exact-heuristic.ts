import type { RoutingGraph, TurnPenalties } from './graph.ts';

// Heuristic chính xác cho A*: khoảng cách ngắn nhất (chi phí còn lại sau cạnh hiện tại) tới nút đích
// trên đồ thị trạng thái cạnh, tính bằng Dijkstra ngược một lần cho mỗi (đích, ảnh chi phí).
// Khi Yen cấm cạnh/nút, bảng này vẫn là cận dưới admissible và nhất quán nên A* vẫn đúng.
const TURN_NAMES = ['straight', 'right', 'left', 'uturn'] as const;

interface ReverseGraph {
  start: Int32Array;
  edge: Int32Array;
  turn: Int32Array;
}

const reverseCache = new WeakMap<RoutingGraph, ReverseGraph>();

function reverseOf(g: RoutingGraph): ReverseGraph {
  let rev = reverseCache.get(g);
  if (rev !== undefined) return rev;
  const E = g.edgeCount;
  const count = new Int32Array(E);
  for (let from = 0; from < E; from++) {
    for (let k = g.succStart[from]!; k < g.succStart[from + 1]!; k++) {
      count[g.succEdge[k]!] = count[g.succEdge[k]!]! + 1;
    }
  }
  const start = new Int32Array(E + 1);
  for (let e = 0; e < E; e++) start[e + 1] = start[e]! + count[e]!;
  const cursor = start.slice();
  const edge = new Int32Array(start[E]!);
  const turn = new Int32Array(start[E]!);
  for (let from = 0; from < E; from++) {
    for (let k = g.succStart[from]!; k < g.succStart[from + 1]!; k++) {
      const to = g.succEdge[k]!;
      const at = cursor[to]!;
      cursor[to] = at + 1;
      edge[at] = from;
      turn[at] = g.succTurn[k]!;
    }
  }
  rev = { start, edge, turn };
  reverseCache.set(g, rev);
  return rev;
}

function penalties(pen: TurnPenalties): [number, number, number, number] {
  const out: number[] = [];
  for (const name of TURN_NAMES) {
    const p = pen[name];
    if (!Number.isFinite(p) || p < 0) throw new Error(`A*: phạt rẽ ${name} không hợp lệ: ${p}`);
    out.push(p);
  }
  return out as [number, number, number, number];
}

function computeDistances(
  g: RoutingGraph, destNode: number, edgeCost: Float64Array, pen: [number, number, number, number],
  closedEdges: Uint8Array | undefined, rev: ReverseGraph,
): Float64Array {
  const E = g.edgeCount;
  const dist = new Float64Array(E).fill(Infinity);
  const hd: number[] = [];
  const hv: number[] = [];
  const push = (d: number, v: number): void => {
    let i = hd.length;
    hd.push(d);
    hv.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hd[p]! < d || (hd[p]! === d && hv[p]! <= v)) break;
      hd[i] = hd[p]!;
      hv[i] = hv[p]!;
      i = p;
    }
    hd[i] = d;
    hv[i] = v;
  };
  const pop = (): { d: number; v: number } => {
    const d = hd[0]!;
    const v = hv[0]!;
    const ld = hd.pop()!;
    const lv = hv.pop()!;
    const n = hd.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        let m = l;
        if (r < n && (hd[r]! < hd[l]! || (hd[r]! === hd[l]! && hv[r]! < hv[l]!))) m = r;
        if (hd[m]! > ld || (hd[m]! === ld && hv[m]! >= lv)) break;
        hd[i] = hd[m]!;
        hv[i] = hv[m]!;
        i = m;
      }
      hd[i] = ld;
      hv[i] = lv;
    }
    return { d, v };
  };
  for (let e = 0; e < E; e++) {
    if (g.edgeTo[e] === destNode) {
      dist[e] = 0;
      push(0, e);
    }
  }
  while (hd.length > 0) {
    const top = pop();
    const v = top.v;
    if (top.d !== dist[v]) continue;
    if (closedEdges?.[v]) continue; // không được đi vào cạnh đích đang đóng
    const tc = edgeCost[v]!;
    if (!(tc >= 0) || !Number.isFinite(tc)) continue;
    for (let k = rev.start[v]!; k < rev.start[v + 1]!; k++) {
      const from = rev.edge[k]!;
      const code = rev.turn[k]!;
      const p = pen[code];
      if (p === undefined) throw new Error(`A*: mã nhãn rẽ không hợp lệ: ${code}`);
      const nd = top.d + p + tc;
      if (nd < dist[from]!) {
        dist[from] = nd;
        push(nd, from);
      }
    }
  }
  return dist;
}

/** Trả về hàm `forDest(destNode)` cho heuristic chính xác, dùng chung bảng cho mọi truy vấn cùng đích. */
export function createExactHeuristic(
  g: RoutingGraph, edgeCost: Float64Array, turnPenalty: TurnPenalties, closedEdges?: Uint8Array,
): (destNode: number) => (edge: number) => number {
  if (edgeCost.length < g.edgeCount) throw new Error(`A*: edgeCost dài ${edgeCost.length}, cần ≥ ${g.edgeCount}`);
  const pen = penalties(turnPenalty);
  const rev = reverseOf(g);
  const tables = new Map<number, Float64Array>();
  return (destNode: number): ((edge: number) => number) => {
    if (!Number.isInteger(destNode) || destNode < 0 || destNode >= g.nodeCount) {
      throw new Error(`A*: nút đích không hợp lệ: ${destNode}`);
    }
    let table = tables.get(destNode);
    if (table === undefined) {
      table = computeDistances(g, destNode, edgeCost, pen, closedEdges, rev);
      tables.set(destNode, table);
    }
    const dist = table;
    return (edge: number): number => {
      const d = dist[edge] ?? Infinity;
      return Number.isFinite(d) ? d : 0;
    };
  };
}
