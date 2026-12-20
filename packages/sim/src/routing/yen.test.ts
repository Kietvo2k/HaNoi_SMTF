import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildInt, expectValidPath, intSpecArb, makeGraph } from '../testing/astar-kit.ts';
import { bruteForceTopCosts, type RefSource } from '../testing/route-ref.ts';
import { astar } from './astar.ts';
import type { TurnPenalties } from './graph.ts';
import { yenKShortest } from './yen.ts';

const PEN: TurnPenalties = { straight: 0, right: 2, left: 5, uturn: 30 };

// Đồ thị Y (ref mục 5): S=0, A=1, B=2, C=3, D=4, T=5.
const Y = makeGraph(6, [
  { a: 0, b: 1, t: 3 }, { a: 0, b: 2, t: 4 }, { a: 1, b: 3, t: 2 }, { a: 1, b: 4, t: 5 },
  { a: 2, b: 3, t: 3 }, { a: 3, b: 4, t: 2 }, { a: 3, b: 5, t: 6 }, { a: 4, b: 5, t: 3 },
], [
  { from: 0, to: 2, turn: 'straight' }, { from: 0, to: 3, turn: 'right' }, { from: 1, to: 4, turn: 'straight' },
  { from: 2, to: 5, turn: 'left' }, { from: 2, to: 6, turn: 'straight' }, { from: 3, to: 7, turn: 'straight' },
  { from: 4, to: 5, turn: 'left' }, { from: 4, to: 6, turn: 'straight' }, { from: 5, to: 7, turn: 'right' },
]);
const opts = { edgeCost: Y.t0, turnPenalty: PEN };

describe('Yen k=3 trên đồ thị cạnh — đồ thị Y (ref mục 5)', () => {
  it('trả đúng 3 đường [e1,e3,e7]=11, [e1,e4,e8]=13, [e2,e5,e7]=13', () => {
    const r = yenKShortest(Y, { kind: 'node', node: 0 }, 5, 3, opts);
    expect(r.map((p) => Array.from(p.path))).toEqual([[0, 2, 6], [0, 3, 7], [1, 4, 6]]);
    expect(r.map((p) => p.cost)).toEqual([11, 13, 13]);
  });

  it('bắt lỗi thiếu bước "ảo": đường thứ ba phải qua e2, không phải [e1,e3,e6,e8]=17', () => {
    const r = yenKShortest(Y, { kind: 'node', node: 0 }, 5, 3, opts);
    expect(r).toHaveLength(3);
    expect(r[2]!.cost).toBe(13);
    expect(r.some((p) => Array.from(p.path).join(',') === '0,2,5,7')).toBe(false);
  });

  it('đường đầu khớp A*; k=1 chỉ một đường; k lớn trả tối đa số đường tồn tại, chi phí không giảm', () => {
    const a = astar(Y, { kind: 'node', node: 0 }, 5, opts);
    const one = yenKShortest(Y, { kind: 'node', node: 0 }, 5, 1, opts);
    expect(one).toHaveLength(1);
    expect(one[0]!.cost).toBe(a.cost);
    const many = yenKShortest(Y, { kind: 'node', node: 0 }, 5, 10, opts);
    expect(many.length).toBeGreaterThanOrEqual(3);
    expect(many.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < many.length; i++) expect(many[i]!.cost).toBeGreaterThanOrEqual(many[i - 1]!.cost);
    const keys = many.map((p) => Array.from(p.path).join(','));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('nguồn cạnh: mọi đường bắt đầu bằng e0, chi phí bỏ t(e0)', () => {
    const r = yenKShortest(Y, { kind: 'edge', edge: 0 }, 5, 3, opts);
    expect(r.map((p) => Array.from(p.path))).toEqual([[0, 2, 6], [0, 3, 7], [0, 2, 5, 7]]);
    expect(r.map((p) => p.cost)).toEqual([8, 10, 14]);
    for (const p of r) expect(p.path[0]).toBe(0);
  });

  it('không tới được trả mảng rỗng; nguồn nút = đích trả đường rỗng; k sai ném lỗi', () => {
    expect(yenKShortest(Y, { kind: 'node', node: 5 }, 5, 3, opts)).toEqual([{ path: Int32Array.from([]), cost: 0 }]);
    const noPath = makeGraph(3, [{ a: 0, b: 1, t: 1 }], []);
    expect(yenKShortest(noPath, { kind: 'node', node: 0 }, 2, 3, { edgeCost: noPath.t0, turnPenalty: PEN })).toEqual([]);
    expect(() => yenKShortest(Y, { kind: 'node', node: 0 }, 5, 0, opts)).toThrow('Yen');
  });

  it('cạnh bị đóng: không đường nào đi qua cạnh đó', () => {
    const closed = new Uint8Array(Y.edgeCount);
    closed[6] = 1; // e7 C→T
    const r = yenKShortest(Y, { kind: 'node', node: 0 }, 5, 3, { ...opts, closedEdges: closed });
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) expect(Array.from(p.path)).not.toContain(6);
  });

  it('đường nhánh 2, 3 đơn theo nút; mọi đường hợp lệ', () => {
    const r = yenKShortest(Y, { kind: 'node', node: 0 }, 5, 3, opts);
    for (const p of r) expectValidPath(Y, { found: true, cost: p.cost, path: p.path }, { kind: 'node', node: 0 }, 5, PEN);
    for (const p of r.slice(1)) {
      const nodes = [Y.edgeFrom[p.path[0]!]!, ...Array.from(p.path, (e) => Y.edgeTo[e]!)];
      expect(new Set(nodes).size).toBe(nodes.length);
    }
  });
});

describe('Yen theo thuộc tính (fast-check)', () => {
  const smallArb = intSpecArb.map((s) => ({
    ...s, n: 2 + (s.n % 4), edges: s.edges.slice(0, 8), turns: s.turns.map((t) => t % 3),
  }));

  it('top-3 so vét cạn trên đồ thị nhỏ: độ dài có cận dưới, mọi chi phí ≥ vét cạn, đường đầu đúng (200 lần)', async () => {
    let reachable = 0;
    await fc.assert(fc.property(smallArb, fc.nat(5), fc.nat(5), (spec, s, d) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, ref, pen } = built;
      const src: RefSource = { kind: 'node', node: s % g.nodeCount };
      const dst = d % g.nodeCount;
      const o = { edgeCost: g.t0, turnPenalty: pen };
      const r = yenKShortest(g, src, dst, 3, o);
      expect(r.length).toBeLessThanOrEqual(3);
      if (r.length === 0) return true;
      reachable++;
      const costs = r.map((p) => p.cost);
      for (let i = 1; i < costs.length; i++) expect(costs[i]!).toBeGreaterThanOrEqual(costs[i - 1]!);
      const keys = r.map((p) => Array.from(p.path).join(','));
      expect(new Set(keys).size).toBe(keys.length);
      expect(r[0]!.cost).toBe(astar(g, src, dst, o).cost);
      for (const p of r) expectValidPath(g, { found: true, cost: p.cost, path: p.path }, src, dst, pen);
      const brute = bruteForceTopCosts(ref, src, dst, 3);
      expect(brute.length).toBeGreaterThan(0);
      // Yen cấm nút gốc ở bước nhánh (đường nhánh đơn theo nút) trong khi vét cạn liệt kê
      // mọi đường đơn theo cạnh, kể cả đường quay lại nút đã qua. Vì vậy Yen có thể trả ÍT hơn
      // vét cạn và bỏ qua một đường rẻ hơn có quay lại nút, nên chỉ khẳng định bất biến trội:
      // độ dài không vượt vét cạn, đủ cận dưới bằng số đường đơn theo nút (tối thiểu 1),
      // đường đầu khớp, và chi phí thứ i không rẻ hơn vét cạn thứ i.
      const simple = bruteForceTopCosts(ref, src, dst, 3, undefined, true);
      expect(costs.length).toBeLessThanOrEqual(brute.length);
      expect(costs.length).toBeGreaterThanOrEqual(Math.min(3, Math.max(1, simple.length)));
      expect(costs[0]).toBe(brute[0]);
      for (let i = 0; i < costs.length; i++) expect(costs[i]!).toBeGreaterThanOrEqual(brute[i]!);
      return true;
    }), { numRuns: 200 });
    expect(reachable).toBeGreaterThan(0);
  });

  it('nguồn cạnh: đường luôn bắt đầu bằng cạnh nguồn (100 lần)', async () => {
    await fc.assert(fc.property(smallArb, fc.nat(5), fc.nat(5), fc.nat(7), (spec, s, d, e) => {
      const built = buildInt(spec);
      if (!built) return true;
      const { g, pen } = built;
      const edge = e % g.edgeCount;
      const dst = d % g.nodeCount;
      const o = { edgeCost: g.t0, turnPenalty: pen };
      const r = yenKShortest(g, { kind: 'edge', edge }, dst, 3, o);
      expect(r.length).toBeLessThanOrEqual(3);
      for (const p of r) {
        expect(p.path[0]).toBe(edge);
        expectValidPath(g, { found: true, cost: p.cost, path: p.path }, { kind: 'edge', edge }, dst, pen);
      }
      void s;
      return true;
    }), { numRuns: 100 });
  });
});
