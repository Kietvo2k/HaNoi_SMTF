import { describe, expect, it } from 'vitest';
import { parseScenario, GATES, makeGridNetwork } from '@smtf/sim';
import { BENCH_MODES, runOnce } from './harness.ts';

const grid = makeGridNetwork({ cols: 2, rows: 2, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const scenario = parseScenario({
  id: 'luoi-bench', name: 'Lưới bench', description: 'Thử benchmark', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 150 }))),
  closedStreets: [], warmStartVehicles: 30,
});

describe('runOnce', () => {
  it('ba chế độ đều cho KPI hữu hạn, xe né kẹt = 0 khi chưa có M3', () => {
    expect(BENCH_MODES).toEqual(['fixed', 'actuated', 'max-pressure']);
    for (const mode of BENCH_MODES) {
      const s = runOnce({ network: grid, scenario, mode, seed: 3, simSeconds: 60 });
      expect(s.avgWaitS).not.toBeNull();
      expect(s.avgWaitS!).toBeGreaterThanOrEqual(0);
      expect(s.maxQueue).toBeGreaterThanOrEqual(0);
      expect(s.throughputPcuPerMin).toBeGreaterThan(0);
      expect(s.avgTripS).not.toBeNull();
      expect(s.avoidedJams).toBe(0);
    }
  });

  it('cùng seed cùng kết quả; cùng seed khác chế độ trên lưới có đèn cho KPI khác nhau', () => {
    const a = runOnce({ network: grid, scenario, mode: 'max-pressure', seed: 5, simSeconds: 60 });
    const b = runOnce({ network: grid, scenario, mode: 'max-pressure', seed: 5, simSeconds: 60 });
    expect(b).toEqual(a);
    const c = runOnce({ network: grid, scenario, mode: 'fixed', seed: 5, simSeconds: 60 });
    expect(c).not.toEqual(a);
    expect(c.avgWaitS).not.toBeCloseTo(a.avgWaitS!, 6);
  });

  it('từ chối seed hoặc thời gian sai', () => {
    expect(() => runOnce({ network: grid, scenario, mode: 'fixed', seed: -1, simSeconds: 60 })).toThrow('Seed');
    expect(() => runOnce({ network: grid, scenario, mode: 'fixed', seed: 1, simSeconds: 0 })).toThrow('Thời gian');
  });
});
