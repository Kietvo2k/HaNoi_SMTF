import type { NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { edgesToGeoJson, networkStats, signalsToGeoJson } from './network-geojson.ts';

const net: NetworkData = {
  version: 1, area: 'thu', bbox: [0, 0, 1, 1],
  nodes: [
    { id: 'n1', osmId: 1, lon: 0.1, lat: 0.1, signal: true, boundary: false },
    { id: 'n2', osmId: 2, lon: 0.2, lat: 0.1, signal: false, boundary: false },
    { id: 'n3', osmId: 3, lon: 2, lat: 2, signal: false, boundary: true },
  ],
  edges: [{
    id: '9:0:f', from: 'n1', to: 'n2', osmWayId: 9, name: 'Tràng Tiền', highway: 'secondary',
    lanes: 2, speedKmh: 40, lengthM: 1500, coords: [[0.1, 0.1], [0.2, 0.1]],
  }],
  movements: [], phases: [],
};

describe('network-geojson', () => {
  it('mỗi cạnh thành một LineString kèm thuộc tính', () => {
    const fc = edgesToGeoJson(net);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features[0]).toEqual({
      type: 'Feature',
      properties: { id: '9:0:f', name: 'Tràng Tiền', highway: 'secondary', lanes: 2, speedKmh: 40, lengthM: 1500 },
      geometry: { type: 'LineString', coordinates: [[0.1, 0.1], [0.2, 0.1]] },
    });
  });

  it('chỉ nút có đèn thành điểm', () => {
    expect(signalsToGeoJson(net).features.map((f) => f.properties.id)).toEqual(['n1']);
  });

  it('thống kê không tính nút biên', () => {
    expect(networkStats(net)).toEqual({ interiorNodes: 2, signals: 1, edges: 1, lengthKm: 1.5 });
  });
});
