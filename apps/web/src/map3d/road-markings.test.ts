import { localToLonLat, type NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import { mercatorPerLocalMeter } from './mercator.ts';
import { buildRoadMarkings, MARKING_Z_M } from './road-markings.ts';
import { ROAD_Z_M } from './ribbon.ts';

const ORIGIN = [105.85, 21.03] as const;
const U = mercatorPerLocalMeter(ORIGIN[1]);

const net: NetworkData = {
  version: 1, area: 'thu', bbox: [105.84, 21.02, 105.86, 21.04],
  nodes: [
    { id: 'n1', osmId: 1, lon: 105.85, lat: 21.03, signal: false, boundary: false },
    { id: 'n2', osmId: 2, lon: 105.8505, lat: 21.03, signal: true, boundary: false },
  ],
  movements: [], phases: [],
  edges: [
    {
      id: '1:f', from: 'n1', to: 'n2', osmWayId: 1, name: 'Đôi', highway: 'secondary', lanes: 2, speedKmh: 40, lengthM: 50,
      coords: ([[0, 0], [50, 0]] as Array<[number, number]>).map(([x, y]) => localToLonLat(ORIGIN, x, y)),
    },
    {
      id: '1:b', from: 'n2', to: 'n1', osmWayId: 1, name: 'Đôi', highway: 'secondary', lanes: 2, speedKmh: 40, lengthM: 50,
      coords: ([[50, 0], [0, 0]] as Array<[number, number]>).map(([x, y]) => localToLonLat(ORIGIN, x, y)),
    },
  ],
};

describe('vạch kẻ đường 3D', () => {
  it('tạo vạch tim vàng, vạch phân làn đứt và vạch dừng cao hơn mặt đường/nhiệt', () => {
    expect(MARKING_Z_M).toBeGreaterThan(ROAD_Z_M);
    const m = buildRoadMarkings(net, ORIGIN, U);
    expect(m.vertexCount).toBeGreaterThan(0);
    expect(m.positions.length).toBe(m.vertexCount * 3);
    expect(m.colors.length).toBe(m.vertexCount * 3);
    for (let i = 0; i < m.positions.length; i++) {
      expect(Number.isFinite(m.positions[i]!)).toBe(true);
      if (i % 3 === 2) expect(m.positions[i]!).toBeCloseTo(MARKING_Z_M * U, 12);
    }
    // Phải có cả màu vàng (vạch tim) và màu trắng (vạch phân làn / vạch dừng).
    let hasYellow = false;
    let hasWhite = false;
    for (let i = 0; i < m.colors.length; i += 3) {
      const r = m.colors[i]!;
      const g = m.colors[i + 1]!;
      const b = m.colors[i + 2]!;
      if (r > 0.8 && g > 0.7 && b < 0.3) hasYellow = true;
      if (r > 0.85 && g > 0.85 && b > 0.85) hasWhite = true;
    }
    expect(hasYellow).toBe(true);
    expect(hasWhite).toBe(true);
  });

  it('mạng thật tạo đầy đủ vạch kẻ không NaN', () => {
    const real = networkJson as unknown as NetworkData;
    const m = buildRoadMarkings(real, ORIGIN, U);
    expect(m.vertexCount).toBeGreaterThan(1000);
    for (const v of m.positions) expect(Number.isFinite(v)).toBe(true);
  });
});
