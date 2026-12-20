import type { NetworkData, SimKpi } from '@smtf/shared';
import { DT, createSim, type Scenario } from '@smtf/sim';

// Một lần chạy benchmark: một chế độ đèn, một kịch bản, một seed, thời gian mô phỏng cố định.
export const BENCH_MODES = ['fixed', 'actuated', 'max-pressure'] as const;
export type BenchMode = (typeof BENCH_MODES)[number];

export interface Sample extends SimKpi {
  avgTripS: number | null;
}

export interface RunOnceOptions {
  network: NetworkData;
  scenario: Scenario;
  mode: BenchMode;
  seed: number;
  simSeconds: number;
}

export function runOnce(o: RunOnceOptions): Sample {
  if (!Number.isInteger(o.seed) || o.seed < 0) throw new Error(`Seed không hợp lệ: ${o.seed}`);
  if (!(o.simSeconds > 0)) throw new Error(`Thời gian mô phỏng phải > 0, nhận ${o.simSeconds}`);
  const sim = createSim({ network: o.network, scenario: o.scenario, seed: o.seed, signalMode: o.mode });
  sim.step(Math.round(o.simSeconds / DT));
  const c = sim.counters();
  return { ...c.kpi, avgTripS: c.avgTripS };
}
