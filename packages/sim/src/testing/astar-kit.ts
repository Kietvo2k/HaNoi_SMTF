import type { Turn } from '@smtf/shared';
import * as fc from 'fast-check';
import { expect } from 'vitest';
import type { RefGraph, RefSource } from './route-ref.ts';
import type { RoutingGraph, TurnPenalties } from '../routing/graph.ts';

// Phụ kiện dùng chung cho test thuộc tính A* (chỉ test import; không dùng trong mô phỏng).
export const TURNS: readonly Turn[] = ['straight', 'right', 'left', 'uturn'];
const TURN_CODE: Readonly<Record<Turn, number>> = { straight: 0, right: 1, left: 2, uturn: 3 };

export interface IntSpec {
  n: number;
  edges: Array<{ a: number; b: number; t: number }>;
  turns: number[];
  keep: number[];
  pen: { right: number; left: number; uturn: number };
}

export const intSpecArb: fc.Arbitrary<IntSpec> = fc.record({
  n: fc.integer({ min: 2, max: 10 }),
  edges: fc.array(fc.record({
    a: fc.integer({ min: 0, max: 9 }), b: fc.integer({ min: 0, max: 9 }), t: fc.integer({ min: 1, max: 50 }),
  }), { minLength: 1, maxLength: 25 }),
  turns: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 1, maxLength: 625 }),
  keep: fc.array(fc.integer({ min: 0, max: 99 }), { minLength: 1, maxLength: 625 }),
  pen: fc.record({ right: fc.integer({ min: 0, max: 10 }), left: fc.integer({ min: 0, max: 10 }), uturn: fc.integer({ min: 0, max: 40 }) }),
});

export function makeGraph(
  n: number, edges: Array<{ a: number; b: number; t: number }>,
  moves: Array<{ from: number; to: number; turn: Turn }>,
): RoutingGraph {
  const E = edges.length;
  const edgeFrom = Int32Array.from(edges, (e) => e.a);
  const edgeTo = Int32Array.from(edges, (e) => e.b);
  const t0 = Float64Array.from(edges, (e) => e.t);
  const succStart = new Int32Array(E + 1);
  for (const m of moves) succStart[m.from + 1] = succStart[m.from + 1]! + 1;
  for (let e = 0; e < E; e++) succStart[e + 1] = succStart[e + 1]! + succStart[e]!;
  const cur = succStart.slice(0, E);
  const succEdge = new Int32Array(moves.length);
  const succTurn = new Uint8Array(moves.length);
  const succMove = new Int32Array(moves.length);
  moves.forEach((m, k) => {
    const at = cur[m.from]!;
    cur[m.from] = at + 1;
    succEdge[at] = m.to;
    succTurn[at] = TURN_CODE[m.turn];
    succMove[at] = k;
  });
  const nodeOutStart = new Int32Array(n + 1);
  for (const e of edges) nodeOutStart[e.a + 1] = nodeOutStart[e.a + 1]! + 1;
  for (let i = 0; i < n; i++) nodeOutStart[i + 1] = nodeOutStart[i + 1]! + nodeOutStart[i]!;
  const nc = nodeOutStart.slice(0, n);
  const nodeOutEdge = new Int32Array(E);
  for (let e = 0; e < E; e++) {
    nodeOutEdge[nc[edgeFrom[e]!]!] = e;
    nc[edgeFrom[e]!] = nc[edgeFrom[e]!]! + 1;
  }
  return {
    nodeCount: n, edgeCount: E, edgeId: edges.map((_, i) => `e${i}`), edgeFrom, edgeTo, lengthM: new Float64Array(E),
    t0, capacityPcu: new Float64Array(E).fill(1000), vMaxMps: 10, nodeLonLat: new Float64Array(n * 2),
    nodeOutStart, nodeOutEdge, succStart, succEdge, succTurn, succMove,
  };
}

export function buildInt(spec: IntSpec): { g: RoutingGraph; ref: RefGraph; pen: TurnPenalties } | null {
  const edges = spec.edges
    .map((e) => ({ a: e.a % spec.n, b: e.b % spec.n, t: e.t }))
    .filter((e) => e.a !== e.b);
  if (edges.length === 0) return null;
  const moves: Array<{ from: number; to: number; turn: Turn }> = [];
  let k = 0;
  for (let i = 0; i < edges.length; i++) {
    for (let j = 0; j < edges.length; j++) {
      if (edges[i]!.b !== edges[j]!.a) continue;
      const keep = spec.keep[k % spec.keep.length]!;
      const turn = TURNS[spec.turns[k % spec.turns.length]!]!;
      k++;
      if (keep < 92) moves.push({ from: i, to: j, turn });
    }
  }
  const pen: TurnPenalties = { straight: 0, right: spec.pen.right, left: spec.pen.left, uturn: spec.pen.uturn };
  const g = makeGraph(spec.n, edges, moves);
  return { g, ref: { nodeCount: spec.n, edges, moves, pen }, pen };
}

/** Độ dài đường ngắn nhất theo chi phí cạnh (không phạt rẽ) từ nút tới đích, nhân λ ≤ 1 để vẫn admissible. */
export function lowerBound(g: RoutingGraph, dest: number, lambda: number): (e: number) => number {
  const n = g.nodeCount;
  const dist = new Float64Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  dist[dest] = 0;
  for (let it = 0; it < n; it++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i]! < dist[u]!)) u = i;
    if (u < 0 || !Number.isFinite(dist[u]!)) break;
    done[u] = 1;
    for (let e = 0; e < g.edgeCount; e++) {
      if (g.edgeTo[e] !== u) continue;
      const nd = dist[u]! + g.t0[e]!;
      const from = g.edgeFrom[e]!;
      if (nd < dist[from]!) dist[from] = nd;
    }
  }
  return (e) => {
    const d = dist[g.edgeTo[e]!]!;
    return lambda === 0 || !Number.isFinite(d) ? 0 : lambda * d;
  };
}

export function costOfPath(
  g: RoutingGraph, path: ArrayLike<number>, pen: TurnPenalties, skipFirst: boolean, cost: Float64Array = g.t0,
): number {
  let c = skipFirst ? 0 : cost[path[0]!]!;
  for (let k = 1; k < path.length; k++) {
    const from = path[k - 1]!;
    const to = path[k]!;
    let turn = -1;
    for (let s = g.succStart[from]!; s < g.succStart[from + 1]!; s++) if (g.succEdge[s] === to) turn = g.succTurn[s]!;
    if (turn < 0) throw new Error(`thiếu movement ${from}→${to}`);
    c += pen[TURNS[turn]!] + cost[to]!;
  }
  return c;
}

export function expectValidPath(
  g: RoutingGraph, res: { found: boolean; cost: number; path: ArrayLike<number> }, src: RefSource, dst: number,
  pen: TurnPenalties, cost: Float64Array = g.t0,
): void {
  if (!res.found) return;
  if (src.kind === 'node' && src.node === dst) {
    expect(res.path.length).toBe(0);
    expect(res.cost).toBe(0);
    return;
  }
  expect(res.path.length).toBeGreaterThan(0);
  if (src.kind === 'node') expect(g.edgeFrom[res.path[0]!]).toBe(src.node);
  else expect(res.path[0]).toBe(src.edge);
  for (let k = 1; k < res.path.length; k++) {
    const from = res.path[k - 1]!;
    const to = res.path[k]!;
    let ok = false;
    for (let s = g.succStart[from]!; s < g.succStart[from + 1]!; s++) if (g.succEdge[s] === to) ok = true;
    expect(ok, `thiếu movement ${from}→${to}`).toBe(true);
  }
  expect(g.edgeTo[res.path[res.path.length - 1]!]).toBe(dst);
  const again = costOfPath(g, res.path, pen, src.kind === 'edge', cost);
  expect(Math.abs(again - res.cost)).toBeLessThanOrEqual((1e-9 + 1e-12) * Math.max(1, Math.abs(res.cost)));
}
