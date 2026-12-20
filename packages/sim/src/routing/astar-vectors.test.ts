import { describe, expect, it } from 'vitest';
import { astar, makeGeoHeuristic, pathCost, type AstarOptions } from './astar.ts';
import { DEFAULT_TURN_PENALTIES, type RoutingGraph, type TurnPenalties } from './graph.ts';
import type { Turn } from '@smtf/shared';

const NAMES: Record<Turn, number> = { straight: 0, right: 1, left: 2, uturn: 3 };

/** Dựng RoutingGraph tay từ danh sách cạnh {a, b, t} và movement {from, to, turn}. */
export function fixtureGraph(nodeCount: number, edges: Array<[number, number, number]>, moves: Array<[number, number, Turn]>): RoutingGraph {
  const E = edges.length;
  const edgeFrom = Int32Array.from(edges, (e) => e[0]);
  const edgeTo = Int32Array.from(edges, (e) => e[1]);
  const t = Float64Array.from(edges, (e) => e[2]);
  const succStart = new Int32Array(E + 1);
  const succEdge = new Int32Array(moves.length);
  const succTurn = new Uint8Array(moves.length);
  const succMove = new Int32Array(moves.length);
  moves.forEach((m, k) => {
    succStart[m[0] + 1] = succStart[m[0] + 1]! + 1;
    succEdge[k] = m[1];
    succTurn[k] = NAMES[m[2]];
    succMove[k] = k;
  });
  for (let e = 0; e < E; e++) succStart[e + 1] = succStart[e + 1]! + succStart[e]!;
  const cursor = succStart.slice(0, E);
  for (let k = 0; k < moves.length; k++) {
    const from = moves[k]![0];
    const at = cursor[from]!;
    cursor[from] = at + 1;
    succEdge[at] = moves[k]![1];
    succTurn[at] = NAMES[moves[k]![2]];
    succMove[at] = k;
  }
  const nodeOutStart = new Int32Array(nodeCount + 1);
  for (const [a] of edges) nodeOutStart[a + 1] = nodeOutStart[a + 1]! + 1;
  for (let n = 0; n < nodeCount; n++) nodeOutStart[n + 1] = nodeOutStart[n + 1]! + nodeOutStart[n]!;
  const nodeCursor = nodeOutStart.slice(0, nodeCount);
  const nodeOutEdge = new Int32Array(E);
  for (let e = 0; e < E; e++) {
    nodeOutEdge[nodeCursor[edgeFrom[e]!]!] = e;
    nodeCursor[edgeFrom[e]!] = nodeCursor[edgeFrom[e]!]! + 1;
  }
  return {
    nodeCount, edgeCount: E, edgeId: edges.map((_, i) => `e${i + 1}`), edgeFrom, edgeTo, lengthM: new Float64Array(E),
    t0: t, capacityPcu: new Float64Array(E).fill(100), vMaxMps: 1, nodeLonLat: new Float64Array(nodeCount * 2),
    nodeOutStart, nodeOutEdge, succStart, succEdge, succTurn, succMove,
  };
}

// Đồ thị G1 (ref mục 1.5): S=0, A=1, B=2, C=3, T=4.
const G1 = fixtureGraph(5, [
  [0, 1, 10], [0, 2, 12], [1, 4, 10], [2, 4, 12], [1, 3, 4], [3, 4, 7],
], [
  [0, 2, 'left'], [0, 4, 'right'], [1, 3, 'straight'], [4, 5, 'straight'],
]);
const G1_H = [0, 8, 10, 6, 0];
const optsG1 = (edgeCost?: Float64Array, heuristic?: AstarOptions['heuristic']): AstarOptions => ({
  edgeCost: edgeCost ?? G1.t0,
  turnPenalty: DEFAULT_TURN_PENALTIES,
  heuristic: heuristic ?? ((e: number) => G1_H[G1.edgeTo[e]!]!),
});

describe('A* trên đồ thị cạnh — ví dụ tính tay (ref 1.5)', () => {
  it('A1: phạt rẽ làm e1→e5→e6 rẻ hơn e1→e3; thứ tự đóng đúng vết tay', () => {
    const r = astar(G1, { kind: 'node', node: 0 }, 4, optsG1());
    expect(r.found).toBe(true);
    expect(r.cost).toBe(23);
    expect(Array.from(r.path)).toEqual([0, 4, 5]);
    expect(Array.from(r.expanded)).toEqual([0, 4, 1, 5]);
    expect(pathCost(G1, r.path, optsG1())).toBe(23);
  });

  it('với h ≡ 0 (Dijkstra) cùng chi phí 23, thứ tự đóng đổi thành e1,e2,e5,e6', () => {
    const r = astar(G1, { kind: 'node', node: 0 }, 4, optsG1(undefined, () => 0));
    expect(r.cost).toBe(23);
    expect(Array.from(r.path)).toEqual([0, 4, 5]);
    expect(Array.from(r.expanded)).toEqual([0, 1, 4, 5]);
  });

  it('A2: hoà chi phí 24 — phá hoà theo (f, h, chỉ số cạnh) chọn e2,e4', () => {
    const t = Float64Array.of(10, 12, 10, 12, 4, 8); // t(e6) = 8
    const r = astar(G1, { kind: 'node', node: 0 }, 4, optsG1(t));
    expect(r.cost).toBe(24);
    expect(Array.from(r.path)).toEqual([1, 3]);
    expect(Array.from(r.expanded)).toEqual([0, 4, 1, 3]);
  });

  it('A3: bỏ movement e1>e5 rồi bỏ thêm e1>e3, e2>e4 → không tới được', () => {
    const noRight = fixtureGraph(5, [[0, 1, 10], [0, 2, 12], [1, 4, 10], [2, 4, 12], [1, 3, 4], [3, 4, 7]], [
      [0, 2, 'left'], [1, 3, 'straight'], [4, 5, 'straight'],
    ]);
    const r = astar(noRight, { kind: 'node', node: 0 }, 4, { edgeCost: noRight.t0, turnPenalty: DEFAULT_TURN_PENALTIES });
    expect(r.found).toBe(true);
    expect(r.cost).toBe(24);
    expect(Array.from(r.path)).toEqual([1, 3]);
    const none = fixtureGraph(5, [[0, 1, 10], [0, 2, 12], [1, 4, 10], [2, 4, 12], [1, 3, 4], [3, 4, 7]], []);
    const r2 = astar(none, { kind: 'node', node: 0 }, 4, { edgeCost: none.t0, turnPenalty: DEFAULT_TURN_PENALTIES });
    expect(r2).toMatchObject({ found: false, cost: Infinity, reason: 'unreachable' });
    expect(r2.path).toHaveLength(0);
  });

  it('A4: quay đầu tại ngõ cụt đi qua nút X hai lần, phạt quay đầu 30 s', () => {
    const g = fixtureGraph(5, [[0, 1, 10], [1, 2, 5], [2, 1, 5], [1, 3, 10]], [
      [0, 1, 'straight'], [1, 2, 'uturn'], [2, 3, 'right'],
    ]);
    const r = astar(g, { kind: 'node', node: 0 }, 3, { edgeCost: g.t0, turnPenalty: DEFAULT_TURN_PENALTIES });
    expect(r.found).toBe(true);
    expect(r.cost).toBe(62);
    expect(Array.from(r.path)).toEqual([0, 1, 2, 3]);
  });

  it('A5: bẫy nút-based — đường qua r,q,x rẻ hơn p,x vì phạt rẽ trái', () => {
    // p: S→X(10), r: S→W(5), q: W→X(6), x: X→T(10)
    const g = fixtureGraph(5, [[0, 2, 10], [0, 1, 5], [1, 2, 6], [2, 3, 10]], [
      [0, 3, 'left'], [1, 2, 'straight'], [2, 3, 'straight'],
    ]);
    const r = astar(g, { kind: 'node', node: 0 }, 3, { edgeCost: g.t0, turnPenalty: DEFAULT_TURN_PENALTIES });
    expect(r.cost).toBe(21);
    expect(Array.from(r.path)).toEqual([1, 2, 3]);
  });
});

describe('A* trường hợp biên', () => {
  it('nguồn nút bằng đích: tìm thấy, đường rỗng, chi phí 0', () => {
    const r = astar(G1, { kind: 'node', node: 4 }, 4, optsG1());
    expect(r).toMatchObject({ found: true, cost: 0 });
    expect(Array.from(r.path)).toEqual([]);
  });

  it('nguồn cạnh: g(e₀) = 0, đường bắt đầu bằng e₀; to(e₀) = đích thì [e₀], 0', () => {
    const r = astar(G1, { kind: 'edge', edge: 0 }, 4, optsG1());
    expect(r.found).toBe(true);
    expect(Array.from(r.path)).toEqual([0, 4, 5]);
    expect(r.cost).toBe(2 + 4 + 7); // bỏ t(e1)=10, còn phạt phải 2 + t(e5)4 + t(e6)7
    const atDest = astar(G1, { kind: 'edge', edge: 2 }, 4, optsG1());
    expect(atDest).toMatchObject({ found: true, cost: 0 });
    expect(Array.from(atDest.path)).toEqual([2]);
  });

  it('cạnh bị đóng không được đi; nguồn cạnh bị đóng vẫn rời được', () => {
    const closed = new Uint8Array(6);
    closed[4] = 1;
    const r = astar(G1, { kind: 'node', node: 0 }, 4, { ...optsG1(), closedEdges: closed });
    expect(Array.from(r.path)).toEqual([1, 3]);
    expect(r.cost).toBe(24);
    const srcClosed = astar(G1, { kind: 'edge', edge: 0 }, 4, { ...optsG1(), closedEdges: closed });
    expect(srcClosed.found).toBe(true);
  });

  it('cấm chuyển động (bannedMoves) không bao giờ được dùng', () => {
    const banned = new Set([0 * 6 + 4]); // e1 → e5
    const r = astar(G1, { kind: 'node', node: 0 }, 4, { ...optsG1(), bannedMoves: banned });
    expect(Array.from(r.path)).toEqual([1, 3]);
    expect(r.cost).toBe(24);
  });

  it('cấm nút và cấm cạnh đầu (phục vụ Yen)', () => {
    const bannedNodes = new Uint8Array(5);
    bannedNodes[1] = 1; // cấm tới A
    const r = astar(G1, { kind: 'node', node: 0 }, 4, { ...optsG1(), bannedNodes });
    expect(Array.from(r.path)).toEqual([1, 3]);
    const rFirst = astar(G1, { kind: 'node', node: 0 }, 4, { ...optsG1(), bannedFirstEdges: new Set([0]) });
    expect(rFirst.cost).toBe(24);
    expect(Array.from(rFirst.path)).toEqual([1, 3]);
  });

  it('vượt ngân sách mở rộng trả reason = budget, không ném', () => {
    const r = astar(G1, { kind: 'node', node: 0 }, 4, { ...optsG1(), maxExpansions: 1 });
    expect(r).toMatchObject({ found: false, cost: Infinity, reason: 'budget' });
    expect(Array.from(r.expanded)).toEqual([0, 4]);
  });

  it('chi phí âm/NaN hoặc heuristic âm ném lỗi', () => {
    expect(() => astar(G1, { kind: 'node', node: 0 }, 4, optsG1(Float64Array.of(-1, 12, 10, 12, 4, 7)))).toThrow('A*');
    expect(() => astar(G1, { kind: 'node', node: 0 }, 4, optsG1(Float64Array.of(Number.NaN, 12, 10, 12, 4, 7)))).toThrow('A*');
    expect(() => astar(G1, { kind: 'node', node: 0 }, 4, optsG1(undefined, () => -1))).toThrow('A*');
  });

  it('tất định: hai lần gọi cùng đầu vào cho cùng path và expanded', () => {
    const a = astar(G1, { kind: 'node', node: 0 }, 4, optsG1());
    const b = astar(G1, { kind: 'node', node: 0 }, 4, optsG1());
    expect(Array.from(b.path)).toEqual(Array.from(a.path));
    expect(Array.from(b.expanded)).toEqual(Array.from(a.expanded));
  });

  it('phạt rẽ khác nhau đổi đường tối ưu', () => {
    const pen: TurnPenalties = { ...DEFAULT_TURN_PENALTIES, right: 20 };
    const r = astar(G1, { kind: 'node', node: 0 }, 4, { ...optsG1(), turnPenalty: pen });
    expect(r.cost).toBe(24);
    expect(Array.from(r.path)).toEqual([1, 3]);
  });

  it('heuristic khoảng cách chim bay / vận tốc tối đa', () => {
    // 2 nút cách nhau ~111 m theo vĩ độ; vMaxMps = 10 → h ≈ 11,13 s
    const g = fixtureGraph(2, [[0, 1, 10]], []);
    g.nodeLonLat[0] = 105.85;
    g.nodeLonLat[1] = 21.03;
    g.nodeLonLat[2] = 105.85;
    g.nodeLonLat[3] = 21.031;
    g.vMaxMps = 10;
    const h = makeGeoHeuristic(g, 0); // từ đầu cuối e0 (nút 1) tới đích nút 0
    expect(h(0)).toBeGreaterThan(11);
    expect(h(0)).toBeLessThan(11.3);
  });
});
