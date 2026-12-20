import type { Basemap, LonLat, NetworkData, Rules } from '@smtf/shared';
import { buildBasemap } from './basemap.ts';
import { buildGraph, type Bbox } from './build-graph.ts';
import { buildMovements } from './movements.ts';
import { indexOsm, type OsmElement } from './osm.ts';
import { buildPhases } from './phases.ts';
import { parseRestrictions } from './restrictions.ts';
import { largestScc } from './scc.ts';
import { markSignals } from './signals.ts';
import { validateNetwork } from './validate.ts';

export interface BuildOptions { area: string; bbox: Bbox; signalRadiusM?: number }

export function buildNetwork(elements: readonly OsmElement[], rules: Rules, opts: BuildOptions): { network: NetworkData; basemap: Basemap } {
  const index = indexOsm(elements);
  const raw = buildGraph(index, opts.bbox);
  const boundary = new Set(raw.nodes.filter((n) => n.boundary).map((n) => n.id));
  const interior = raw.nodes.filter((n) => !n.boundary).map((n) => n.id);
  const inner = new Set(interior);
  const core = largestScc(interior, raw.edges.filter((e) => inner.has(e.from) && inner.has(e.to)));
  // Giữ lõi liên thông, cùng cạnh nối lõi với nút biên (cửa vào/ra của khu).
  const edges = raw.edges.filter((e) =>
    (core.has(e.from) && core.has(e.to))
    || (core.has(e.from) && boundary.has(e.to))
    || (boundary.has(e.from) && core.has(e.to)));
  const used = new Set(edges.flatMap((e) => [e.from, e.to]));
  const signalPoints: LonLat[] = [...index.nodes.values()]
    .filter((n) => n.tags?.highway === 'traffic_signals')
    .map((n) => [n.lon, n.lat]);
  const nodes = markSignals(raw.nodes.filter((n) => used.has(n.id)), edges, signalPoints, opts.signalRadiusM ?? 25);
  const movements = buildMovements(nodes, edges, parseRestrictions(index.relations), rules);
  const phases = buildPhases(nodes, edges, movements);
  const network: NetworkData = {
    version: 1, area: opts.area, bbox: [opts.bbox[0], opts.bbox[1], opts.bbox[2], opts.bbox[3]],
    nodes, edges, movements, phases,
  };
  const errors = validateNetwork(network, rules);
  if (errors.length > 0) {
    throw new Error(`Mạng đường không hợp lệ (${errors.length} lỗi):\n- ${errors.slice(0, 30).join('\n- ')}`);
  }
  return { network, basemap: buildBasemap(index) };
}
