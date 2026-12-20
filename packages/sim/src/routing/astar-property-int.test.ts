import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildInt, costOfPath, expectValidPath, intSpecArb, lowerBound, makeGraph, TURNS } from '../testing/astar-kit.ts';
import { dijkstraEdgeRef, bruteForceBest, type RefGraph, type RefSource } from '../testing/route-ref.ts';
import { astar, pathCost } from './astar.ts';

describe('A* theo thuộc tính — đồ thị số nguyên (fast-check)', () => {
  it('khớp Dijkstra theo cạnh trên đồ thị ngẫu nhiên số nguyên, 500 lần; tỉ lệ tới được > 0,4', async () => {
    let reachable = 0;
    let total = 0;
    await fc.assert(fc.property(intSpecArb, fc.nat(9), fc.nat(9), fc.constantFrom(0, 0.5, 1), (spec, s, d, lambda) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, ref, pen } = built;
      const src: RefSource = { kind: 'node', node: s % g.nodeCount };
      const dst = d % g.nodeCount;
      const a = astar(g, src, dst, { edgeCost: g.t0, turnPenalty: pen, heuristic: lowerBound(g, dst, lambda) });
      const r = dijkstraEdgeRef(ref, src, dst);
      total++;
      expect(a.found).toBe(r.found);
      if (r.found) {
        reachable++;
        expect(a.cost).toBe(r.cost);
        expect(a.reason).toBeUndefined();
        expectValidPath(g, a, src, dst, pen);
        expect(pathCost(g, a.path, { edgeCost: g.t0, turnPenalty: pen })).toBeCloseTo(a.cost, 9);
      } else {
        expect(a.path).toHaveLength(0);
        expect(a.reason).toBe('unreachable');
      }
      return true;
    }), { numRuns: 500 });
    expect(reachable / total).toBeGreaterThan(0.4);
  });

  it('nguồn cạnh: g(e₀) = 0, khớp Dijkstra và đường luôn bắt đầu bằng e₀ (200 lần)', async () => {
    let reachable = 0;
    await fc.assert(fc.property(intSpecArb, fc.nat(9), fc.nat(9), fc.nat(24), fc.constantFrom(0, 1), (spec, s, d, e0, lambda) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, ref, pen } = built;
      const src: RefSource = { kind: 'edge', edge: e0 % g.edgeCount };
      const dst = d % g.nodeCount;
      const a = astar(g, src, dst, { edgeCost: g.t0, turnPenalty: pen, heuristic: lowerBound(g, dst, lambda) });
      const r = dijkstraEdgeRef(ref, src, dst);
      expect(a.found).toBe(r.found);
      if (r.found) {
        reachable++;
        expect(a.cost).toBe(r.cost);
        expectValidPath(g, a, src, dst, pen);
      }
      expect(s % 2).toBeLessThan(2);
      return true;
    }), { numRuns: 200 });
    expect(reachable).toBeGreaterThan(0);
  });

  it('bộ sinh số nguyên có phạt rẽ khác 0 và có cặp cạnh vào cùng nút; heuristic đột biến λ = 2 phải làm hỏng thuộc tính', async () => {
    const runWith = async (lambda: number, seed: number): Promise<void> => {
      await fc.assert(fc.property(intSpecArb, fc.nat(9), fc.nat(9), (spec, s, d) => {
        const built = buildInt(spec);
        if (!built) return true;
        const { g, ref, pen } = built;
        const src: RefSource = { kind: 'node', node: s % g.nodeCount };
        const dst = d % g.nodeCount;
        const a = astar(g, src, dst, { edgeCost: g.t0, turnPenalty: pen, heuristic: lowerBound(g, dst, lambda) });
        const r = dijkstraEdgeRef(ref, src, dst);
        expect(a.found).toBe(r.found);
        if (r.found) expect(a.cost).toBe(r.cost);
        return true;
      }), { numRuns: 300, seed });
    };
    await expect(runWith(2, 12345)).rejects.toThrow();
  });

  it('tăng chi phí không làm đường tối ưu rẻ đi; cấm cạnh/movement luôn được tôn trọng (200 lần)', async () => {
    await fc.assert(fc.property(intSpecArb, fc.nat(9), fc.nat(9), fc.integer({ min: 1, max: 30 }), fc.nat(24), (spec, s, d, delta, pick) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, ref, pen } = built;
      const src: RefSource = { kind: 'node', node: s % g.nodeCount };
      const dst = d % g.nodeCount;
      const baseOpts = { edgeCost: g.t0, turnPenalty: pen };
      const a = astar(g, src, dst, baseOpts);
      const e = pick % g.edgeCount;
      const t2 = Float64Array.from(g.t0);
      t2[e] = t2[e]! + delta;
      const b = astar(g, src, dst, { ...baseOpts, edgeCost: t2 });
      if (a.found) {
        if (b.found) expect(b.cost).toBeGreaterThanOrEqual(a.cost);
      } else {
        expect(b.found).toBe(false);
      }
      // So với Dijkstra trên đồ thị nhỏ, có cấm cạnh và movement ngẫu nhiên.
      const closed = new Uint8Array(g.edgeCount);
      const banned = new Set<number>();
      for (let k = 0; k < g.edgeCount; k++) if ((k + pick) % 7 === 0) closed[k] = 1;
      const moves: RefGraph['moves'] = [];
      for (let k = 0; k < g.edgeCount; k++) {
        for (let q = g.succStart[k]!; q < g.succStart[k + 1]!; q++) {
          const to = g.succEdge[q]!;
          if ((to + delta) % 5 === 0) banned.add(k * g.edgeCount + to);
          else moves.push({ from: k, to, turn: TURNS[g.succTurn[q]!]! });
        }
      }
      const c = astar(g, src, dst, { ...baseOpts, closedEdges: closed, bannedMoves: banned });
      const r = dijkstraEdgeRef({ ...ref, moves }, src, dst, Array.from(closed, (x) => x === 1));
      expect(c.found).toBe(r.found);
      if (r.found) {
        expect(c.cost).toBe(r.cost);
        expect(Array.from(c.path).some((x) => closed[x] === 1)).toBe(false);
        for (let k = 1; k < c.path.length; k++) expect(banned.has(c.path[k - 1]! * g.edgeCount + c.path[k]!)).toBe(false);
      }
      return true;
    }), { numRuns: 200 });
  });

  it('bộ tham chiếu vét cạn khớp Dijkstra trên đồ thị nhỏ — kiểm chính bộ tham chiếu', () => {
    const edges = [{ a: 0, b: 1, t: 3 }, { a: 0, b: 2, t: 4 }, { a: 1, b: 3, t: 2 }, { a: 2, b: 3, t: 3 }, { a: 1, b: 2, t: 1 }];
    const moves = [
      { from: 0, to: 2, turn: 'straight' as const }, { from: 0, to: 4, turn: 'right' as const },
      { from: 1, to: 3, turn: 'straight' as const }, { from: 2, to: 3, turn: 'straight' as const },
      { from: 4, to: 3, turn: 'left' as const },
    ];
    const ref: RefGraph = { nodeCount: 4, edges, moves, pen: { straight: 0, right: 2, left: 5, uturn: 30 } };
    const d = dijkstraEdgeRef(ref, { kind: 'node', node: 0 }, 3);
    const b = bruteForceBest(ref, { kind: 'node', node: 0 }, 3);
    expect(b.cost).toBe(d.cost);
    expect(d.cost).toBe(5); // e0 (3) + thẳng 0 + e2 (2)
    expect(makeGraph(4, edges, moves).edgeCount).toBe(5);
    expect(costOfPath(makeGraph(4, edges, moves), d.path, ref.pen, false)).toBe(d.cost);
  });
});
