import type { LandmarksData, NetworkData, Rules } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import {
  bridgesToGeoJson, islandsToGeoJson, pedestrianToGeoJson, roadWidthExpression, twoWayEdgeIds,
} from './landmarks-geojson.ts';

const LANDMARKS: LandmarksData = {
  version: 1,
  area: 'thu',
  islands: [{
    id: 'island:1', name: 'Đảo Rùa', kind: 'island', towerName: 'Tháp Rùa',
    center: [105.852, 21.028],
    ring: [[105.851, 21.027], [105.853, 21.027], [105.853, 21.029], [105.851, 21.027]],
  }],
  bridges: [
    { id: 'bridge:1', name: 'Cầu Thê Húc', kind: 'footbridge', lanes: 1, startZ: 0.35, endZ: 0.35, archHeightM: 1.5, coords: [[105.853, 21.03], [105.8525, 21.03]] },
    { id: 'bridge:2', name: 'Hướng đi cầu Chương Dương', kind: 'ramp', lanes: 2, startZ: 0.08, endZ: 4.5, coords: [[105.855, 21.034], [105.8549, 21.035]] },
  ],
};

const NET: NetworkData = {
  version: 1, area: 'thu', bbox: [105.84, 21.02, 105.86, 21.04],
  nodes: [], movements: [], phases: [],
  edges: [
    { id: '1:f', from: 'a', to: 'b', osmWayId: 1, name: 'Phố Đinh Tiên Hoàng', highway: 'secondary', lanes: 2, speedKmh: 40, lengthM: 100, coords: [[105.85, 21.03], [105.85, 21.029]] },
    { id: '2:f', from: 'b', to: 'c', osmWayId: 2, name: 'Phố Tràng Tiền', highway: 'secondary', lanes: 1, speedKmh: 40, lengthM: 100, coords: [[105.85, 21.029], [105.852, 21.029]] },
    { id: '2:b', from: 'c', to: 'b', osmWayId: 2, name: 'Phố Tràng Tiền', highway: 'secondary', lanes: 1, speedKmh: 40, lengthM: 100, coords: [[105.852, 21.029], [105.85, 21.029]] },
  ],
};

const RULES: Rules = { area: 'thu', pedestrianWeekend: ['Phố Đinh Tiên Hoàng'], bannedTurns: [], truckBanPeak: true };

describe('landmarks-geojson', () => {
  it('chuyển đổi đảo và cầu sang GeoJSON chuẩn', () => {
    const isl = islandsToGeoJson(LANDMARKS);
    expect(isl.features).toHaveLength(1);
    expect(isl.features[0]!.geometry.type).toBe('Polygon');
    expect(isl.features[0]!.properties.name).toBe('Đảo Rùa');
    const br = bridgesToGeoJson(LANDMARKS);
    expect(br.features).toHaveLength(2);
    expect(br.features.map((f) => f.properties.kind)).toEqual(['footbridge', 'ramp']);
  });

  it('lọc đúng tuyến phố đi bộ cuối tuần theo rules và phát hiện cạnh hai chiều', () => {
    const ped = pedestrianToGeoJson(NET, RULES);
    expect(ped.features.map((f) => f.properties.id)).toEqual(['1:f']);
    const tw = twoWayEdgeIds(NET);
    expect(tw.has('1:f')).toBe(false);
    expect(tw.has('2:f')).toBe(true);
    expect(tw.has('2:b')).toBe(true);
  });

  it('tạo biểu thức MapLibre interpolate cho độ rộng đường theo mét', () => {
    const expr = roadWidthExpression('widthM', 1.2) as unknown[];
    expect(expr[0]).toBe('interpolate');
    expect(Array.isArray(expr[1])).toBe(true);
  });
});
