import { haversineM, type NetEdge, type NetNode } from '@smtf/shared';
import { isDrivable, type OsmIndex, type OsmWay } from './osm.ts';
import { directions, lanesFor, speedKmh } from './way-attrs.ts';

export type Bbox = readonly [number, number, number, number];
export interface RawGraph { nodes: NetNode[]; edges: NetEdge[] }

export const inBbox = (b: Bbox, lon: number, lat: number): boolean =>
  lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

function usageCount(ways: readonly OsmWay[]): Map<number, number> {
  const usage = new Map<number, number>();
  for (const w of ways) for (const id of new Set(w.nodes)) usage.set(id, (usage.get(id) ?? 0) + 1);
  return usage;
}

export function buildGraph(index: OsmIndex, bbox: Bbox): RawGraph {
  const ways = index.ways.filter(isDrivable);
  const usage = usageCount(ways);
  const nodes = new Map<string, NetNode>();
  const edges: NetEdge[] = [];
  const coordOf = (wayId: number, id: number): [number, number] => {
    const n = index.nodes.get(id);
    if (!n) throw new Error(`Thiếu node OSM ${id} của way ${wayId}`);
    return [n.lon, n.lat];
  };
  const addNode = (osmId: number, c: [number, number]): void => {
    const id = `n${osmId}`;
    if (!nodes.has(id)) nodes.set(id, { id, osmId, lon: c[0], lat: c[1], signal: false, boundary: !inBbox(bbox, c[0], c[1]) });
  };

  for (const w of ways) {
    const tags = w.tags ?? {};
    const dir = directions(tags);
    const last = w.nodes.length - 1;
    let start = 0;
    let seg = 0;
    for (let i = 1; i <= last; i++) {
      if (i !== last && (usage.get(w.nodes[i]!) ?? 0) < 2) continue;
      const ids = w.nodes.slice(start, i + 1);
      const coords = ids.map((id) => coordOf(w.id, id));
      const a = coords[0]!;
      const b = coords[coords.length - 1]!;
      if (inBbox(bbox, a[0], a[1]) || inBbox(bbox, b[0], b[1])) {
        const fromOsm = ids[0]!;
        const toOsm = ids[ids.length - 1]!;
        addNode(fromOsm, a);
        addNode(toOsm, b);
        const lengthM = coords.slice(1).reduce((sum, c, k) => sum + haversineM(coords[k]!, c), 0);
        const base = { osmWayId: w.id, name: tags.name ?? '', highway: tags.highway ?? '', speedKmh: speedKmh(tags), lengthM };
        if (fromOsm !== toOsm && dir.forward) {
          edges.push({ ...base, id: `${w.id}:${seg}:f`, from: `n${fromOsm}`, to: `n${toOsm}`, lanes: lanesFor(tags, 'forward'), coords });
        }
        if (fromOsm !== toOsm && dir.backward) {
          edges.push({ ...base, id: `${w.id}:${seg}:b`, from: `n${toOsm}`, to: `n${fromOsm}`, lanes: lanesFor(tags, 'backward'), coords: [...coords].reverse() });
        }
      }
      start = i;
      seg++;
    }
  }
  return { nodes: [...nodes.values()].sort((x, y) => x.osmId - y.osmId), edges };
}
