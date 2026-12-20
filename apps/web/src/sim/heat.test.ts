import { localToLonLat, SNAPSHOT_STRIDE, type NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import {
  buildHeatIndex, computeEdgeVc, heatColor, JAM_DENSITY_PCU_M_LANE, sampleHeat, smoothHeat,
} from './heat.ts';

const ORIGIN = [105.85, 21.03] as const;

function edge(id: string, a: [number, number], b: [number, number], lanes: number, lengthM: number): NetworkData['edges'][number] {
  return {
    id, from: 'n1', to: 'n2', osmWayId: 1, name: 'Thử', highway: 'primary', lanes, speedKmh: 30, lengthM,
    coords: [localToLonLat(ORIGIN, a[0], a[1]), localToLonLat(ORIGIN, b[0], b[1])],
  };
}

const network: NetworkData = {
  version: 1, area: 'thu', bbox: [105.84, 21.02, 105.86, 21.04],
  nodes: [], movements: [], phases: [],
  edges: [
    edge('A', [0, 0], [100, 0], 1, 100),
    edge('B', [0, 50], [100, 50], 2, 100),
  ],
};

function snap(rows: Array<[number, number, number]>): Float32Array {
  const buf = new Float32Array(rows.length * SNAPSHOT_STRIDE);
  rows.forEach(([x, y, cls], k) => {
    const o = k * SNAPSHOT_STRIDE;
    buf[o] = k + 1; buf[o + 1] = x; buf[o + 2] = y; buf[o + 3] = 0; buf[o + 4] = cls; buf[o + 5] = 5;
  });
  return buf;
}

describe('nhiệt kẹt theo v/c', () => {
  it('gán xe vào cạnh gần nhất và quy đổi PCU/km/làn thành v/c', () => {
    const index = buildHeatIndex(network, ORIGIN);
    expect(index.edges.map((e) => e.id)).toEqual(['A', 'B']);
    // A: 1 ô tô (1 PCU) + 1 xe máy (0,3) trên 100 m × 1 làn; B: 1 buýt (2 PCU) trên 100 m × 2 làn.
    const vc = computeEdgeVc(index, snap([[10, 0, 1], [20, 0, 0], [10, 50, 2], [500, 500, 1]]), 4);
    expect(vc[0]).toBeCloseTo((1.3 / 100) / JAM_DENSITY_PCU_M_LANE, 6);
    expect(vc[1]).toBeCloseTo((2 / 200) / JAM_DENSITY_PCU_M_LANE, 6);
  });

  it('cạnh không có xe thì v/c = 0; bỏ qua xe quá xa mọi cạnh', () => {
    const index = buildHeatIndex(network, ORIGIN);
    const vc = computeEdgeVc(index, snap([[300, 300, 1]]), 1);
    expect(Array.from(vc)).toEqual([0, 0]);
  });

  it('làm mượt hàm mũ hằng số 10 s: sau 10 s đạt ~63,2% khoảng cách tới giá trị mới', () => {
    const prev = new Float32Array([0, 0]);
    const next = new Float32Array([1, 0.5]);
    const one = smoothHeat(prev, next, 10);
    expect(one[0]).toBeCloseTo(1 - Math.exp(-1), 6);
    expect(one[1]).toBeCloseTo(0.5 * (1 - Math.exp(-1)), 6);
    const two = smoothHeat(one, next, 10);
    expect(two[0]).toBeCloseTo(1 - Math.exp(-2), 6);
    expect(smoothHeat(prev, next, 0)[0]).toBe(0);
    expect(Array.from(smoothHeat(null, next, 10))).toEqual([1, 0.5]);
  });

  it('lấy mẫu nhiệt kẹt theo thời gian mô phỏng: dt = chênh simTimeS, tạm dừng giữ nguyên, thời gian lùi đặt lại', () => {
    const index = buildHeatIndex(network, ORIGIN);
    const one = snap([[10, 0, 1]]);
    const two = snap([[10, 0, 1], [20, 0, 1]]);
    const rawOne = (1 / 100) / JAM_DENSITY_PCU_M_LANE;
    const rawTwo = (2 / 100) / JAM_DENSITY_PCU_M_LANE;

    const s0 = sampleHeat(index, one, 1, 100, null);
    expect(s0.simTimeS).toBe(100);
    expect(s0.values[0]).toBeCloseTo(rawOne, 6);

    // 10 s mô phỏng sau, mật độ tăng gấp đôi: làm mượt đúng 1 − e^(−10/10).
    const s1 = sampleHeat(index, two, 2, 110, s0);
    expect(s1.simTimeS).toBe(110);
    expect(s1.values[0]).toBeCloseTo(rawOne + (1 - Math.exp(-1)) * (rawTwo - rawOne), 6);

    // Cùng simTimeS (đang tạm dừng / khung trùng): dt = 0, giữ nguyên giá trị đã làm mượt.
    const paused = sampleHeat(index, one, 1, 110, s1);
    expect(paused.values[0]).toBeCloseTo(s1.values[0]!, 6);
    expect(paused.simTimeS).toBe(110);

    // Thời gian mô phỏng lùi (kịch bản mới): bỏ giá trị cũ, bắt đầu lại từ v/c tức thời.
    const reset = sampleHeat(index, one, 1, 105, s1);
    expect(reset.simTimeS).toBe(105);
    expect(reset.values[0]).toBeCloseTo(rawOne, 6);
  });

  it('thang màu xanh lá → vàng → đỏ', () => {
    expect(heatColor(0)).toBe('rgb(22,163,74)');
    expect(heatColor(0.5)).toBe('rgb(234,179,8)');
    expect(heatColor(1)).toBe('rgb(220,38,38)');
    expect(heatColor(2)).toBe('rgb(220,38,38)');
    expect(heatColor(-1)).toBe('rgb(22,163,74)');
    expect(heatColor(0.25)).toBe('rgb(128,171,41)');
  });
});
