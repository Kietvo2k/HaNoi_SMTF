import { describe, expect, it } from 'vitest';
import { buildBasemap } from './basemap.ts';
import { indexOsm, type OsmElement } from './osm.ts';

const ELEMENTS: OsmElement[] = [
  { type: 'node', id: 1, lon: 105.85, lat: 21.02 },
  { type: 'node', id: 2, lon: 105.86, lat: 21.02 },
  { type: 'node', id: 3, lon: 105.86, lat: 21.03 },
  { type: 'node', id: 4, lon: 105.85, lat: 21.03 },
  { type: 'node', id: 11, lon: 105.853, lat: 21.024 },
  { type: 'node', id: 12, lon: 105.854, lat: 21.024 },
  { type: 'node', id: 13, lon: 105.854, lat: 21.025 },
  { type: 'node', id: 14, lon: 105.853, lat: 21.025 },
  { type: 'way', id: 100, nodes: [1, 2, 3, 4, 1] },
  { type: 'way', id: 101, nodes: [11, 12, 13, 14, 11], tags: { name: 'Đảo Mẫu', place: 'islet' } },
  {
    type: 'relation',
    id: 200,
    tags: { natural: 'water', name: 'Hồ Mẫu', type: 'multipolygon' },
    members: [
      { type: 'way', ref: 100, role: 'outer' },
      { type: 'way', ref: 101, role: 'inner' },
    ],
  },
];

describe('buildBasemap', () => {
  it('giữ các ring inner làm lỗ đảo trong multipolygon mặt nước', () => {
    const basemap = buildBasemap(indexOsm(ELEMENTS));
    expect(basemap.features).toHaveLength(1);
    const lake = basemap.features[0]!;
    expect(lake.properties.name).toBe('Hồ Mẫu');
    expect(lake.geometry.coordinates).toHaveLength(2);
    expect(lake.geometry.coordinates[1]).toHaveLength(5);
  });
});
