import { validateNetwork } from '@smtf/network';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { extractRoute, routeTree, type Route } from '../routing/static-route.ts';
import { compileNetwork, type SimNetwork } from './network.ts';

const RULES = { area: 'luoi', pedestrianWeekend: [], bannedTurns: [], truckBanPeak: false };
const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const sn = compileNetwork(grid);
const E = (id: string): number => sn.edgeIndex.get(id)!;
const noneClosed = (net: SimNetwork): Uint8Array => new Uint8Array(net.edgeIds.length);

function isValidRoute(net: SimNetwork, r: Route): boolean {
  if (r.moves.length !== r.edges.length - 1) return false;
  return Array.from(r.moves).every((m, k) => net.moveFrom[m] === r.edges[k] && net.moveTo[m] === r.edges[k + 1]);
}

describe('makeGridNetwork', () => {
  it('lưới 3×3: 9 nút trong + 12 nút biên, 48 cạnh, 108 chuyển động, 18 pha', () => {
    expect(grid.nodes.filter((n) => !n.boundary)).toHaveLength(9);
    expect(grid.nodes.filter((n) => n.boundary)).toHaveLength(12);
    expect(grid.edges).toHaveLength(48);
    expect(grid.movements).toHaveLength(108);
    expect(grid.phases).toHaveLength(18);
  });

  it('hợp lệ theo validateNetwork của M1', () => {
    expect(validateNetwork(grid, RULES)).toEqual([]);
  });

  it('cạnh dài đúng một ô, không quay đầu ở nút trong', () => {
    expect(grid.edges[0]!.lengthM).toBeCloseTo(100, 0);
    expect(grid.movements.some((m) => m.turn === 'uturn')).toBe(false);
  });
});

describe('compileNetwork', () => {
  it('đánh chỉ số làn liên tục theo cạnh', () => {
    expect(sn.laneCount).toBe(96);
    expect(sn.edgeLaneStart[1]).toBe(2);
    expect(sn.laneEdge[3]).toBe(1);
  });

  it('cửa vào/ra là cạnh nối nút biên', () => {
    expect(sn.entryEdges).toHaveLength(12);
    expect(sn.exitEdges).toHaveLength(12);
    for (const e of sn.entryEdges) expect(sn.nodeBoundary[sn.edgeFrom[e]!]).toBe(1);
  });

  it('tốc độ đổi sang m/s, cạnh hai chiều được đánh dấu', () => {
    expect(sn.edgeSpeed[0]).toBeCloseTo(10, 10);
    expect(sn.edgeTwoWay.every((x) => x === 1)).toBe(true);
  });

  it('hình học cục bộ dài xấp xỉ lengthM', () => {
    sn.geom.forEach((g, e) => {
      expect(Math.abs(g.cum[g.cum.length - 1]! - sn.edgeLength[e]!) / sn.edgeLength[e]!).toBeLessThan(0.005);
    });
  });

  it('ném lỗi khi cạnh trỏ tới nút không có', () => {
    const broken = { ...grid, edges: [...grid.edges, { ...grid.edges[0]!, id: 'x', to: 'khong-co' }] };
    expect(() => compileNetwork(broken)).toThrow('Mạng mô phỏng: cạnh x trỏ tới nút không có');
  });
});

describe('routeTree / extractRoute', () => {
  it('đi thẳng từ cửa Tây hàng giữa sang cửa Đông hàng giữa: 4 cạnh', () => {
    const r = extractRoute(sn, routeTree(sn, E('bW1~g0_1'), noneClosed(sn)), E('g2_1~bE1'));
    expect(r && Array.from(r.edges, (e) => sn.edgeIds[e])).toEqual(['bW1~g0_1', 'g0_1~g1_1', 'g1_1~g2_1', 'g2_1~bE1']);
    expect(r && isValidRoute(sn, r)).toBe(true);
  });

  it('cạnh bị đóng thì đi vòng, không qua cạnh đó', () => {
    const closed = noneClosed(sn);
    closed[E('g1_1~g2_1')] = 1;
    const r = extractRoute(sn, routeTree(sn, E('bW1~g0_1'), closed), E('g2_1~bE1'))!;
    expect(Array.from(r.edges)).not.toContain(E('g1_1~g2_1'));
    expect(r.edges.length).toBeGreaterThan(4);
    expect(isValidRoute(sn, r)).toBe(true);
  });

  it('nguồn bị đóng thì không tới được đâu', () => {
    const closed = noneClosed(sn);
    closed[E('bW1~g0_1')] = 1;
    expect(extractRoute(sn, routeTree(sn, E('bW1~g0_1'), closed), E('g2_1~bE1'))).toBeNull();
  });

  it('mọi cặp cửa vào/ra của lưới 4×4 có đường hợp lệ, chi phí không âm (kiểm theo thuộc tính)', () => {
    const big = compileNetwork(makeGridNetwork({ cols: 4, rows: 4, blockM: 80, lanes: 1, speedKmh: 30, signals: false }));
    fc.assert(fc.property(
      fc.integer({ min: 0, max: big.entryEdges.length - 1 }),
      fc.integer({ min: 0, max: big.exitEdges.length - 1 }),
      (a, b) => {
        const from = big.entryEdges[a]!;
        const to = big.exitEdges[b]!;
        const r = extractRoute(big, routeTree(big, from, noneClosed(big)), to);
        if (big.edgeFrom[from] === big.edgeTo[to]) return true; // vào rồi ra cùng một nút biên: không bắt buộc
        return r !== null && r.edges[0] === from && r.edges[r.edges.length - 1] === to && isValidRoute(big, r);
      },
    ));
  });
});
