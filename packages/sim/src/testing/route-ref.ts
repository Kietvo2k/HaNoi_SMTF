import type { Turn } from '@smtf/shared';

// Tham chiếu độc lập cho test thuộc tính A* (ref-m3 mục 2): không dùng heap, CSR hay hàm của src/routing.
// Dijkstra trên trạng thái cạnh quét tuyến tính O(E²); vét cạn liệt kê mọi dãy cạnh không lặp cho đồ thị nhỏ.
export interface RefEdge { a: number; b: number; t: number }
export interface RefMove { from: number; to: number; turn: Turn }
export interface RefGraph { nodeCount: number; edges: RefEdge[]; moves: RefMove[]; pen: Record<Turn, number> }
export type RefSource = { kind: 'node'; node: number } | { kind: 'edge'; edge: number }
export interface RefResult { found: boolean; cost: number; path: number[] }

function reconstruct(src: RefSource, target: number, prev: readonly number[]): number[] {
  const path = [target];
  let e = target;
  while (prev[e] !== undefined && prev[e]! >= 0) {
    e = prev[e]!;
    path.push(e);
  }
  if (src.kind === 'edge' && path[path.length - 1] !== src.edge) path.push(src.edge);
  return path.reverse();
}

export function dijkstraEdgeRef(
  g: RefGraph, src: RefSource, destNode: number, closed?: readonly boolean[],
): RefResult {
  const E = g.edges.length;
  if (src.kind === 'node' && src.node === destNode) return { found: true, cost: 0, path: [] };
  const dist = new Array<number>(E).fill(Infinity);
  const prev = new Array<number>(E).fill(-1);
  const done = new Array<boolean>(E).fill(false);
  if (src.kind === 'node') {
    for (let e = 0; e < E; e++) {
      if (g.edges[e]!.a === src.node && !closed?.[e]) dist[e] = g.edges[e]!.t;
    }
  } else {
    dist[src.edge] = 0;
  }
  for (let iter = 0; iter < E; iter++) {
    let best = -1;
    for (let e = 0; e < E; e++) {
      if (done[e] || dist[e] === Infinity) continue;
      if (best < 0 || dist[e]! < dist[best]!) best = e;
    }
    if (best < 0) break;
    done[best] = true;
    if (g.edges[best]!.b === destNode) {
      return { found: true, cost: dist[best]!, path: reconstruct(src, best, prev) };
    }
    for (const m of g.moves) {
      if (m.from !== best || done[m.to] || closed?.[m.to]) continue;
      const c = dist[best]! + g.pen[m.turn] + g.edges[m.to]!.t;
      if (c < dist[m.to]!) {
        dist[m.to] = c;
        prev[m.to] = best;
      }
    }
  }
  return { found: false, cost: Infinity, path: [] };
}

/** Vét cạn mọi đường đơn theo cạnh (không lặp cạnh), dùng để kiểm chính bộ tham chiếu. */
export function bruteForceBest(
  g: RefGraph, src: RefSource, destNode: number, closed?: readonly boolean[],
): RefResult {
  const all = bruteForcePaths(g, src, destNode, closed);
  if (all.length === 0) return { found: false, cost: Infinity, path: [] };
  all.sort((a, b) => a.cost - b.cost);
  return { found: true, cost: all[0]!.cost, path: all[0]!.path };
}

/**
 * Chi phí các đường đơn ngắn nhất (đã sắp tăng dần), tối đa `limit` phần tử.
 * `simpleNodes = true`: chỉ liệt kê đường đơn theo nút (không quay lại nút đã đi qua), dùng đối chiếu Yen.
 */
export function bruteForceTopCosts(
  g: RefGraph, src: RefSource, destNode: number, limit: number, closed?: readonly boolean[], simpleNodes = false,
): number[] {
  const all = bruteForcePaths(g, src, destNode, closed, simpleNodes);
  all.sort((a, b) => a.cost - b.cost);
  return all.slice(0, limit).map((p) => p.cost);
}

function bruteForcePaths(
  g: RefGraph, src: RefSource, destNode: number, closed?: readonly boolean[], simpleNodes = false,
): Array<{ cost: number; path: number[] }> {
  const E = g.edges.length;
  if (src.kind === 'node' && src.node === destNode) return [{ cost: 0, path: [] }];
  const out: Array<{ cost: number; path: number[] }> = [];
  const used = new Array<boolean>(E).fill(false);
  const visited = new Array<boolean>(g.nodeCount).fill(false);
  const canEnter = (node: number): boolean => !simpleNodes || node === destNode || !visited[node];
  const walk = (e: number, cost: number, path: number[]): void => {
    if (g.edges[e]!.b === destNode) {
      out.push({ cost, path: [...path] });
      return;
    }
    for (const m of g.moves) {
      if (m.from !== e || used[m.to] || closed?.[m.to]) continue;
      const toNode = g.edges[m.to]!.b;
      if (!canEnter(toNode)) continue;
      const mark = simpleNodes && toNode !== destNode;
      if (mark) visited[toNode] = true;
      used[m.to] = true;
      path.push(m.to);
      walk(m.to, cost + g.pen[m.turn] + g.edges[m.to]!.t, path);
      path.pop();
      used[m.to] = false;
      if (mark) visited[toNode] = false;
    }
  };
  if (src.kind === 'node') {
    if (simpleNodes) visited[src.node] = true;
    for (let e = 0; e < E; e++) {
      if (g.edges[e]!.a !== src.node || closed?.[e]) continue;
      const toNode = g.edges[e]!.b;
      if (!canEnter(toNode)) continue;
      const mark = simpleNodes && toNode !== destNode;
      if (mark) visited[toNode] = true;
      used[e] = true;
      walk(e, g.edges[e]!.t, [e]);
      used[e] = false;
      if (mark) visited[toNode] = false;
    }
  } else {
    if (simpleNodes) {
      visited[g.edges[src.edge]!.a] = true;
      const toNode = g.edges[src.edge]!.b;
      if (toNode !== destNode) visited[toNode] = true;
    }
    used[src.edge] = true;
    walk(src.edge, 0, [src.edge]);
    used[src.edge] = false;
  }
  return out;
}
