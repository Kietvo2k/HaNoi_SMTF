import { haversineM, type NetworkData, type Turn } from '@smtf/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import { expectValidPath, TURNS } from '../testing/astar-kit.ts';
import { dijkstraEdgeRef, type RefGraph, type RefSource } from '../testing/route-ref.ts';
import { astar, makeGeoHeuristic } from './astar.ts';
import { buildRoutingGraph, type TurnPenalties } from './graph.ts';

describe('A* theo thuộc tính — hình học và mạng thật', () => {
  it('đồ thị hình học ngẫu nhiên với heuristic chim bay thật khớp Dijkstra (sai số tương đối 1e-9, 200 lần)', async () => {
    const geoArb = fc.record({
      n: fc.integer({ min: 2, max: 8 }),
      edges: fc.array(fc.record({
        a: fc.integer({ min: 0, max: 7 }), b: fc.integer({ min: 0, max: 7 }),
        u: fc.double({ min: 0, max: 0.5, noNaN: true }),
        speed: fc.double({ min: 10, max: 50, noNaN: true }),
        x: fc.double({ min: 0, max: 2, noNaN: true }),
      }), { minLength: 1, maxLength: 18 }),
      turns: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 1, maxLength: 324 }),
      keep: fc.array(fc.integer({ min: 0, max: 99 }), { minLength: 1, maxLength: 324 }),
    });
    let reachable = 0;
    await fc.assert(fc.property(geoArb, fc.nat(7), fc.nat(7), (spec, s, d) => {
      const kept = spec.edges
        .map((e) => ({ ...e, a: e.a % spec.n, b: e.b % spec.n }))
        .filter((e) => e.a !== e.b);
      if (kept.length === 0) return true;
      const coord = (i: number): [number, number] => [105.84 + ((i * 37) % 100) * 0.0001, 21.02 + ((i * 61) % 100) * 0.0001];
      const nodes = Array.from({ length: spec.n }, (_, i) => ({
        id: `n${i}`, osmId: i + 1, lon: coord(i)[0], lat: coord(i)[1], signal: false, boundary: false,
      }));
      const netEdges = kept.map((e, i) => {
        const chord = haversineM(coord(e.a), coord(e.b));
        const lengthM = chord * (1 + e.u) + 0.01;
        return {
          id: `e${i}`, from: `n${e.a}`, to: `n${e.b}`, osmWayId: i + 1, name: 'Thử', highway: 'tertiary',
          lanes: 1, speedKmh: e.speed, lengthM, coords: [coord(e.a), coord(e.b)],
        };
      });
      const movements: NetworkData['movements'] = [];
      let k = 0;
      for (let i = 0; i < kept.length; i++) {
        for (let j = 0; j < kept.length; j++) {
          if (kept[i]!.b !== kept[j]!.a) continue;
          const keep = spec.keep[k % spec.keep.length]!;
          const turn = TURNS[spec.turns[k % spec.turns.length]!]! as Turn;
          k++;
          if (keep < 92) movements.push({ id: `m${movements.length}`, node: `n${kept[i]!.b}`, fromEdge: `e${i}`, toEdge: `e${j}`, turn });
        }
      }
      const net: NetworkData = { version: 1, area: 'thu', bbox: [105.83, 21.01, 105.86, 21.04], nodes, edges: netEdges, movements, phases: [] };
      const g = buildRoutingGraph(net);
      const edgeCost = new Float64Array(g.edgeCount);
      for (let e = 0; e < g.edgeCount; e++) edgeCost[e] = g.t0[e]! * (1 + 0.15 * kept[e]!.x ** 4);
      const pen: TurnPenalties = { straight: 0, right: 2, left: 5, uturn: 30 };
      const src: RefSource = { kind: 'node', node: s % g.nodeCount };
      const dst = d % g.nodeCount;
      const a = astar(g, src, dst, { edgeCost, turnPenalty: pen, heuristic: makeGeoHeuristic(g, dst) });
      const idx = new Map(netEdges.map((e, i) => [e.id, i]));
      const ref: RefGraph = {
        nodeCount: g.nodeCount,
        edges: kept.map((e, i) => ({ a: e.a, b: e.b, t: edgeCost[i]! })),
        moves: movements.map((m) => ({ from: idx.get(m.fromEdge)!, to: idx.get(m.toEdge)!, turn: m.turn })),
        pen,
      };
      const r = dijkstraEdgeRef(ref, src, dst);
      expect(a.found).toBe(r.found);
      if (r.found) {
        reachable++;
        expect(Math.abs(a.cost - r.cost)).toBeLessThanOrEqual((1e-9 + 1e-12) * Math.max(1, Math.abs(r.cost)));
        expectValidPath(g, a, src, dst, pen, edgeCost);
      }
      return true;
    }), { numRuns: 200 });
    expect(reachable).toBeGreaterThan(0);
  });

  it('mạng Hồ Gươm thật: A* khớp Dijkstra với t₀ thuần, kể cả khi đóng một số cạnh', () => {
    const net = networkJson as unknown as NetworkData;
    const g = buildRoutingGraph(net);
    const pen: TurnPenalties = { straight: 0, right: 2, left: 5, uturn: 30 };
    const idx = new Map(net.edges.map((e, i) => [e.id, i]));
    const ref: RefGraph = {
      nodeCount: g.nodeCount,
      edges: net.edges.map((e, i) => ({ a: g.edgeFrom[i]!, b: g.edgeTo[i]!, t: g.t0[i]! })),
      moves: net.movements.map((m) => ({ from: idx.get(m.fromEdge)!, to: idx.get(m.toEdge)!, turn: m.turn })),
      pen,
    };
    const boundary = new Set(net.nodes.filter((n) => n.boundary).map((n) => n.id));
    const entries = net.edges.filter((e) => boundary.has(e.from) && !boundary.has(e.to)).slice(0, 3);
    const exits = net.edges.filter((e) => !boundary.has(e.from) && boundary.has(e.to)).slice(0, 3);
    const closed = new Uint8Array(g.edgeCount);
    for (let e = 0; e < g.edgeCount; e += 11) closed[e] = 1;
    for (const enter of entries) {
      for (const exit of exits) {
        const src: RefSource = { kind: 'edge', edge: idx.get(enter.id)! };
        const dstNode = g.edgeTo[idx.get(exit.id)!]!;
        for (const useClosed of [undefined, Array.from(closed, (x) => x === 1)]) {
          const a = astar(g, src, dstNode, {
            edgeCost: g.t0, turnPenalty: pen, heuristic: makeGeoHeuristic(g, dstNode),
            ...(useClosed ? { closedEdges: closed } : {}),
          });
          const r = dijkstraEdgeRef(ref, src, dstNode, useClosed);
          expect(a.found).toBe(r.found);
          if (r.found) {
            expect(Math.abs(a.cost - r.cost)).toBeLessThanOrEqual((1e-9 + 1e-12) * Math.max(1, Math.abs(r.cost)));
            expectValidPath(g, a, src, dstNode, pen);
          }
        }
      }
    }
  });
});
