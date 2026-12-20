import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { LIGHT_GREEN, LIGHT_RED } from './params.ts';
import { createSim } from './sim.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';

const grid = makeGridNetwork({ cols: 4, rows: 4, blockM: 120, lanes: 2, speedKmh: 40, signals: true });
const scenario = parseScenario({
  id: 'luoi-emg', name: 'Lưới cứu thương', description: 'Lưới thử cứu thương', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 600 }))),
  closedStreets: [], warmStartVehicles: 150,
});

function stepAndCheck(sim: ReturnType<typeof createSim>, n: number, onStep?: () => void): void {
  const ctrls = sim.runtime.system.controllers;
  let prev: number[][] = ctrls.map(() => new Array<number>(0).fill(-1));
  // Khởi tạo trạng thái đèn hiện tại từ view để kiểm chuyển pha kể từ bước sau.
  prev = sim.signalView().controllers.map((c) => c.groups.map((g) => g.state));
  for (let k = 0; k < n; k++) {
    sim.step();
    onStep?.();
    const view = sim.signalView();
    view.controllers.forEach((c, ci) => {
      const now = c.groups.map((g) => g.state);
      const prevStates = prev[ci]!;
      const greens = now.filter((s) => s === LIGHT_GREEN).length;
      expect(greens).toBeLessThanOrEqual(1); // không hai pha xung đột cùng xanh
      for (let g = 0; g < now.length; g++) {
        if (now[g] === LIGHT_GREEN && prevStates[g] !== LIGHT_GREEN) {
          for (let h = 0; h < now.length; h++) {
            if (h !== g) expect(prevStates[h]).not.toBe(LIGHT_GREEN);
          }
        }
        if (prevStates[g] === LIGHT_GREEN && now[g] !== LIGHT_GREEN) expect(now[g]).not.toBe(LIGHT_RED); // không nhảy xanh→đỏ
      }
      prev[ci] = now;
    });
  }
}

describe('xe cứu thương trong sim', () => {
  it('spawnEmergency từ chối nút lạ/trùng; nút hợp lệ đặt xe, chạy tới đích và ghi thời gian đến', () => {
    const sim = createSim({ network: grid, scenario, seed: 4 });
    expect(() => sim.spawnEmergency('khong-co', 'bN0')).toThrow('Không có nút nguồn');
    expect(() => sim.spawnEmergency('bS0', 'khong-co')).toThrow('Không có nút đích');
    expect(() => sim.spawnEmergency('bS0', 'bS0')).toThrow('phải khác nhau');
    const rec = sim.spawnEmergency('bS0', 'bN0');
    expect(rec.fromNode).toBe('bS0');
    expect(rec.estPriorityS).toBeGreaterThan(0);
    expect(rec.estNoPriorityS).toBeGreaterThanOrEqual(0);
    stepAndCheck(sim, 1500);
    const done = sim.emergencies.recordByVehicle(rec.vehicleId)!;
    expect(done.arrivalS).not.toBeNull();
    expect(done.travelS!).toBeGreaterThan(0);
    expect(done.travelS!).toBeCloseTo(done.arrivalS! - done.spawnTimeS, 9);
    expect(sim.emergencyView().latest?.vehicleId).toBe(rec.vehicleId);
  }, 30_000);

  it('ưu tiên bật: có yêu cầu chuyển xanh trước, an toàn vàng/đỏ, đến nơi thì hết yêu cầu; tắt: không yêu cầu', () => {
    const sim = createSim({ network: grid, scenario, seed: 4, signalMode: 'max-pressure' });
    stepAndCheck(sim, 200);
    const rec = sim.spawnEmergency('bS0', 'bN0');
    let preempted = 0;
    stepAndCheck(sim, 1200, () => {
      const v = sim.emergencyView();
      if (v.preemptions.length > 0) preempted++;
    });
    expect(preempted).toBeGreaterThan(0);
    expect(sim.emergencies.recordByVehicle(rec.vehicleId)!.arrivalS).not.toBeNull();
    sim.step();
    expect(sim.emergencyView().preemptions).toEqual([]);

    const off = createSim({ network: grid, scenario, seed: 4, signalMode: 'max-pressure', emergencyPriority: false });
    stepAndCheck(off, 200);
    const rec2 = off.spawnEmergency('bS0', 'bN0');
    let anyPreempt = 0;
    stepAndCheck(off, 1600, () => { if (off.emergencyView().preemptions.length > 0) anyPreempt++; });
    expect(anyPreempt).toBe(0);
    expect(off.emergencies.recordByVehicle(rec2.vehicleId)!.arrivalS).not.toBeNull();
    off.setEmergencyPriority(true);
    expect(off.emergencies.priorityEnabled).toBe(true);
  }, 40_000);
});
