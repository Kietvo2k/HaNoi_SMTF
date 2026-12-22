import { describe, expect, it } from 'vitest';
import { buildCity, type RawElement } from './build.ts';

const ORIGIN: [number, number] = [105.8455, 21.0235];
const BBOX: [number, number, number, number] = [105.836, 21.008, 105.882, 21.048];
const g = (pts: Array<[number, number]>) => pts.map(([lon, lat]) => ({ lon, lat }));
const sqAt = (lon: number, lat: number, d = 0.0002) => g([[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]]);

const els: RawElement[] = [
  { type: 'way', id: 1, tags: { building: 'house', 'building:levels': '4', name: 'Nhà A' }, geometry: sqAt(105.85, 21.03) },
  { type: 'way', id: 2, tags: { building: 'yes' }, geometry: sqAt(105.8501, 21.03, 0.00001) },
  { type: 'way', id: 4, tags: { building: 'yes' }, geometry: sqAt(106.5, 21.03) },
  { type: 'way', id: 5, tags: { building: 'yes' }, geometry: sqAt(105.855, 21.03, 0.0004) },
  { type: 'way', id: 6, tags: { 'building:part': 'yes', height: '30' }, geometry: sqAt(105.855, 21.03, 0.0004) },
  { type: 'way', id: 10, tags: { highway: 'primary', lanes: '4', name: 'Phố X' }, geometry: g([[105.85, 21.02], [105.86, 21.02]]) },
  { type: 'way', id: 11, tags: { highway: 'primary', bridge: 'yes', layer: '1' }, geometry: g([[105.86, 21.02], [105.87, 21.02]]) },
  { type: 'way', id: 12, tags: { railway: 'rail' }, geometry: g([[105.84, 21.01], [105.84, 21.04]]) },
  { type: 'way', id: 20, tags: { natural: 'water', name: 'Hồ Hoàn Kiếm' }, geometry: sqAt(105.852, 21.028, 0.003) },
  { type: 'way', id: 22, tags: { natural: 'water', water: 'river' }, geometry: sqAt(105.87, 21.02, 0.003) },
  { type: 'way', id: 21, tags: { leisure: 'park' }, geometry: sqAt(105.84, 21.02, 0.002) },
  { type: 'node', id: 30, tags: { natural: 'tree' }, lon: 105.85, lat: 21.02 },
  { type: 'node', id: 31, tags: { highway: 'street_lamp' }, lon: 105.851, lat: 21.02 },
  { type: 'way', id: 40, tags: { highway: 'footway', name: 'Cầu Thê Húc' }, geometry: g([[105.8525, 21.0285], [105.8527, 21.0287]]) },
];

describe('buildCity', () => {
  const a = buildCity(els, { origin: ORIGIN, bbox: BBOX, fetchedAt: '2026-12-21' });
  it('lọc nhà ngoài bbox hoặc quá nhỏ và ghi q', () => {
    const ids = a.buildings.map((b) => b.i);
    expect(ids).toContain(1);
    expect(ids).not.toContain(2);
    expect(ids).not.toContain(4);
    expect(a.buildings.find((b) => b.i === 1)).toMatchObject({ h: 12.8, q: 'levels', n: 'Nhà A' });
    expect(a.meta.counts.buildings).toBe(a.buildings.length);
  });
  it('nhà cha có building:part phủ > 25% bị hạ thành bệ ≤ 9 m', () => {
    const parent = a.buildings.find((b) => b.i === 5)!;
    expect(parent.h).toBeLessThanOrEqual(9);
    expect(parent.pod).toBe(1);
    expect(a.buildings.find((b) => b.i === 6)!.h).toBe(30);
  });
  it('chiếu về mét với gốc là góc tây-nam mạng sim', () => {
    const r = a.buildings.find((b) => b.i === 1)!.p[0]!;
    expect(r[0]).toBeCloseTo((105.85 - ORIGIN[0]) * 111320 * Math.cos((ORIGIN[1] * Math.PI) / 180), 0);
    expect(r[1]).toBeCloseTo((21.03 - ORIGIN[1]) * 111320, 0);
  });
  it('đường: độ rộng, cầu, layer, đường sắt', () => {
    expect(a.roads.find((r) => r.i === 10)).toMatchObject({ k: 'primary', w: 13, n: 'Phố X', b: 0 });
    expect(a.roads.find((r) => r.i === 11)).toMatchObject({ b: 1, l: 1 });
    expect(a.roads.find((r) => r.i === 12)).toMatchObject({ k: 'rail' });
  });
  it('nước, xanh, cây, đèn, địa danh', () => {
    expect(a.water.length).toBe(2);
    expect(a.water.find((w) => w.i === 22)?.k).toBe('river');
    expect(a.water.find((w) => w.i === 20)?.k).toBeUndefined();
    expect(a.green.length).toBe(1);
    expect(a.trees.length).toBe(2);
    expect(a.lamps.length).toBe(2);
    expect(a.meta.landmarks.map((l) => l.id)).toEqual(expect.arrayContaining(['ho-guom', 'cau-the-huc']));
  });
  it('tất định', () => {
    const b = buildCity(els, { origin: ORIGIN, bbox: BBOX, fetchedAt: '2026-12-21' });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});
