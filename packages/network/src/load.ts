import type { Basemap, LandmarksData, NetworkData } from '@smtf/shared';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function loadNetwork(json: unknown): NetworkData {
  const ok = isObject(json) && json.version === 1
    && ['nodes', 'edges', 'movements', 'phases'].every((k) => Array.isArray(json[k]))
    && Array.isArray(json.bbox) && json.bbox.length === 4;
  if (!ok) throw new Error('network.json sai định dạng (cần version 1, bbox và đủ nodes/edges/movements/phases)');
  return json as unknown as NetworkData;
}

export function loadBasemap(json: unknown): Basemap {
  if (!isObject(json) || json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    throw new Error('basemap.json sai định dạng (cần FeatureCollection)');
  }
  return json as unknown as Basemap;
}

export function loadLandmarks(json: unknown): LandmarksData {
  const ok = isObject(json) && json.version === 1 && Array.isArray(json.islands) && Array.isArray(json.bridges);
  if (!ok) throw new Error('landmarks.json sai định dạng (cần version 1, islands và bridges)');
  return json as unknown as LandmarksData;
}
