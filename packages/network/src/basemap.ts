import type { Basemap, WaterFeature } from '@smtf/shared';
import type { OsmIndex, Tags } from './osm.ts';

const isWater = (t: Tags | undefined): boolean =>
  t?.natural === 'water' || t?.water !== undefined || t?.landuse === 'reservoir';

type RingCoords = Array<[number, number]>;

function pointInRing(pt: [number, number], ring: RingCoords): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// Nối các đoạn way thành vòng khép kín (multipolygon có nhiều way outer/inner).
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
  const toCoords = (ids: number[]): RingCoords | null => {
    const out: RingCoords = [];
    for (const id of ids) {
      const n = index.nodes.get(id);
      if (!n) return null;
      out.push([n.lon, n.lat]);
    }
    return out;
  };
  const features: WaterFeature[] = [];
  const add = (ring: number[], name: string, holes: RingCoords[] = []): void => {
    const coords = toCoords(ring);
    if (coords) {
      features.push({
        type: 'Feature',
        properties: { kind: 'water', name },
        geometry: { type: 'Polygon', coordinates: [coords, ...holes] },
      });
    }
  };
  for (const w of index.ways) {
    if (isWater(w.tags) && w.nodes.length >= 4 && w.nodes[0] === w.nodes[w.nodes.length - 1]) add(w.nodes, w.tags?.name ?? '');
  }
  for (const r of index.relations) {
    if (!isWater(r.tags)) continue;
    const partsByRole = (role: string): number[][] =>
      r.members.filter((m) => m.type === 'way' && m.role === role).map((m) => wayById.get(m.ref)?.nodes ?? []).filter((p) => p.length > 1);
    const outerRings = joinRings(partsByRole('outer'));
    const innerCoords = joinRings(partsByRole('inner')).map(toCoords).filter((c): c is RingCoords => c !== null);
    for (const outer of outerRings) {
      const outerCoords = toCoords(outer);
      if (!outerCoords) continue;
      const matchedHoles = innerCoords.filter((hole) => hole[0] !== undefined && pointInRing(hole[0], outerCoords));
      features.push({
        type: 'Feature',
        properties: { kind: 'water', name: r.tags?.name ?? '' },
        geometry: { type: 'Polygon', coordinates: [outerCoords, ...matchedHoles] },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}
