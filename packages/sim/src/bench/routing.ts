import type { NetworkData, RoutingReport } from '@smtf/shared';
import type { Scenario } from '../demand/scenario.ts';
import { DT } from '../engine/params.ts';
import { createSim } from '../engine/sim.ts';
import type { AntiHerding } from '../routing/reroute.ts';
import { summarize, type Summary } from './stats.ts';

// Benchmark M3 (spec mục 5.6, 9): so thời gian chuyến trung bình có/không chống bầy đàn.
// Cùng kịch bản, cùng seed, cùng OD và cùng tỉ lệ xe có app; chỉ công tắc chống bầy đàn đổi.
// off: tắt cơ chế tải ảo (giữ logit + trần như luật chu kỳ); off-full: tắt cả 4 cờ (logit, shuffle, cap, virtualLoad).
export type RoutingBenchMode = 'on' | 'off' | 'off-full' | 'static';
const OFF_FULL_FLAGS: AntiHerding = Object.freeze({ logit: false, shuffle: false, cap: false, virtualLoad: false });

export interface RoutingBenchOptions {
  network: NetworkData;
  scenario: Scenario;
  seed: number;
  simSeconds: number;
  mode: RoutingBenchMode;
  guidanceShare?: number;
}

export interface RoutingBenchResult {
  mode: RoutingBenchMode;
  seed: number;
  simSeconds: number;
  avgTripS: number;
  arrived: number;
  spawned: number;
  active: number;
  avoided: number;
  reports: RoutingReport[];
}

export function runRoutingBenchmark(o: RoutingBenchOptions): RoutingBenchResult {
  const reports: RoutingReport[] = [];
  const share = o.mode === 'static' ? 0 : (o.guidanceShare ?? 0.3);
  const antiHerding = o.mode === 'on' || o.mode === 'static';
  const sim = createSim({
    network: o.network, scenario: o.scenario, seed: o.seed,
    guidanceShare: share, antiHerding,
    ...(o.mode === 'off-full' ? { antiHerdingFlags: OFF_FULL_FLAGS } : {}),
    onRoutingReport: (r) => reports.push(r),
  });
  const steps = Math.round(o.simSeconds / DT);
  if (!Number.isInteger(steps) || steps < 1) throw new Error(`Số giây mô phỏng không hợp lệ: ${o.simSeconds}`);
  sim.step(steps);
  const c = sim.counters();
  if (c.avgTripS === null) throw new Error(`Benchmark seed ${o.seed}: chưa có xe nào đến nơi sau ${o.simSeconds} s`);
  return {
    mode: o.mode, seed: o.seed, simSeconds: c.timeS, avgTripS: c.avgTripS, arrived: c.arrived,
    spawned: c.spawned, active: c.active, avoided: reports.at(-1)?.avoided ?? 0, reports,
  };
}

export interface PairedMetric {
  on: Summary;
  off: Summary;
  diff: Summary; // ON − OFF (hoặc ON − OFF_FULL) theo từng seed
  wins: number;  // số seed ON tốt hơn: thời gian chuyến nhỏ hơn, arrived lớn hơn
}

export interface PairedComparison extends PairedMetric {
  seeds: number;
  arrived: PairedMetric; // ghép cặp cho số xe arrived
}

function pairedMetric(
  on: readonly RoutingBenchResult[], off: readonly RoutingBenchResult[],
  pick: (r: RoutingBenchResult) => number, higherIsBetter: boolean,
): PairedMetric {
  if (on.length !== off.length || on.length === 0) throw new Error('Cần hai dãy kết quả ON/OFF cùng độ dài > 0');
  const diffs = on.map((r, i) => {
    if (off[i]!.seed !== r.seed) throw new Error(`Lệch seed giữa ON (${r.seed}) và OFF (${off[i]!.seed})`);
    return pick(r) - pick(off[i]!);
  });
  return {
    on: summarize(on.map(pick)), off: summarize(off.map(pick)), diff: summarize(diffs),
    wins: diffs.filter((d) => (higherIsBetter ? d > 0 : d < 0)).length,
  };
}

export function compareOnOff(on: readonly RoutingBenchResult[], off: readonly RoutingBenchResult[]): PairedComparison {
  const trip = pairedMetric(on, off, (r) => r.avgTripS, false);
  return {
    ...trip,
    seeds: on.length,
    arrived: pairedMetric(on, off, (r) => r.arrived, true),
  };
}

export interface RoutingBenchSummary {
  modes: Record<RoutingBenchMode, Summary>;
  arrived: Record<RoutingBenchMode, Summary>;
  active: Record<RoutingBenchMode, Summary>;
  avoided: Record<RoutingBenchMode, Summary>;
  onOff: PairedComparison;
  onOffFull: PairedComparison;
}

/** Chạy mọi seed cho từng chế độ, ghép cặp theo seed. */
export function runRoutingSuite(
  network: NetworkData, scenario: Scenario, seeds: readonly number[], simSeconds: number,
  modes: readonly RoutingBenchMode[] = ['on', 'off', 'off-full', 'static'], run: typeof runRoutingBenchmark = runRoutingBenchmark,
): { results: RoutingBenchResult[]; summary: RoutingBenchSummary } {
  const results: RoutingBenchResult[] = [];
  const byMode: Record<RoutingBenchMode, RoutingBenchResult[]> = { on: [], off: [], 'off-full': [], static: [] };
  for (const seed of seeds) {
    for (const mode of modes) {
      const r = run({ network, scenario, seed, simSeconds, mode });
      results.push(r);
      byMode[mode].push(r);
    }
  }
  const modesOut = {} as Record<RoutingBenchMode, Summary>;
  const arrived = {} as Record<RoutingBenchMode, Summary>;
  const active = {} as Record<RoutingBenchMode, Summary>;
  const avoided = {} as Record<RoutingBenchMode, Summary>;
  for (const mode of modes) {
    modesOut[mode] = summarize(byMode[mode].map((r) => r.avgTripS));
    arrived[mode] = summarize(byMode[mode].map((r) => r.arrived));
    active[mode] = summarize(byMode[mode].map((r) => r.active));
    avoided[mode] = summarize(byMode[mode].map((r) => r.avoided));
  }
  return {
    results,
    summary: {
      modes: modesOut, arrived, active, avoided,
      onOff: compareOnOff(byMode.on, byMode.off),
      onOffFull: compareOnOff(byMode.on, byMode['off-full']),
    },
  };
}
