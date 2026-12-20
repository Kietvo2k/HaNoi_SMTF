import type { NetworkData } from '@smtf/shared';

// Dùng `type` (không dùng `interface`) để gán được vào GeoJSON của MapLibre.
export type EdgeProps = { id: string; name: string; highway: string; lanes: number; speedKmh: number; lengthM: number };
export type EdgeCollection = {
  type: 'FeatureCollection';
  features: Array<{ type: 'Feature'; properties: EdgeProps; geometry: { type: 'LineString'; coordinates: Array<[number, number]> } }>;
};
export type SignalCollection = {
  type: 'FeatureCollection';
  features: Array<{ type: 'Feature'; properties: { id: string }; geometry: { type: 'Point'; coordinates: [number, number] } }>;
};

export function edgesToGeoJson(net: NetworkData): EdgeCollection {
  return {
    type: 'FeatureCollection',
    features: net.edges.map((e) => ({
      type: 'Feature',
      properties: { id: e.id, name: e.name, highway: e.highway, lanes: e.lanes, speedKmh: e.speedKmh, lengthM: e.lengthM },
      geometry: { type: 'LineString', coordinates: e.coords },
    })),
  };
}

export function signalsToGeoJson(net: NetworkData): SignalCollection {
  return {
    type: 'FeatureCollection',
    features: net.nodes.filter((n) => n.signal).map((n) => ({
      type: 'Feature', properties: { id: n.id }, geometry: { type: 'Point', coordinates: [n.lon, n.lat] },
    })),
  };
}

export function networkStats(net: NetworkData): { interiorNodes: number; signals: number; edges: number; lengthKm: number } {
  const lengthM = net.edges.reduce((s, e) => s + e.lengthM, 0);
  return {
    interiorNodes: net.nodes.filter((n) => !n.boundary).length,
    signals: net.nodes.filter((n) => n.signal).length,
    edges: net.edges.length,
    lengthKm: Math.round(lengthM / 100) / 10,
  };
}
