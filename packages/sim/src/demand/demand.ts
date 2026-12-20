import { PCU, VEHICLE_CLASSES } from '@smtf/shared';
import type { SimNetwork } from '../engine/network.ts';
import { astar } from '../routing/astar.ts';
import { buildRoutingGraph, DEFAULT_TURN_PENALTIES } from '../routing/graph.ts';
import { routeFromPath } from '../routing/route-ops.ts';
import { addRoute, createRouteTable, type RouteTable } from '../routing/static-route.ts';
import { resolveGates, totalVehPerHour, type Scenario } from './scenario.ts';

// Dòng xe Poisson ở một cạnh vào; mỗi xe chọn đều một tuyến trong `routes`.
export interface DemandStream { entryEdge: number; ratePerS: number; routes: Int32Array }

export interface Demand {
  scenario: Scenario;
  streams: DemandStream[];
  routes: RouteTable;
  mixCum: Float64Array;                 // tích luỹ tỉ lệ theo mã loại xe
  avgPcu: number;                       // PCU trung bình một xe theo mix
  movementFlowPcuh: Map<string, number>; // lưu lượng giả định trên mỗi chuyển động (PCU/giờ), cho Webster
  closed: Uint8Array;
  totalVehPerHour: number;
}

export function closedMask(sn: SimNetwork, streets: readonly string[]): Uint8Array {
  const want = new Set(streets.map((s) => s.normalize('NFC')));
  const mask = new Uint8Array(sn.edgeIds.length);
  const seen = new Set<string>();
  sn.edgeName.forEach((name, e) => {
    if (want.has(name)) {
      mask[e] = 1;
      seen.add(name);
    }
  });
  for (const s of want) if (!seen.has(s)) throw new Error(`Phố "${s}" trong closedStreets không có trong mạng`);
  return mask;
}

export function compileDemand(sn: SimNetwork, scenario: Scenario): Demand {
  const closed = closedMask(sn, scenario.closedStreets);
  const gates = resolveGates(sn.source);
  const routes = createRouteTable();
  const graph = buildRoutingGraph(sn.source);
  const flowVeh = new Float64Array(sn.movementIds.length);
  const streams: DemandStream[] = [];
  const toIdx = (ids: readonly string[]): number[] => ids.map((id) => sn.edgeIndex.get(id)!).filter((e) => !closed[e]);

  for (const row of scenario.od) {
    if (row.vehPerHour <= 0) continue;
    const exits = toIdx(gates.exits[row.to]);
    const perEntry: Array<{ entry: number; ids: number[] }> = [];
    for (const entry of toIdx(gates.entries[row.from])) {
      const ids: number[] = [];
      for (const exit of exits) {
        const key = `${entry}>${exit}`;
        let id = routes.byKey.get(key);
        if (id === undefined) {
          const destNode = graph.edgeTo[exit]!;
          const res = astar(graph, { kind: 'edge', edge: entry }, destNode, {
            edgeCost: graph.t0, turnPenalty: DEFAULT_TURN_PENALTIES, closedEdges: closed,
          });
          if (!res.found) continue;
          id = addRoute(routes, key, routeFromPath(graph, res.path));
        }
        ids.push(id);
      }
      if (ids.length > 0) perEntry.push({ entry, ids });
    }
    if (perEntry.length === 0) throw new Error(`Kịch bản ${scenario.id}: cặp cửa ${row.from} → ${row.to} không có đường đi nào`);
    const rate = row.vehPerHour / 3600 / perEntry.length;
    for (const p of perEntry) {
      streams.push({ entryEdge: p.entry, ratePerS: rate, routes: Int32Array.from(p.ids) });
      for (const id of p.ids) {
        for (const m of routes.list[id]!.moves) flowVeh[m] = flowVeh[m]! + rate / p.ids.length;
      }
    }
  }

  const shares = VEHICLE_CLASSES.map((c) => scenario.mix[c]);
  const mixCum = new Float64Array(shares.length);
  shares.reduce((acc, v, i) => (mixCum[i] = acc + v), 0);
  mixCum[mixCum.length - 1] = 1;
  const avgPcu = VEHICLE_CLASSES.reduce((s, c) => s + scenario.mix[c] * PCU[c], 0);
  const movementFlowPcuh = new Map<string, number>();
  flowVeh.forEach((q, m) => {
    if (q > 0) movementFlowPcuh.set(sn.movementIds[m]!, q * 3600 * avgPcu);
  });
  return { scenario, streams, routes, mixCum, avgPcu, movementFlowPcuh, closed, totalVehPerHour: totalVehPerHour(scenario) };
}
