import type { NetworkData } from '@smtf/shared';
import type { Scenario } from '@smtf/sim';
import { runOnce, type BenchMode, type Sample } from './harness.ts';
import { summarizeScenario, type ScenarioSummary } from './report.ts';

export interface ScenarioInput { id: string; name: string; scenario: Scenario }
export interface BenchConfig {
  seeds: readonly number[];
  simSeconds: number;
  modes: readonly BenchMode[];
  onProgress?: (done: number, total: number, scenarioId: string, mode: BenchMode, seed: number) => void;
}

export interface BenchResult { summaries: ScenarioSummary[]; raw: Array<{ scenarioId: string; mode: BenchMode; seed: number; sample: Sample }> }

/** Chạy mỗi chế độ trên mọi seed × mọi kịch bản (spec mục 5.6), tổng hợp KPI kèm KTC 95%. */
export function runBenchmark(network: NetworkData, scenarios: readonly ScenarioInput[], cfg: BenchConfig): BenchResult {
  if (cfg.seeds.length < 2) throw new Error('Benchmark cần ít nhất 2 seed để tính khoảng tin cậy');
  if (cfg.modes.length === 0) throw new Error('Benchmark cần ít nhất một chế độ đèn');
  const raw: BenchResult['raw'] = [];
  const summaries: ScenarioSummary[] = [];
  const total = scenarios.length * cfg.modes.length * cfg.seeds.length;
  let done = 0;
  for (const sc of scenarios) {
    const byMode = cfg.modes.map((mode) => {
      const samples = cfg.seeds.map((seed) => {
        const sample = runOnce({ network, scenario: sc.scenario, mode, seed, simSeconds: cfg.simSeconds });
        raw.push({ scenarioId: sc.id, mode, seed, sample });
        done++;
        cfg.onProgress?.(done, total, sc.id, mode, seed);
        return sample;
      });
      return { mode, samples };
    });
    summaries.push(summarizeScenario(sc.id, sc.name, byMode));
  }
  return { summaries, raw };
}
