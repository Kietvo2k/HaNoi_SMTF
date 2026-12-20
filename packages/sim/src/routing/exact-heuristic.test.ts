import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildInt, expectValidPath, intSpecArb, type IntSpec } from '../testing/astar-kit.ts';
import { bruteForceTopCosts, dijkstraEdgeRef, type RefGraph, type RefMove, type RefSource } from '../testing/route-ref.ts';
import { astar, pathCost } from './astar.ts';
import { createExactHeuristic } from './exact-heuristic.ts';
import type { RoutingGraph } from './graph.ts';
import { yenKShortest } from './yen.ts';

// Biến thể ngẫu nhiên xác định từ spec: edgeCost khác t₀, tập cạnh đóng và tập movement bị cấm.
interface Variant {
  edgeCost: Float64Array;
  closed: Uint8Array;
  closedBool: boolean[];
  banned: Set<number>;
  ref: RefGraph;
}

function variantOf(spec: IntSpec, pick: number, g: RoutingGraph, ref: RefGraph): Variant {
  const E = g.edgeCount;
  const edgeCost = new Float64Array(E);
  for (let e = 0; e < E; e++) {
    const add = 1 + (spec.keep[(e * 5 + pick) % spec.keep.length]! % 17);
    edgeCost[e] = g.t0[e]! + add;
  }
  const closed = new Uint8Array(E);
  for (let e = 0; e < E; e++) {
    const a = spec.turns[(e * 7 + pick) % spec.turns.length]!;
    const b = spec.keep[(e * 3 + pick) % spec.keep.length]!;
    if ((a + b) % 9 === 0) closed[e] = 1;
  }
  const banned = new Set<number>();
  const moves: RefMove[] = [];
  for (let k = 0; k < ref.moves.length; k++) {
    const m = ref.moves[k]!;
    const a = spec.keep[(k * 11 + pick) % spec.keep.length]!;
    const b = spec.turns[(k + pick) % spec.turns.length]!;
    if ((a + b) % 8 === 0) banned.add(m.from * E + m.to);
    else moves.push(m);
  }
  return {
    edgeCost, closed, closedBool: Array.from(closed, (x) => x === 1), banned,
    ref: { ...ref, edges: ref.edges.map((e, i) => ({ ...e, t: edgeCost[i]! })), moves },
  };
}

function expectRespectsVariant(
  g: RoutingGraph, path: ArrayLike<number>, v: Variant, src: RefSource,
): void {
  for (let k = 0; k < path.length; k++) {
    if (k === 0 && src.kind === 'edge') continue; // cạnh nguồn đang chạy được phép đã đóng
    expect(v.closed[path[k]!], `đường đi qua cạnh đóng ${path[k]}`).toBe(0);
  }
  for (let k = 1; k < path.length; k++) {
    expect(v.banned.has(path[k - 1]! * g.edgeCount + path[k]!), `vi phạm cấm chuyển động ${path[k - 1]}→${path[k]}`).toBe(false);
  }
}

const dagSpecArb = intSpecArb.map((s) => {
  const n = 2 + (s.n % 5);
  return {
    ...s, n,
    edges: s.edges.slice(0, 8).map((e) => ({
      a: Math.min(e.a % n, e.b % n), b: Math.max(e.a % n, e.b % n), t: e.t,
    })),
  };
});

describe('heuristic chính xác theo thuộc tính (fast-check)', () => {
  it('A* + exact khớp Dijkstra theo cạnh với cạnh đóng, cấm chuyển động, edgeCost khác t₀ — nguồn nút (300 lần)', async () => {
    let reachable = 0;
    let total = 0;
    await fc.assert(fc.property(intSpecArb, fc.nat(9), fc.nat(9), fc.nat(97), (spec, s, d, pick) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, ref, pen } = built;
      const v = variantOf(spec, pick, g, ref);
      const src: RefSource = { kind: 'node', node: s % g.nodeCount };
      const dst = d % g.nodeCount;
      const exact = createExactHeuristic(g, v.edgeCost, pen, v.closed)(dst);
      const a = astar(g, src, dst, {
        edgeCost: v.edgeCost, turnPenalty: pen, closedEdges: v.closed, bannedMoves: v.banned, heuristic: exact,
      });
      const r = dijkstraEdgeRef(v.ref, src, dst, v.closedBool);
      total++;
      expect(a.found).toBe(r.found);
      if (r.found) {
        reachable++;
        expect(a.cost).toBe(r.cost);
        expect(a.reason).toBeUndefined();
        expectValidPath(g, a, src, dst, pen, v.edgeCost);
        expectRespectsVariant(g, a.path, v, src);
        expect(pathCost(g, a.path, { edgeCost: v.edgeCost, turnPenalty: pen })).toBeCloseTo(a.cost, 9);
      } else {
        expect(a.path).toHaveLength(0);
        expect(a.reason).toBe('unreachable');
      }
      return true;
    }), { numRuns: 300 });
    expect(reachable / total).toBeGreaterThan(0.2);
  });

  it('A* + exact khớp Dijkstra — nguồn cạnh, cạnh nguồn được phép đóng (250 lần)', async () => {
    let reachable = 0;
    let total = 0;
    await fc.assert(fc.property(intSpecArb, fc.nat(24), fc.nat(9), fc.nat(97), (spec, e0, pick, dstPick) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, ref, pen } = built;
      const v = variantOf(spec, pick, g, ref);
      const src: RefSource = { kind: 'edge', edge: e0 % g.edgeCount };
      const dst = dstPick % g.nodeCount;
      const exact = createExactHeuristic(g, v.edgeCost, pen, v.closed)(dst);
      const a = astar(g, src, dst, {
        edgeCost: v.edgeCost, turnPenalty: pen, closedEdges: v.closed, bannedMoves: v.banned, heuristic: exact,
      });
      const r = dijkstraEdgeRef(v.ref, src, dst, v.closedBool);
      total++;
      expect(a.found).toBe(r.found);
      if (r.found) {
        reachable++;
        expect(a.cost).toBe(r.cost);
        expectValidPath(g, a, src, dst, pen, v.edgeCost);
        expectRespectsVariant(g, a.path, v, src);
      } else {
        expect(a.reason).toBe('unreachable');
      }
      return true;
    }), { numRuns: 250 });
    expect(reachable / total).toBeGreaterThan(0.2);
  });

  // Trên DAG, mọi đường đơn theo cạnh cũng đơn theo nút nên Yen (cấm nút gốc ở bước nhánh)
  // phải khớp vét cạn cả độ dài lẫn chi phí; edgeCost khác t₀ và có cạnh đóng.
  it('Yen + exact khớp bruteForceTopCosts đầy đủ (độ dài + chi phí) trên DAG — nguồn nút (200 lần)', async () => {
    let reachable = 0;
    await fc.assert(fc.property(dagSpecArb, fc.nat(4), fc.nat(4), fc.nat(97), (spec, s, d, pick) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, ref, pen } = built;
      const v = variantOf(spec, pick, g, ref);
      const src: RefSource = { kind: 'node', node: s % g.nodeCount };
      const dst = d % g.nodeCount;
      const exact = createExactHeuristic(g, v.edgeCost, pen, v.closed)(dst);
      const got = yenKShortest(g, src, dst, 3, {
        edgeCost: v.edgeCost, turnPenalty: pen, closedEdges: v.closed, bannedMoves: v.banned, heuristic: exact,
      });
      const brute = bruteForceTopCosts(v.ref, src, dst, 3, v.closedBool);
      expect(got.map((p) => p.cost)).toEqual(brute);
      if (got.length > 0) reachable++;
      const keys = new Set<string>();
      for (const p of got) {
        expectValidPath(g, { found: true, cost: p.cost, path: p.path }, src, dst, pen, v.edgeCost);
        expectRespectsVariant(g, p.path, v, src);
        const key = Array.from(p.path).join(',');
        expect(keys.has(key)).toBe(false);
        keys.add(key);
      }
      for (let i = 1; i < got.length; i++) expect(got[i]!.cost).toBeGreaterThanOrEqual(got[i - 1]!.cost);
      return true;
    }), { numRuns: 200 });
    expect(reachable).toBeGreaterThan(0);
  });

  it('Yen + exact khớp bruteForceTopCosts đầy đủ trên DAG — nguồn cạnh (150 lần)', async () => {
    let reachable = 0;
    await fc.assert(fc.property(dagSpecArb, fc.nat(7), fc.nat(4), fc.nat(97), (spec, e0, d, pick) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, ref, pen } = built;
      const v = variantOf(spec, pick, g, ref);
      const src: RefSource = { kind: 'edge', edge: e0 % g.edgeCount };
      const dst = d % g.nodeCount;
      const exact = createExactHeuristic(g, v.edgeCost, pen, v.closed)(dst);
      const got = yenKShortest(g, src, dst, 3, {
        edgeCost: v.edgeCost, turnPenalty: pen, closedEdges: v.closed, bannedMoves: v.banned, heuristic: exact,
      });
      const brute = bruteForceTopCosts(v.ref, src, dst, 3, v.closedBool);
      expect(got.map((p) => p.cost)).toEqual(brute);
      if (got.length > 0) reachable++;
      for (const p of got) {
        expectValidPath(g, { found: true, cost: p.cost, path: p.path }, src, dst, pen, v.edgeCost);
        expectRespectsVariant(g, p.path, v, src);
      }
      return true;
    }), { numRuns: 150 });
    expect(reachable).toBeGreaterThan(0);
  });
});
