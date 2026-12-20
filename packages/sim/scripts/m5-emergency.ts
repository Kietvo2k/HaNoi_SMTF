import { haversineM, type NetworkData } from '@smtf/shared';
import type { Scenario } from '../src/demand/scenario.ts';
import { createSim, type Sim } from '../src/engine/sim.ts';
import { astar } from '../src/routing/astar.ts';
import { buildRoutingGraph, DEFAULT_TURN_PENALTIES } from '../src/routing/graph.ts';
import { summarizeCi, tCrit975 } from './m5-stats.ts';

// Đo tiêu chí cứu thương M5 (vòng B): warm = 600 s, 3 cặp O–D biên × 20 seed, có/không ưu tiên cùng seed.
// Seed không đến nơi được đếm riêng; KTC 95% ghép cặp dùng t đúng mọi bậc tự do (m5-stats).
export const EMG_WARM_S = 600;
export const EMG_MAX_WAIT_S = 1500;
export const EMG_SEEDS: readonly number[] = Array.from({ length: 20 }, (_, i) => i + 1);

export interface EmergencyPair { fromNode: string; toNode: string; costS: number; distanceM: number }

/** Chọn tất định tối đa 3 cặp biên: 420–700 m, A* tự do ≤ 140 s, giảm dần chi phí, `from`/`to` đôi một khác. */
export function pickEmergencyPairs(net: NetworkData, networkJson: unknown): EmergencyPair[] {
  const bset = new Set(net.nodes.filter((n) => n.boundary).map((n) => n.id));
  const byId = new Map(net.nodes.map((n) => [n.id, n]));
  const orig = [...new Set(net.edges.filter((e) => bset.has(e.from) && !bset.has(e.to)).map((e) => e.from))].sort();
  const dest = [...new Set(net.edges.filter((e) => !bset.has(e.from) && bset.has(e.to)).map((e) => e.to))].sort();
  const g = buildRoutingGraph(networkJson as never);
  const nodeIdx = new Map(net.nodes.map((n, i) => [n.id, i]));
  const cands: EmergencyPair[] = [];
  for (const a of orig) {
    for (const z of dest) {
      if (a === z) continue;
      const na = byId.get(a)!;
      const nz = byId.get(z)!;
      const distanceM = haversineM([na.lon, na.lat], [nz.lon, nz.lat]);
      if (distanceM < 420 || distanceM > 700) continue;
      const r = astar(g, { kind: 'node', node: nodeIdx.get(a)! }, nodeIdx.get(z)!, {
        edgeCost: g.t0, turnPenalty: DEFAULT_TURN_PENALTIES,
      });
      if (r.found && r.cost > 0 && r.cost <= 140) cands.push({ fromNode: a, toNode: z, costS: r.cost, distanceM });
    }
  }
  cands.sort((x, y) => y.costS - x.costS || x.fromNode.localeCompare(y.fromNode) || x.toNode.localeCompare(y.toNode));
  const chosen: EmergencyPair[] = [];
  for (const c of cands) {
    if (chosen.length >= 3) break;
    if (chosen.every((p) => p.fromNode !== c.fromNode && p.toNode !== c.toNode)) chosen.push(c);
  }
  if (chosen.length < 3) {
    for (const c of cands) {
      if (chosen.length >= 3) break;
      if (!chosen.some((p) => p.fromNode === c.fromNode && p.toNode === c.toNode)) chosen.push(c);
    }
  }
  if (chosen.length < 3) throw new Error(`cứu thương: cần 3 cặp O–D biên, chỉ có ${chosen.length}`);
  return chosen;
}

interface Row {
  fromNode: string; toNode: string; seed: number;
  on: number | null; off: number | null; d: number | null;
  offStoppedRed: boolean; onStoppedRed: boolean;
}

function waitArrival(sim: Sim, id: number): number | null {
  for (let k = 0; k < Math.round(EMG_MAX_WAIT_S / 0.5); k++) {
    sim.step(1);
    const r = sim.emergencies.recordByVehicle(id)!;
    if (r.arrivalS !== null) return r.arrivalS - r.spawnTimeS;
  }
  return null;
}

function summaryOf(ds: readonly number[]): Record<string, unknown> | null {
  const s = summarizeCi(ds);
  if (!s) return null;
  return { ...s, lowerAboveZero: s.ci95[0] > 0 };
}

export function runEmergencyBench(net: NetworkData, networkJson: unknown, scenario: Scenario) {
  const t0 = performance.now();
  const pairs = pickEmergencyPairs(net, networkJson);
  const rows: Row[] = [];
  for (const pair of pairs) {
    for (const seed of EMG_SEEDS) {
      const a = createSim({ network: net, scenario, seed, signalMode: 'max-pressure', emergencyPriority: true });
      const b = createSim({ network: net, scenario, seed, signalMode: 'max-pressure', emergencyPriority: false });
      const warmSteps = Math.round(EMG_WARM_S / 0.5);
      a.step(warmSteps);
      b.step(warmSteps);
      const ra = a.spawnEmergency(pair.fromNode, pair.toNode);
      const rb = b.spawnEmergency(pair.fromNode, pair.toNode);
      const on = waitArrival(a, ra.vehicleId);
      const off = waitArrival(b, rb.vehicleId);
      const d = on !== null && off !== null ? off - on : null;
      rows.push({
        fromNode: pair.fromNode, toNode: pair.toNode, seed, on, off, d,
        offStoppedRed: b.emergencies.recordByVehicle(rb.vehicleId)!.stoppedAtRed,
        onStoppedRed: a.emergencies.recordByVehicle(ra.vehicleId)!.stoppedAtRed,
      });
    }
  }
  const byPair = pairs.map((pair) => {
    const rs = rows.filter((r) => r.fromNode === pair.fromNode && r.toNode === pair.toNode);
    const ds = rs.map((r) => r.d).filter((x): x is number => x !== null);
    const missed = rs.filter((r) => r.d === null);
    return {
      fromNode: pair.fromNode, toNode: pair.toNode, distanceM: Math.round(pair.distanceM * 10) / 10,
      costS: Math.round(pair.costS * 100) / 100, seeds: rs.length,
      arrivedPaired: ds.length, missedOn: rs.filter((r) => r.on === null).length,
      missedOff: rs.filter((r) => r.off === null).length,
      missedSeeds: missed.map((r) => r.seed),
      summary: summaryOf(ds),
      offStoppedAtRedSeeds: rs.filter((r) => r.offStoppedRed).map((r) => r.seed),
      onStoppedAtRedSeeds: rs.filter((r) => r.onStoppedRed).map((r) => r.seed),
    };
  });
  const allDs = rows.map((r) => r.d).filter((x): x is number => x !== null);
  const missedRows = rows.filter((r) => r.d === null);
  return {
    scenario: scenario.id, warmS: EMG_WARM_S, maxWaitS: EMG_MAX_WAIT_S, seeds: [...EMG_SEEDS],
    pairs: pairs.map((p) => ({ ...p })), rows, byPair,
    overall: {
      ...summaryOf(allDs), paired: allDs.length, totalRows: rows.length,
      missedOn: rows.filter((r) => r.on === null).length,
      missedOff: rows.filter((r) => r.off === null).length,
      missedUnpaired: missedRows.length,
      missed: missedRows.map((r) => ({ fromNode: r.fromNode, toNode: r.toNode, seed: r.seed, onArrived: r.on !== null, offArrived: r.off !== null })),
    },
    tCritCheck: { df9: tCrit975(9), df19: tCrit975(19), df59: tCrit975(59) },
    wallS: Math.round((performance.now() - t0) / 100) / 10,
  };
}
