import type { RoutingReport } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { conservation, findOverlaps, laneConsistency } from '../engine/invariants.ts';
import { createSim, type SimOptions } from '../engine/sim.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';

const grid = makeGridNetwork({ cols: 4, rows: 4, blockM: 120, lanes: 2, speedKmh: 40, signals: true });
const scenario = parseScenario({
  id: 'luoi-deu', name: 'Lưới đều', description: 'Mọi cặp cửa 600 xe/giờ', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 600 }))),
  closedStreets: [], warmStartVehicles: 150,
});

function boot(seed = 7, extra: Omit<SimOptions, 'network' | 'scenario' | 'seed'> = {}) {
  const reports: RoutingReport[] = [];
  const sim = createSim({
    network: grid, scenario, seed, onRoutingReport: (r) => reports.push(r), ...extra,
  });
  return { sim, reports };
}

describe('tích hợp dò đường vào engine', () => {
  it('mỗi 30 s gửi báo cáo routing; giữ bất biến; cùng seed cùng hash', () => {
    const { sim, reports } = boot(7);
    for (let k = 0; k < 120; k++) {
      sim.step();
      if ((k + 1) % 60 === 0) {
        expect(conservation(sim.state).ok).toBe(true);
        expect(findOverlaps(sim.state)).toEqual([]);
        expect(laneConsistency(sim.net, sim.state, sim.demand.routes)).toEqual([]);
      }
    }
    expect(reports.map((r) => r.simTimeS)).toEqual([30, 60]);
    const r = reports[1]!;
    expect(r.guidanceShare).toBe(0.3);
    expect(r.antiHerding).toBe(true);
    expect(r.cycle).toBe(2);
    expect(r.guidedActive).toBeGreaterThan(0);
    expect(r.guidedActive).toBeLessThanOrEqual(sim.state.store.count);
    expect(r.avoided).toBeGreaterThanOrEqual(0);
    const other = boot(7).sim;
    other.step(120);
    expect(other.hash()).toBe(sim.hash());
    const diff = boot(8).sim;
    diff.step(120);
    expect(diff.hash()).not.toBe(sim.hash());
  });

  it('setGuidanceShare và setAntiHerding đổi cờ, cập nhật cả xe đang chạy', () => {
    const { sim, reports } = boot(3, { guidanceShare: 1, antiHerding: false });
    sim.step(60);
    expect(reports[0]!.guidanceShare).toBe(1);
    expect(reports[0]!.antiHerding).toBe(false);
    expect(reports[0]!.guidedActive).toBe(sim.state.store.count);
    sim.setGuidanceShare(0);
    sim.setAntiHerding(true);
    sim.step(60);
    expect(reports[1]!.guidanceShare).toBe(0);
    expect(reports[1]!.antiHerding).toBe(true);
    expect(reports[1]!.guidedActive).toBe(0);
    expect(() => sim.setGuidanceShare(1.5)).toThrow('0..1');
  });

  it('xe có app chọn tuyến ban đầu bằng Yen + logit (có tuyến động khi share = 1)', () => {
    const none = boot(1, { guidanceShare: 0 }).sim;
    const all = boot(1, { guidanceShare: 1 }).sim;
    // Cùng seed nên số tuyến tĩnh giống nhau; xe có app có thể thêm tuyến mới.
    expect(all.demand.routes.list.length).toBeGreaterThan(none.demand.routes.list.length);
    expect(none.state.store.app.every((x) => x === 0)).toBe(true);
  });

  it('đóng cạnh: chu kỳ sau buộc xe đổi đường quanh cạnh đóng; mở lại thì bình thường', () => {
    const closedId = 'g1_1~g2_1';
    const { sim, reports } = boot(7);
    sim.setEdgeClosed(closedId, true);
    expect(() => sim.setEdgeClosed('khong-co', true)).toThrow('Không có cạnh');
    sim.step(60);
    const r = reports[0]!;
    expect(r.decisionsThisCycle).toBeGreaterThan(0);
    expect(r.avoided).toBeGreaterThan(0);
    expect(r.decision).not.toBeNull();
    const d = r.decision!;
    expect(d.oldEdgeIds).toContain(closedId);
    expect(d.newEdgeIds.slice(1)).not.toContain(closedId);
    expect(d.expandedEdgeIds.length).toBeGreaterThan(0);
    expect(d.candidates.length).toBeGreaterThanOrEqual(1);
    expect(d.reason).toContain(`Xe ${d.vehicleId}`);
    expect(conservation(sim.state).ok).toBe(true);
    expect(findOverlaps(sim.state)).toEqual([]);
    expect(laneConsistency(sim.net, sim.state, sim.demand.routes)).toEqual([]);
    sim.setEdgeClosed(closedId, false);
    sim.step(60);
    expect(reports[1]!.simTimeS).toBe(60);
  });
});
