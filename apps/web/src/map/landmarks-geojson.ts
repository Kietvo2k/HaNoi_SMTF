import type { LandmarksData, NetworkData, Rules } from '@smtf/shared';
import type { DataDrivenPropertyValueSpecification } from 'maplibre-gl';
import type { EdgeProps } from './network-geojson.ts';

// Tỉ lệ mét → pixel trên bản đồ Web Mercator 512 px tại vĩ độ Hồ Gươm (21,03°B).
const LANE_WIDTH_M = 3.2;
const PX_PER_M_Z15 = 0.44854;
const PX_PER_M_Z20 = 14.3533;

export function twoWayEdgeIds(net: NetworkData): Set<string> {
  const pairs = new Set(net.edges.map((e) => `${e.from}|${e.to}`));
  const out = new Set<string>();
  for (const e of net.edges) {
    if (pairs.has(`${e.to}|${e.from}`)) out.add(e.id);
  }
  return out;
}

export function edgesWithWidthToGeoJson(net: NetworkData) {
  const twoWay = twoWayEdgeIds(net);
  return {
    type: 'FeatureCollection' as const,
    features: net.edges.map((e) => {
      const tw = twoWay.has(e.id);
      const props: EdgeProps & { widthM: number; casingM: number; twoWay: number } = {
        id: e.id,
        name: e.name,
        highway: e.highway,
        lanes: e.lanes,
        speedKmh: e.speedKmh,
        lengthM: e.lengthM,
        widthM: Math.max(1, e.lanes) * LANE_WIDTH_M * (tw ? 2 : 1) + 1.2,
        casingM: Math.max(1, e.lanes) * LANE_WIDTH_M * (tw ? 2 : 1) + 3.4,
        twoWay: tw ? 1 : 0,
      };
      return {
        type: 'Feature' as const,
        properties: props,
        geometry: { type: 'LineString' as const, coordinates: e.coords },
      };
    }),
  };
}

export function islandsToGeoJson(landmarks: LandmarksData) {
  return {
    type: 'FeatureCollection' as const,
    features: landmarks.islands.map((isl) => ({
      type: 'Feature' as const,
      properties: { id: isl.id, name: isl.name, towerName: isl.towerName ?? '' },
      geometry: { type: 'Polygon' as const, coordinates: [isl.ring] },
    })),
  };
}

export function bridgesToGeoJson(landmarks: LandmarksData) {
  return {
    type: 'FeatureCollection' as const,
    features: landmarks.bridges.map((br) => ({
      type: 'Feature' as const,
      properties: { id: br.id, name: br.name, kind: br.kind, lanes: br.lanes, widthM: br.lanes * LANE_WIDTH_M },
      geometry: { type: 'LineString' as const, coordinates: br.coords },
    })),
  };
}

export function pedestrianToGeoJson(net: NetworkData, rules: Rules) {
  const streets = new Set(rules.pedestrianWeekend.map((s) => s.normalize('NFC')));
  return {
    type: 'FeatureCollection' as const,
    features: net.edges
      .filter((e) => streets.has(e.name.normalize('NFC')))
      .map((e) => ({
        type: 'Feature' as const,
        properties: { id: e.id, name: e.name },
        geometry: { type: 'LineString' as const, coordinates: e.coords },
      })),
  };
}

export function roadWidthExpression(prop: string, minPxAtZ15 = 1.6): DataDrivenPropertyValueSpecification<number> {
  return [
    'interpolate',
    ['exponential', 2],
    ['zoom'],
    15,
    ['max', minPxAtZ15, ['*', PX_PER_M_Z15, ['get', prop]]],
    20,
    ['*', PX_PER_M_Z20, ['get', prop]],
  ] as unknown as DataDrivenPropertyValueSpecification<number>;
}

export function roadOffsetExpression(prop: string): DataDrivenPropertyValueSpecification<number> {
  return [
    'interpolate',
    ['exponential', 2],
    ['zoom'],
    15,
    ['*', PX_PER_M_Z15, ['get', prop]],
    20,
    ['*', PX_PER_M_Z20, ['get', prop]],
  ] as unknown as DataDrivenPropertyValueSpecification<number>;
}
