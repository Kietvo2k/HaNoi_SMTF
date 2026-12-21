import { localToLonLat, type NetEdge, type NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import { heatColor } from '../sim/heat.ts';
import { mercatorPerLocalMeter } from './mercator.ts';
import {
  ASPHALT_RGB, buildJunctions, buildRoads, LANE_WIDTH_M, ribbonCorners, ROAD_Z_M, updateRoadHeat,
} from './ribbon.ts';

const ORIGIN = [105.85, 21.03] as const;
const U = mercatorPerLocalMeter(ORIGIN[1]);

function edge(id: string, from: string, to: string, pts: Array<[number, number]>, lanes: number, highway: string): NetEdge {
  return {
    id, from, to, osmWayId: 1, name: 'Thử', highway, lanes, speedKmh: 30, lengthM: 100,
    coords: pts.map(([x, y]) => localToLonLat(ORIGIN, x, y)),
  };
}

const network: NetworkData = {
  version: 1, area: 'thu', bbox: [105.84, 21.02, 105.86, 21.04],
  nodes: [
    { id: 'n1', osmId: 1, lon: 105.85, lat: 21.03, signal: false, boundary: false },
    { id: 'n2', osmId: 2, lon: 105.8505, lat: 21.03, signal: false, boundary: false },
  ],
  movements: [], phases: [],
  edges: [
    edge('A', 'n1', 'n2', [[0, 0], [50, 0]], 2, 'primary'),
    edge('B', 'n2', 'n3', [[100, 0], [150, 0], [150, 40]], 4, 'residential'),
    edge('C', 'n3', 'n4', [[0, 0], [0, 0]], 1, 'tertiary'),
    edge('TW_F', 'n5', 'n6', [[200, 0], [250, 0]], 1, 'secondary'),
    edge('TW_B', 'n6', 'n5', [[250, 0], [200, 0]], 1, 'secondary'),
  ],
};

describe('dải đường phẳng 3D từ cạnh', () => {
  it('đồng bộ chuẩn bề rộng làn 3,2 m và tính đúng biên đối xứng / lệch phải', () => {
    expect(LANE_WIDTH_M).toBeCloseTo(3.2, 6);
    const sym = ribbonCorners([[0, 0], [20, 0]], 6.4, 0);
    expect(Array.from(sym.left)).toEqual([0, 3.2, 20, 3.2]);
    expect(Array.from(sym.right)).toEqual([0, -3.2, 20, -3.2]);

    // Lệch phải nửa chiều rộng (đường hai chiều): biên trái nằm ngay trên tim đường (y = 0), biên phải y = -3.2.
    const shifted = ribbonCorners([[0, 0], [20, 0]], 3.2, 1.6);
    expect(shifted.left[1]).toBeCloseTo(0, 10);
    expect(shifted.right[1]).toBeCloseTo(-3.2, 10);
  });

  it('tách riêng hai dải ngược chiều của đường hai chiều để không trùng z-fighting', () => {
    const roads = buildRoads(network, ORIGIN, U);
    const localY = (edgeIdx: number, vOffset: number): number => -roads.positions[(roads.edgeRanges[edgeIdx]!.start + vOffset) * 3 + 1]! / U;
    // TW_F (idx 3) đi sang Đông → lệch về Nam (-y: 0..-3.2); TW_B (idx 4) đi sang Tây → lệch về Bắc (+y: 0..+3.2).
    const fCenterY = (localY(3, 0) + localY(3, 1)) / 2;
    const bCenterY = (localY(4, 0) + localY(4, 1)) / 2;
    expect(fCenterY).toBeCloseTo(-LANE_WIDTH_M / 2, 4);
    expect(bCenterY).toBeCloseTo(LANE_WIDTH_M / 2, 4);
    expect(Math.abs(fCenterY - bCenterY)).toBeCloseTo(LANE_WIDTH_M, 4);
  });

  it('khúc gãy giữ trung điểm/bề rộng đúng, điểm trùng và quay đầu không sinh NaN, cạnh 0/1 điểm không sinh tam giác', () => {
    const pts: Array<[number, number]> = [[0, 0], [10, 0], [10, 10]];
    const sym = ribbonCorners(pts, 6.4, 0);
    expect(sym.count).toBe(3);
    for (let i = 0; i < sym.count; i++) {
      expect((sym.left[i * 2]! + sym.right[i * 2]!) / 2).toBeCloseTo(pts[i]![0], 10);
      expect((sym.left[i * 2 + 1]! + sym.right[i * 2 + 1]!) / 2).toBeCloseTo(pts[i]![1], 10);
      expect(Math.hypot(sym.left[i * 2]! - sym.right[i * 2]!, sym.left[i * 2 + 1]! - sym.right[i * 2 + 1]!)).toBeCloseTo(6.4, 10);
    }

    const shifted = ribbonCorners(pts, 6.4, 3.2);
    expect(shifted.count).toBe(3);
    for (let i = 0; i < shifted.count; i++) {
      expect(shifted.left[i * 2]!).toBeCloseTo(pts[i]![0], 10);
      expect(shifted.left[i * 2 + 1]!).toBeCloseTo(pts[i]![1], 10);
      expect(Math.hypot(shifted.left[i * 2]! - shifted.right[i * 2]!, shifted.left[i * 2 + 1]! - shifted.right[i * 2 + 1]!)).toBeCloseTo(6.4, 10);
    }

    for (const shift of [0, 3]) {
      const dup = ribbonCorners([[0, 0], [0, 0], [10, 0]], 6, shift);
      expect(dup.count).toBe(2);
      for (let i = 0; i < dup.count; i++) {
        expect(Math.hypot(dup.left[i * 2]! - dup.right[i * 2]!, dup.left[i * 2 + 1]! - dup.right[i * 2 + 1]!)).toBeCloseTo(6, 10);
      }
      const uturn = ribbonCorners([[0, 0], [10, 0], [0, 0]], 6, shift);
      expect(uturn.count).toBe(3);
      for (const v of uturn.left) expect(Number.isFinite(v)).toBe(true);
      for (const v of uturn.right) expect(Number.isFinite(v)).toBe(true);
    }

    expect(ribbonCorners([], 6).count).toBe(0);
    expect(ribbonCorners([[5, 5]], 6).count).toBe(1);
    expect(ribbonCorners([[5, 5], [5, 5]], 6).count).toBe(1);

    const degenerateNet: NetworkData = {
      ...network,
      edges: [edge('EMPTY', 'n1', 'n2', [], 1, 'tertiary'), edge('ONE', 'n1', 'n2', [[5, 5]], 1, 'tertiary')],
    };
    const degRoads = buildRoads(degenerateNet, ORIGIN, U);
    expect(degRoads.edgeRanges.map((r) => r.count)).toEqual([0, 0]);
    expect(degRoads.vertexCount).toBe(0);
  });

  it('số đỉnh từng cạnh khớp và đoạn nối tại khúc gãy dùng chung đỉnh không hở', () => {
    const roads = buildRoads(network, ORIGIN, U);
    expect(roads.edgeRanges.map((r) => r.count)).toEqual([6, 12, 0, 6, 6]);
    expect(roads.vertexCount).toBe(30);
    expect(ROAD_Z_M).toBeLessThanOrEqual(0.2);

    const local = (vi: number): [number, number] => [roads.positions[vi * 3]! / U, -roads.positions[vi * 3 + 1]! / U];
    // Cạnh A (2 làn → 6,4 m): trung điểm hai đầu khớp [0, 0] và [50, 0].
    expect(Math.hypot(local(0)[0] - local(1)[0], local(0)[1] - local(1)[1])).toBeCloseTo(LANE_WIDTH_M * 2, 4);
    expect((local(0)[0] + local(1)[0]) / 2).toBeCloseTo(0, 4);
    expect((local(2)[0] + local(4)[0]) / 2).toBeCloseTo(50, 4);

    // Cạnh B (4 làn → 12,8 m): hai đoạn dùng chung đỉnh khúc gãy (150, 0), không hở.
    const b0 = roads.edgeRanges[1]!.start;
    const b1 = b0 + 6;
    expect(Math.hypot(local(b0)[0] - local(b0 + 1)[0], local(b0)[1] - local(b0 + 1)[1])).toBeCloseTo(LANE_WIDTH_M * 4, 4);
    expect((local(b0 + 2)[0] + local(b0 + 4)[0]) / 2).toBeCloseTo(150, 4);
    expect((local(b0 + 2)[1] + local(b0 + 4)[1]) / 2).toBeCloseTo(0, 4);
    expect(roads.positions[(b0 + 2) * 3]).toBe(roads.positions[(b1 + 0) * 3]);
    expect(roads.positions[(b0 + 2) * 3 + 1]).toBe(roads.positions[(b1 + 0) * 3 + 1]);
    expect(roads.positions[(b0 + 4) * 3]).toBe(roads.positions[(b1 + 1) * 3]);
    expect(roads.positions[(b0 + 4) * 3 + 1]).toBe(roads.positions[(b1 + 1) * 3 + 1]);
  });

  it('màu mặc định là nhựa đường tối, đổi màu theo nhiệt kẹt khi bật và khôi phục khi tắt', () => {
    const roads = buildRoads(network, ORIGIN, U);
    const rgb = (i: number): [number, number, number] => [roads.colors[i * 3]!, roads.colors[i * 3 + 1]!, roads.colors[i * 3 + 2]!];
    for (let k = 0; k < 3; k++) expect(rgb(0)[k]).toBeCloseTo(ASPHALT_RGB[k]!, 5);

    updateRoadHeat(roads, new Float32Array([1, 0.5, 0, 0, 0]), true);
    const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(heatColor(1))!;
    for (let k = 0; k < 3; k++) expect(rgb(0)[k]).toBeCloseTo(Number(m[k + 1]) / 255, 6);

    updateRoadHeat(roads, null, false);
    for (let k = 0; k < 3; k++) expect(rgb(0)[k]).toBeCloseTo(ASPHALT_RGB[k]!, 5);
  });

  it('dựng đệm ngã tư (nút ≥ 2 cạnh) không NaN và thấp hơn mặt đường chính để tránh z-fighting', () => {
    const junc = buildJunctions(network, ORIGIN, U);
    expect(junc.positions.length).toBeGreaterThan(0);
    for (let i = 0; i < junc.positions.length; i++) {
      expect(Number.isFinite(junc.positions[i]!)).toBe(true);
      if (i % 3 === 2) expect(junc.positions[i]!).toBeLessThan(ROAD_Z_M * U);
    }
  });

  it('mạng thật: mọi cạnh có dải, không NaN, tổng đỉnh khớp', () => {
    const real = networkJson as unknown as NetworkData;
    const roads = buildRoads(real, ORIGIN, U);
    expect(roads.edgeRanges.length).toBe(real.edges.length);
    for (const r of roads.edgeRanges) expect(r.count).toBeGreaterThan(0);
    expect(roads.edgeRanges.reduce((s, r) => s + r.count, 0)).toBe(roads.vertexCount);
    for (const v of roads.positions) expect(Number.isFinite(v)).toBe(true);
  });
});
