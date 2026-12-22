import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { conservation, findOverlaps, laneConsistency } from '../engine/invariants.ts';
import { createSim } from '../engine/sim.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';

// Lưới 4×4 ô ngắn, một làn, quá tải: trước khi có gỡ khoá chết, cả lưới đứng vĩnh viễn (không xe nào tới đích).
const grid = makeGridNetwork({ cols: 4, rows: 4, blockM: 60, lanes: 1, speedKmh: 40, signals: true });
const scenario = parseScenario({
  id: 'qua-tai', name: 'Quá tải', description: 'Mọi cặp cửa 900 xe/giờ', source: 'giả định cho test',
  mix: { motorbike: 0.5, car: 0.47, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 900 }))),
  closedStreets: [], warmStartVehicles: 100,
});

describe('gỡ khoá chết', () => {
  it('lưới quá tải vẫn có xe tới đích ở 600 s cuối, giữ bất biến và tất định', () => {
    const run = () => {
      const sim = createSim({ network: grid, scenario, seed: 3 });
      sim.step(3600);
      const at = sim.counters().arrived;
      sim.step(1200);
      return { sim, late: sim.counters().arrived - at };
    };
    const a = run();
    expect(a.late).toBeGreaterThan(100);
    expect(conservation(a.sim.state).ok).toBe(true);
    expect(findOverlaps(a.sim.state)).toEqual([]);
    expect(laneConsistency(a.sim.net, a.sim.state, a.sim.demand.routes)).toEqual([]);
    expect(run().sim.hash()).toBe(a.sim.hash());
  }, 60_000);
});
