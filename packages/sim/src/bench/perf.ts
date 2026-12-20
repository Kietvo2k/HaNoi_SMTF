import type { NetworkData } from '@smtf/shared';
import type { Scenario } from '../demand/scenario.ts';
import { DT } from '../engine/params.ts';
import { createSim } from '../engine/sim.ts';

// Benchmark hiệu năng (spec mục 9: 3.000 xe, ≥ 10× thời gian thật). Đồng hồ được truyền vào: sim không gọi API thời gian.
export const PERF_VEHICLES = 3000;
export const PERF_SIM_SECONDS = 600;
export const PERF_MIN_FACTOR_NODE = 20; // Node phải nhanh gấp đôi ngưỡng spec vì Worker trình duyệt chậm hơn
export const PERF_MIN_FACTOR_SPEC = 10;

/** Kịch bản thử tải: lấy OD của kịch bản gốc nhân đôi, nạp sẵn 3.600 xe (dư 20% so với 3.000). */
export function loadTestScenario(base: Scenario): Scenario {
  return {
    ...base, id: 'thu-tai-3000', name: 'Thử tải 3.000 xe',
    description: `Thử hiệu năng: OD của "${base.name}" × 2, nạp sẵn 3.600 xe.`,
    od: base.od.map((r) => ({ ...r, vehPerHour: r.vehPerHour * 2 })), warmStartVehicles: 3600,
  };
}

export interface PerfOptions { network: NetworkData; scenario: Scenario; vehicles: number; simSeconds: number; seed: number; now: () => number }
export interface PerfResult {
  steps: number; simSeconds: number; wallMs: number; realtimeFactor: number; msPerStep: number;
  minActive: number; meanActive: number; guidedActive: number;
}

/** Chạy giữ số xe trên mạng ≥ `vehicles` (bù bằng nạp sẵn mỗi bước, tính cả thời gian bù vào phép đo). */
export function runPerfBenchmark(o: PerfOptions): PerfResult {
  const sim = createSim({ network: o.network, scenario: o.scenario, seed: o.seed, warmStart: false });
  const topUp = (): void => {
    const missing = o.vehicles - sim.state.store.count;
    if (missing > 0) sim.prefill(missing); // có onPlace: gán dest/app như xe sinh thật → 30% app đi qua định tuyến
  };
  topUp();
  const steps = Math.round(o.simSeconds / DT);
  let minActive = Infinity;
  let sumActive = 0;
  const t0 = o.now();
  for (let k = 0; k < steps; k++) {
    sim.step();
    topUp();
    const a = sim.state.store.count;
    minActive = Math.min(minActive, a);
    sumActive += a;
  }
  const wallMs = Math.max(o.now() - t0, 1e-6);
  const s = sim.state.store;
  let guidedActive = 0;
  for (let i = 0; i < s.cap; i++) if (s.alive[i] && s.app[i] === 1) guidedActive++;
  return {
    steps, simSeconds: steps * DT, wallMs, realtimeFactor: (steps * DT * 1000) / wallMs,
    msPerStep: wallMs / steps, minActive, meanActive: sumActive / steps, guidedActive,
  };
}
