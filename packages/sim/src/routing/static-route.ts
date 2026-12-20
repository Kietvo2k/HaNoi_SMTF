import { TURN_PENALTY_S } from '../engine/params.ts';
import type { SimNetwork } from '../engine/network.ts';

// Đường tĩnh theo thời gian chạy tự do + phạt rẽ (Dijkstra trên đồ thị cạnh).
// M3 thay bằng A* + BPR + dự báo; M2 chỉ cần tuyến cố định cho mỗi cặp cửa vào/ra.
export interface Route { edges: Int32Array; moves: Int32Array } // moves.length = edges.length - 1
export interface RouteTree { source: number; cost: Float64Array; prevMove: Int32Array }
export interface RouteTable {
  list: Route[];
  byKey: Map<string, number>;
  reclaimable: Map<number, string>; // chỉ số tuyến động -> khoá, để thu hồi khi không còn xe dùng
  free: number[];                  // chỉ số tuyến động đã thu hồi, tái dùng cho tuyến mới
}

export const freeFlowTime = (sn: SimNetwork, e: number): number => sn.edgeLength[e]! / sn.edgeSpeed[e]!;

// Đống nhị phân nhỏ nhất theo (chi phí, chỉ số cạnh): phá hoà xác định.
interface Heap { k: number[]; v: number[] }
const less = (h: Heap, i: number, j: number): boolean =>
  h.k[i]! < h.k[j]! || (h.k[i] === h.k[j] && h.v[i]! < h.v[j]!);
function swap(h: Heap, i: number, j: number): void {
  [h.k[i], h.k[j]] = [h.k[j]!, h.k[i]!];
  [h.v[i], h.v[j]] = [h.v[j]!, h.v[i]!];
}
function heapPush(h: Heap, key: number, val: number): void {
  h.k.push(key);
  h.v.push(val);
  let i = h.k.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!less(h, i, p)) break;
    swap(h, i, p);
    i = p;
  }
}
function heapPop(h: Heap): number {
  const top = h.v[0]!;
  const lastK = h.k.pop()!;
  const lastV = h.v.pop()!;
  if (h.k.length > 0) {
    h.k[0] = lastK;
    h.v[0] = lastV;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < h.k.length && less(h, l, m)) m = l;
      if (r < h.k.length && less(h, r, m)) m = r;
      if (m === i) break;
      swap(h, i, m);
      i = m;
    }
  }
  return top;
}

/** Cây đường ngắn nhất từ cạnh nguồn; cạnh có closed[e] = 1 không được đi. */
export function routeTree(sn: SimNetwork, source: number, closed: Uint8Array): RouteTree {
  const E = sn.edgeIds.length;
  const cost = new Float64Array(E).fill(Infinity);
  const prevMove = new Int32Array(E).fill(-1);
  if (closed[source]) return { source, cost, prevMove };
  cost[source] = freeFlowTime(sn, source);
  const done = new Uint8Array(E);
  const heap: Heap = { k: [], v: [] };
  heapPush(heap, cost[source]!, source);
  while (heap.k.length > 0) {
    const e = heapPop(heap);
    if (done[e]) continue;
    done[e] = 1;
    for (const m of sn.outMoves[e]!) {
      const t = sn.moveTo[m]!;
      if (closed[t] || done[t]) continue;
      const c = cost[e]! + TURN_PENALTY_S[sn.moveTurn[m]!] + freeFlowTime(sn, t);
      if (c < cost[t]!) {
        cost[t] = c;
        prevMove[t] = m;
        heapPush(heap, c, t);
      }
    }
  }
  return { source, cost, prevMove };
}

export function extractRoute(sn: SimNetwork, tree: RouteTree, target: number): Route | null {
  if (!Number.isFinite(tree.cost[target]!)) return null;
  const edges = [target];
  const moves: number[] = [];
  let e = target;
  while (e !== tree.source) {
    const m = tree.prevMove[e]!;
    if (m < 0) return null;
    moves.push(m);
    e = sn.moveFrom[m]!;
    edges.push(e);
  }
  return { edges: Int32Array.from(edges.reverse()), moves: Int32Array.from(moves.reverse()) };
}

export function createRouteTable(): RouteTable {
  return { list: [], byKey: new Map(), reclaimable: new Map(), free: [] };
}

const isDynamicKey = (key: string): boolean =>
  key.startsWith('rr:') || key.startsWith('fr:') || key.startsWith('init:');

export function addRoute(t: RouteTable, key: string, r: Route): number {
  const old = t.byKey.get(key);
  if (old !== undefined) return old;
  const dynamic = isDynamicKey(key);
  let idx: number;
  if (dynamic && t.free.length > 0) {
    idx = t.free.pop()!;
    t.list[idx] = r;
  } else {
    idx = t.list.length;
    t.list.push(r);
  }
  t.byKey.set(key, idx);
  if (dynamic) t.reclaimable.set(idx, key);
  return idx;
}

/** Thu hồi các tuyến động (khoá rr:/fr:/init:) không còn chỉ số nào trong `used`; trả số tuyến đã thu hồi. */
export function reclaimRoutes(t: RouteTable, used: ReadonlySet<number>): number {
  let n = 0;
  for (const [idx, key] of t.reclaimable) {
    if (used.has(idx)) continue;
    if (t.byKey.get(key) === idx) t.byKey.delete(key);
    t.reclaimable.delete(idx);
    t.free.push(idx);
    n++;
  }
  return n;
}
