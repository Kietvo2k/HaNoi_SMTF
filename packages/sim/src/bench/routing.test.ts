import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { compareOnOff, runRoutingBenchmark, runRoutingSuite, type RoutingBenchResult } from './routing.ts';
import { summarize, tCritical95 } from './stats.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 120, lanes: 2, speedKmh: 36, signals: true });
const scenario = parseScenario({
  id: 'luoi-bench', name: 'Lưới bench', description: 'Lưới thử benchmark', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 600 }))),
  closedStreets: [], warmStartVehicles: 80,
});

describe('thống kê benchmark', () => {
  it('trung bình mẫu, độ lệch chuẩn mẫu và KTC 95% theo phân phối t', () => {
    const s = summarize([10, 12, 14, 16]);
    expect(s.mean).toBe(13);
    expect(s.sd).toBeCloseTo(Math.sqrt(20 / 3), 12);
    expect(s.se).toBeCloseTo(Math.sqrt(20 / 3) / 2, 12);
    expect(s.ci95[0]).toBeCloseTo(13 - 3.182 * s.se, 12);
    expect(s.ci95[1]).toBeCloseTo(13 + 3.182 * s.se, 12);
    expect(tCritical95(1)).toBeCloseTo(12.706, 6);
    expect(tCritical95(9)).toBeCloseTo(2.262, 6);
    expect(tCritical95(60)).toBe(1.96);
    expect(() => summarize([])).toThrow();
    expect(() => summarize([Number.NaN])).toThrow();
  });

  it('so sánh ghép cặp ON − OFF: dấu, số seed thắng, lệch seed ném lỗi; KTC ghép cặp cho arrived', () => {
    const mk = (mode: 'on' | 'off', seed: number, avg: number, arrived: number): RoutingBenchResult => ({
      mode, seed, simSeconds: 600, avgTripS: avg, arrived, spawned: arrived, active: 0, avoided: 0, reports: [],
    });
    const p = compareOnOff(
      [mk('on', 1, 100, 110), mk('on', 2, 98, 100), mk('on', 3, 101, 105)],
      [mk('off', 1, 104, 100), mk('off', 2, 103, 100), mk('off', 3, 100, 106)],
    );
    expect(p.diff.mean).toBeCloseTo((-4 - 5 + 1) / 3, 12);
    expect(p.wins).toBe(2);
    expect(p.seeds).toBe(3);
    expect(p.arrived.diff.mean).toBeCloseTo((10 + 0 - 1) / 3, 12);
    expect(p.arrived.wins).toBe(1); // ON nhiều xe đến hơn ở 1 seed
    expect(p.arrived.diff.ci95[0]).toBeLessThanOrEqual(p.arrived.diff.mean);
    expect(p.arrived.diff.ci95[1]).toBeGreaterThanOrEqual(p.arrived.diff.mean);
    expect(() => compareOnOff([mk('on', 1, 1, 1)], [mk('off', 2, 1, 1)])).toThrow('Lệch seed');
  });
});

describe('benchmark định tuyến rút gọn (pnpm check)', () => {
  it('chạy được cả 4 chế độ (kể cả off-full), tất định theo seed, có arrived/active; không ghim kết quả thắng', () => {
    const a = runRoutingBenchmark({ network: grid, scenario, seed: 4, simSeconds: 90, mode: 'on' });
    const b = runRoutingBenchmark({ network: grid, scenario, seed: 4, simSeconds: 90, mode: 'on' });
    expect(a.avgTripS).toBe(b.avgTripS);
    expect(a.avoided).toBe(b.avoided);
    expect(a.simSeconds).toBe(90);
    expect(a.arrived).toBeGreaterThan(0);
    expect(a.avgTripS).toBeGreaterThan(10);
    const off = runRoutingBenchmark({ network: grid, scenario, seed: 4, simSeconds: 90, mode: 'off' });
    const offFull = runRoutingBenchmark({ network: grid, scenario, seed: 4, simSeconds: 90, mode: 'off-full' });
    const stat = runRoutingBenchmark({ network: grid, scenario, seed: 4, simSeconds: 90, mode: 'static' });
    expect(stat.avoided).toBe(0);
    expect(off.arrived).toBeGreaterThan(0);
    expect(offFull.arrived).toBeGreaterThan(0);
    expect(offFull.active).toBeGreaterThan(0);
    const suite = runRoutingSuite(grid, scenario, [1, 2], 90);
    expect(suite.results).toHaveLength(8);
    expect(suite.summary.onOff.seeds).toBe(2);
    expect(suite.summary.onOffFull.seeds).toBe(2);
    expect(suite.summary.arrived['off-full'].n).toBe(2);
    expect(suite.summary.active.on.n).toBe(2);
    expect(suite.summary.modes.static.n).toBe(2);
    expect(suite.summary.modes.on.ci95[0]).toBeLessThanOrEqual(suite.summary.modes.on.ci95[1]);
    expect(suite.summary.onOff.arrived.diff.ci95[0]).toBeLessThanOrEqual(suite.summary.onOff.arrived.diff.ci95[1]);
  });
});
