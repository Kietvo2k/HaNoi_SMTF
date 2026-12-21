import { describe, expect, it } from 'vitest';
import { buildLandmarks } from './landmarks.ts';
import { loadLandmarks } from './load.ts';
import { indexOsm, type OsmElement } from './osm.ts';

const ELEMENTS: OsmElement[] = [
  { type: 'node', id: 1, lon: 105.8525, lat: 21.0307 },
  { type: 'node', id: 2, lon: 105.8530, lat: 21.0307 },
  { type: 'node', id: 10, lon: 105.8520, lat: 21.0280 },
  { type: 'node', id: 11, lon: 105.8523, lat: 21.0280 },
  { type: 'node', id: 12, lon: 105.8523, lat: 21.0283 },
  { type: 'node', id: 13, lon: 105.8520, lat: 21.0283 },
  { type: 'node', id: 20, lon: 105.8524, lat: 21.0305 },
  { type: 'node', id: 21, lon: 105.8527, lat: 21.0305 },
  { type: 'node', id: 22, lon: 105.8527, lat: 21.0309 },
  { type: 'node', id: 23, lon: 105.8524, lat: 21.0309 },
  { type: 'node', id: 30, lon: 105.8545, lat: 21.0350 },
  { type: 'node', id: 31, lon: 105.8553, lat: 21.0339 },
  { type: 'node', id: 32, lon: 105.8555, lat: 21.03395 },
  { type: 'node', id: 33, lon: 105.8554, lat: 21.03417 },
  { type: 'node', id: 34, lon: 105.8549, lat: 21.0353 },
  { type: 'way', id: 9566542, nodes: [2, 1], tags: { bridge: 'yes', highway: 'footway', name: 'Cầu Thê Húc' } },
  { type: 'way', id: 9566428, nodes: [10, 11, 12, 13, 10], tags: { name: 'Đảo Rùa', place: 'islet' } },
  { type: 'way', id: 39168425, nodes: [20, 21, 22, 23, 20], tags: { name: 'Đảo Ngọc', place: 'islet' } },
  { type: 'way', id: 10231816, nodes: [30, 31], tags: { bridge: 'yes', highway: 'primary_link', lanes: '2', name: 'Hướng đi Trần Quang Khải' } },
  { type: 'way', id: 947778238, nodes: [32, 33], tags: { highway: 'primary_link', lanes: '2', name: 'Hướng đi cầu Chương Dương' } },
  { type: 'way', id: 37449813, nodes: [33, 34], tags: { bridge: 'yes', highway: 'primary_link', lanes: '2', name: 'Hướng đi cầu Chương Dương' } },
];

describe('buildLandmarks', () => {
  it('trích xuất đảo Hồ Gươm, Cầu Thê Húc và các nhánh dẫn cầu Chương Dương', () => {
    const out = buildLandmarks(indexOsm(ELEMENTS), 'hoan-kiem');
    expect(out.islands.map((i) => i.name)).toEqual(['Đảo Ngọc', 'Đảo Rùa']);
    expect(out.islands.find((i) => i.name === 'Đảo Rùa')?.towerName).toBe('Tháp Rùa');
    expect(out.islands.find((i) => i.name === 'Đảo Ngọc')?.towerName).toBe('Đền Ngọc Sơn');
    expect(out.bridges.map((b) => b.name)).toEqual([
      'Cầu Thê Húc',
      'Hướng đi Trần Quang Khải',
      'Hướng đi cầu Chương Dương',
    ]);
    const cd = out.bridges.find((b) => b.name === 'Hướng đi cầu Chương Dương')!;
    expect(cd.coords).toHaveLength(3);
    expect(cd.startZ).toBeLessThan(cd.endZ);
    const tqk = out.bridges.find((b) => b.name === 'Hướng đi Trần Quang Khải')!;
    expect(tqk.startZ).toBeGreaterThan(tqk.endZ);
  });

  it('loadLandmarks kiểm tra định dạng', () => {
    const out = buildLandmarks(indexOsm(ELEMENTS), 'hoan-kiem');
    expect(loadLandmarks(JSON.parse(JSON.stringify(out))).bridges).toHaveLength(3);
    expect(() => loadLandmarks({ version: 2 })).toThrow('landmarks.json sai định dạng');
  });
});
