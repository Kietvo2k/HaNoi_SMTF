import { loadNetwork } from '@smtf/network';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import { parseScenario } from '../demand/scenario.ts';
import { createSim } from '../engine/sim.ts';
import { PERF_MIN_FACTOR_NODE, PERF_SIM_SECONDS, PERF_VEHICLES, loadTestScenario, runPerfBenchmark } from './perf.ts';

describe('benchmark hiệu năng (bản rút gọn trong pnpm check)', () => {
  it(`${PERF_VEHICLES} xe trên mạng Hồ Gươm chạy ≥ ${PERF_MIN_FACTOR_NODE}× thời gian thật trong Node`, () => {
    const r = runPerfBenchmark({
      network: loadNetwork(networkJson as unknown), scenario: loadTestScenario(parseScenario(sangJson)),
      vehicles: PERF_VEHICLES, simSeconds: PERF_SIM_SECONDS, seed: 1, now: () => performance.now(),
    });
    console.log(`Hiệu năng: ${r.realtimeFactor.toFixed(1)}× thời gian thật, ${r.msPerStep.toFixed(2)} ms/bước, xe ít nhất ${r.minActive}, app ${r.guidedActive}`);
    expect(r.steps).toBe(1200);
    expect(r.minActive).toBeGreaterThanOrEqual(PERF_VEHICLES);
    expect(r.guidedActive).toBeGreaterThanOrEqual(Math.floor(0.2 * PERF_VEHICLES));
    expect(r.realtimeFactor).toBeGreaterThanOrEqual(PERF_MIN_FACTOR_NODE);
  }, 60_000);

  it('kịch bản thử tải: OD × 2 và nạp sẵn 3.600 xe', () => {
    const base = parseScenario(sangJson);
    const t = loadTestScenario(base);
    expect(t.id).toBe('thu-tai-3000');
    expect(t.warmStartVehicles).toBe(3600);
    expect(t.od[0]!.vehPerHour).toBe(base.od[0]!.vehPerHour * 2);
  });

  it('prefill qua Sim gán dest và app như xe sinh thật (khoảng 30% app)', () => {
    const sim = createSim({
      network: loadNetwork(networkJson as unknown), scenario: loadTestScenario(parseScenario(sangJson)),
      seed: 1, warmStart: false,
    });
    const placed = sim.prefill(300);
    expect(placed).toBe(300);
    const s = sim.state.store;
    let app = 0;
    for (let i = 0; i < s.cap; i++) if (s.alive[i]) {
      expect(s.dest[i]).toBeGreaterThanOrEqual(0);
      if (s.app[i] === 1) app++;
    }
    expect(app).toBeGreaterThanOrEqual(Math.floor(0.2 * placed));
    expect(app).toBeLessThanOrEqual(Math.ceil(0.4 * placed));
  }, 30_000);
});
