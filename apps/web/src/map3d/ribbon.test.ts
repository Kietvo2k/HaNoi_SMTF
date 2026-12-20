import { localToLonLat, type NetEdge, type NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import { heatColor } from '../sim/heat.ts';
import { mercatorPerLocalMeter } from './mercator.ts';
import { buildRoads, LANE_WIDTH_M, ribbonCorners, ROAD_Z_M, updateRoadHeat } from './ribbon.ts';

const ORIGIN = [105.85, 21.03] as const;
const U = mercatorPerLocalMeter(ORIGIN[1]);

function edge(id: string, pts: Array<[number, number]>, lanes: number, highway: string): NetEdge {
  return {
    id, from: 'n1', to: 'n2', osmWayId: 1, name: 'Thử', highway, lanes, speedKmh: 30, lengthM: 100,
    coords: pts.map(([x, y]) => localToLonLat(ORIGIN, x, y)),
  };
}

const network: NetworkData = {
  version: 1, area: 'thu', bbox: [105.84, 21.02, 105.86, 21.04],
  nodes: [], movements: [], phases: [],
  edges: [
    edge('A', [[0, 0], [50, 0]], 2, 'primary'),
    edge('B', [[100, 0], [150, 0], [150, 40]], 4, 'residential'),
    edge('C', [[0, 0], [0, 0]], 1, 'tertiary'),
  ],
};

describe('dải đường phẳng từ cạnh', () => {
  it('đỉnh trái/phải khớp hình học cạnh, bề rộng đúng, không NaN', () => {
    const c = ribbonCorners([[0, 0], [20, 0]], 7);
    expect(c.count).toBe(2);
    expect(Array.from(c.left)).toEqual([0, 3.5, 20, 3.5]);
    expect(Array.from(c.right)).toEqual([0, -3.5, 20, -3.5]);
    for (let i = 0; i < c.count; i++) {
      expect((c.left[i * 2]! + c.right[i * 2]!) / 2).toBeCloseTo([0, 20][i]!, 12);
      expect((c.left[i * 2 + 1]! + c.right[i * 2 + 1]!) / 2).toBeCloseTo(0, 12);
      const d = Math.hypot(c.left[i * 2]! - c.right[i * 2]!, c.left[i * 2 + 1]! - c.right[i * 2 + 1]!);
      expect(d).toBeCloseTo(7, 12);
    }
  });

  it('khúc gãy giữ trung điểm tại đỉnh, bề rộng không đổi; điểm trùng và quay đầu không sinh NaN', () => {
    const pts: Array<[number, number]> = [[0, 0], [10, 0], [10, 10]];
    const c = ribbonCorners(pts, 8);
    expect(c.count).toBe(3);
    for (let i = 0; i < c.count; i++) {
      expect((c.left[i * 2]! + c.right[i * 2]!) / 2).toBeCloseTo(pts[i]![0], 10);
      expect((c.left[i * 2 + 1]! + c.right[i * 2 + 1]!) / 2).toBeCloseTo(pts[i]![1], 10);
      const d = Math.hypot(c.left[i * 2]! - c.right[i * 2]!, c.left[i * 2 + 1]! - c.right[i * 2 + 1]!);
      expect(d).toBeCloseTo(8, 10);
    }
    const dup = ribbonCorners([[0, 0], [0, 0], [10, 0]], 6);
    expect(dup.count).toBe(2);
    const uturn = ribbonCorners([[0, 0], [10, 0], [0, 0]], 6);
    expect(uturn.count).toBe(3);
    for (const v of uturn.left) expect(Number.isFinite(v)).toBe(true);
    for (const v of uturn.right) expect(Number.isFinite(v)).toBe(true);
  });

  it('cạnh → tam giác: bề rộng theo làn, đỉnh khớp cạnh, các đoạn nối liền, màu mặc định theo cấp đường', () => {
    const roads = buildRoads(network, ORIGIN, U);
    expect(roads.edgeRanges.map((r) => r.count)).toEqual([6, 12, 0]);
    expect(roads.vertexCount).toBe(18);
    expect(roads.positions.length).toBe(18 * 3);
    expect(roads.colors.length).toBe(18 * 3);
    for (const v of roads.positions) expect(Number.isFinite(v)).toBe(true);
    for (const v of roads.colors) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    for (let i = 2; i < roads.positions.length; i += 3) expect(roads.positions[i]).toBeCloseTo(ROAD_Z_M * U, 12);
    expect(ROAD_Z_M).toBeLessThanOrEqual(0.2);

    const local = (vi: number): [number, number] => [roads.positions[vi * 3]! / U, -roads.positions[vi * 3 + 1]! / U];
    // Cạnh A (2 làn → rộng 7 m), tam giác: [L0,R0,L1, R0,R1,L1].
    const widthA = LANE_WIDTH_M * 2;
    expect(Math.hypot(local(0)[0] - local(1)[0], local(0)[1] - local(1)[1])).toBeCloseTo(widthA, 4);
    expect((local(0)[0] + local(1)[0]) / 2).toBeCloseTo(0, 4);
    expect((local(0)[1] + local(1)[1]) / 2).toBeCloseTo(0, 4);
    expect((local(2)[0] + local(4)[0]) / 2).toBeCloseTo(50, 4);
    expect((local(2)[1] + local(4)[1]) / 2).toBeCloseTo(0, 4);

    // Cạnh B (4 làn → rộng 14 m): đoạn 1 và đoạn 2 dùng chung đỉnh khúc gãy (150, 0), không hở.
    const b0 = 6;
    const b1 = 12;
    const widthB = LANE_WIDTH_M * 4;
    expect(Math.hypot(local(b0)[0] - local(b0 + 1)[0], local(b0)[1] - local(b0 + 1)[1])).toBeCloseTo(widthB, 4);
    expect((local(b0 + 2)[0] + local(b0 + 4)[0]) / 2).toBeCloseTo(150, 4);
    expect((local(b0 + 2)[1] + local(b0 + 4)[1]) / 2).toBeCloseTo(0, 4);
    expect(roads.positions[(b0 + 2) * 3]).toBe(roads.positions[(b1 + 0) * 3]);
    expect(roads.positions[(b0 + 2) * 3 + 1]).toBe(roads.positions[(b1 + 0) * 3 + 1]);
    expect(roads.positions[(b0 + 4) * 3]).toBe(roads.positions[(b1 + 1) * 3]);
    expect(roads.positions[(b0 + 4) * 3 + 1]).toBe(roads.positions[(b1 + 1) * 3 + 1]);

    // Màu mặc định: primary đỏ gạch, residential xám.
    const rgbAt = (colors: Float32Array, i: number): [number, number, number] =>
      [colors[i * 3]!, colors[i * 3 + 1]!, colors[i * 3 + 2]!];
    const expectRgb = (actual: [number, number, number], expected: number[]) => {
      for (let k = 0; k < 3; k++) expect(actual[k]).toBeCloseTo(expected[k]!, 6);
    };
    expectRgb(rgbAt(roads.colors, 0), [192 / 255, 57 / 255, 43 / 255]);
    expectRgb(rgbAt(roads.colors, 6), [127 / 255, 140 / 255, 141 / 255]);
  });

  it('đổi màu theo nhiệt kẹt khi bật, trả lại màu mặc định khi tắt', () => {
    const roads = buildRoads(network, ORIGIN, U);
    updateRoadHeat(roads, new Float32Array([1, 0.5, 0]), true);
    const rgb = (i: number): [number, number, number] => [roads.colors[i * 3]!, roads.colors[i * 3 + 1]!, roads.colors[i * 3 + 2]!];
    const expectRgb = (actual: [number, number, number], css: string) => {
      const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(css)!;
      for (let k = 0; k < 3; k++) expect(actual[k]).toBeCloseTo(Number(m[k + 1]) / 255, 6);
    };
    expectRgb(rgb(0), heatColor(1));
    expectRgb(rgb(6), heatColor(0.5));
    updateRoadHeat(roads, null, false);
    for (let k = 0; k < 3; k++) expect(rgb(0)[k]).toBeCloseTo([192 / 255, 57 / 255, 43 / 255][k]!, 6);
  });

  it('mạng thật: mọi cạnh có dải, không NaN, tổng đỉnh khớp', () => {
    const real = networkJson as unknown as NetworkData;
    const roads = buildRoads(real, ORIGIN, U);
    expect(roads.edgeRanges.length).toBe(real.edges.length);
    for (const r of roads.edgeRanges) expect(r.count).toBeGreaterThan(0);
    const sum = roads.edgeRanges.reduce((s, r) => s + r.count, 0);
    expect(sum).toBe(roads.vertexCount);
    expect(roads.positions.length).toBe(roads.vertexCount * 3);
    for (let i = 0; i < roads.positions.length; i++) {
      expect(Number.isFinite(roads.positions[i]!)).toBe(true);
      if (i % 3 === 2) expect(roads.positions[i]!).toBeCloseTo(ROAD_Z_M * U, 12);
    }
  });
});
