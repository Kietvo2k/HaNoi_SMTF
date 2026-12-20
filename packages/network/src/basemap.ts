import type { Basemap, WaterFeature } from '@smtf/shared';
import type { OsmIndex, Tags } from './osm.ts';

const isWater = (t: Tags | undefined): boolean =>
  t?.natural === 'water' || t?.water !== undefined || t?.landuse === 'reservoir';

// Nối các đoạn way thành vòng khép kín (multipolygon có nhiều way outer).
export function joinRings(parts: readonly number[][]): number[][] {
  const pool = parts.map((p) => [...p]);
  const rings: number[][] = [];
  while (pool.length > 0) {
    let ring = pool.shift()!;
    let grown = true;
    while (ring[0] !== ring[ring.length - 1] && grown) {
      grown = false;
      const end = ring[ring.length - 1];
      const i = pool.findIndex((p) => p[0] === end || p[p.length - 1] === end);
      if (i >= 0) {
        const p = pool.splice(i, 1)[0]!;
        ring = ring.concat((p[0] === end ? p : [...p].reverse()).slice(1));
        grown = true;
      }
    }
    if (ring.length >= 4 && ring[0] === ring[ring.length - 1]) rings.push(ring);
  }
  return rings;
}

export function buildBasemap(index: OsmIndex): Basemap {
  const wayById = new Map(index.ways.map((w) => [w.id, w]));
  const toCoords = (ids: number[]): Array<[number, number]> | null => {
    const out: Array<[number, number]> = [];
    for (const id of ids) {
      const n = index.nodes.get(id);
      if (!n) return null;
      out.push([n.lon, n.lat]);
    }
    return out;
  };
  const features: WaterFeature[] = [];
  const add = (ring: number[], name: string): void => {
    const coords = toCoords(ring);
    if (coords) features.push({ type: 'Feature', properties: { kind: 'water', name }, geometry: { type: 'Polygon', coordinates: [coords] } });
  };
  for (const w of index.ways) {
    if (isWater(w.tags) && w.nodes.length >= 4 && w.nodes[0] === w.nodes[w.nodes.length - 1]) add(w.nodes, w.tags?.name ?? '');
  }
  for (const r of index.relations) {
    if (!isWater(r.tags)) continue;
    const outers = r.members.filter((m) => m.type === 'way' && m.role === 'outer').map((m) => wayById.get(m.ref)?.nodes ?? []);
    for (const ring of joinRings(outers.filter((p) => p.length > 1))) add(ring, r.tags?.name ?? '');
  }
  return { type: 'FeatureCollection', features };
}
