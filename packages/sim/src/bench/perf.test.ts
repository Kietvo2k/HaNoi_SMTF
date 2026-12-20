import { loadNetwork } from '@smtf/network';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import { parseScenario } from '../demand/scenario.ts';
import { PERF_MIN_FACTOR_NODE, PERF_SIM_SECONDS, PERF_VEHICLES, loadTestScenario, runPerfBenchmark } from './perf.ts';

describe('benchmark hiệu năng (bản rút gọn trong pnpm check)', () => {
  it(`${PERF_VEHICLES} xe trên mạng Hồ Gươm chạy ≥ ${PERF_MIN_FACTOR_NODE}× thời gian thật trong Node`, () => {
    const r = runPerfBenchmark({
      network: loadNetwork(networkJson as unknown), scenario: loadTestScenario(parseScenario(sangJson)),
      vehicles: PERF_VEHICLES, simSeconds: PERF_SIM_SECONDS, seed: 1, now: () => performance.now(),
    });
    console.log(`Hiệu năng: ${r.realtimeFactor.toFixed(1)}× thời gian thật, ${r.msPerStep.toFixed(2)} ms/bước, xe ít nhất ${r.minActive}`);
    expect(r.steps).toBe(1200);
    expect(r.minActive).toBeGreaterThanOrEqual(PERF_VEHICLES);
    expect(r.realtimeFactor).toBeGreaterThanOrEqual(PERF_MIN_FACTOR_NODE);
  }, 60_000);

  it('kịch bản thử tải: OD × 2 và nạp sẵn 3.600 xe', () => {
    const base = parseScenario(sangJson);
    const t = loadTestScenario(base);
    expect(t.id).toBe('thu-tai-3000');
    expect(t.warmStartVehicles).toBe(3600);
    expect(t.od[0]!.vehPerHour).toBe(base.od[0]!.vehPerHour * 2);
  });
});
