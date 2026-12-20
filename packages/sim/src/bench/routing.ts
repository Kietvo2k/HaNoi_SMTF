import type { NetworkData, RoutingReport } from '@smtf/shared';
import type { Scenario } from '../demand/scenario.ts';
import { DT } from '../engine/params.ts';
import { createSim } from '../engine/sim.ts';
import { summarize, type Summary } from './stats.ts';

// Benchmark M3 (spec mục 5.6, 9): so thời gian chuyến trung bình có/không chống bầy đàn.
// Cùng kịch bản, cùng seed, cùng OD và cùng tỉ lệ xe có app; chỉ công tắc chống bầy đàn đổi.
export type RoutingBenchMode = 'on' | 'off' | 'static';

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
  const sim = createSim({
    network: o.network, scenario: o.scenario, seed: o.seed,
    guidanceShare: share, antiHerding: o.mode !== 'off',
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

export interface PairedComparison {
  on: Summary;
  off: Summary;
  diff: Summary; // ON − OFF theo từng seed (âm = ON nhanh hơn)
  wins: number;  // số seed ON nhanh hơn OFF
  seeds: number;
}

export function compareOnOff(on: readonly RoutingBenchResult[], off: readonly RoutingBenchResult[]): PairedComparison {
  if (on.length !== off.length || on.length === 0) throw new Error('Cần hai dãy kết quả ON/OFF cùng độ dài > 0');
  const onVals = on.map((r) => r.avgTripS);
  const offVals = off.map((r) => r.avgTripS);
  const diffs = on.map((r, i) => {
    if (off[i]!.seed !== r.seed) throw new Error(`Lệch seed giữa ON (${r.seed}) và OFF (${off[i]!.seed})`);
    return r.avgTripS - off[i]!.avgTripS;
  });
  return {
    on: summarize(onVals), off: summarize(offVals), diff: summarize(diffs),
    wins: diffs.filter((d) => d < 0).length, seeds: diffs.length,
  };
}

export interface RoutingBenchSummary {
  modes: Record<RoutingBenchMode, Summary>;
  avoided: Record<RoutingBenchMode, Summary>;
  onOff: PairedComparison;
}

/** Chạy mọi seed cho từng chế độ, ghép cặp theo seed. */
export function runRoutingSuite(
  network: NetworkData, scenario: Scenario, seeds: readonly number[], simSeconds: number,
  modes: readonly RoutingBenchMode[] = ['on', 'off', 'static'], run: typeof runRoutingBenchmark = runRoutingBenchmark,
): { results: RoutingBenchResult[]; summary: RoutingBenchSummary } {
  const results: RoutingBenchResult[] = [];
  const byMode: Record<RoutingBenchMode, RoutingBenchResult[]> = { on: [], off: [], static: [] };
  for (const seed of seeds) {
    for (const mode of modes) {
      const r = run({ network, scenario, seed, simSeconds, mode });
      results.push(r);
      byMode[mode].push(r);
    }
  }
  const modesOut = {} as Record<RoutingBenchMode, Summary>;
  const avoided = {} as Record<RoutingBenchMode, Summary>;
  for (const mode of modes) {
    modesOut[mode] = summarize(byMode[mode].map((r) => r.avgTripS));
    avoided[mode] = summarize(byMode[mode].map((r) => r.avoided));
  }
  return {
    results,
    summary: {
      modes: modesOut, avoided,
      onOff: compareOnOff(byMode.on, byMode.off),
    },
  };
}
