import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { createSim } from '../engine/sim.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import type { GatingOptions, GatingRegionData } from './gating.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const scenario = parseScenario({
  id: 'luoi-gating', name: 'Lưới gating', description: 'Lưới thử gating', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 300 }))),
  closedStreets: [], warmStartVehicles: 150,
});
const isInner = (id: string): boolean => id.startsWith('g');
const GW_NODES = new Set(['g1_0', 'g0_1', 'g2_1', 'g1_2']);
const regionEdges = grid.edges.filter((e) => isInner(e.from) && isInner(e.to));
const region: GatingRegionData = {
  regionEdgeIds: regionEdges.map((e) => e.id),
  gateways: grid.edges
    .filter((e) => isInner(e.to) && !isInner(e.from) && GW_NODES.has(e.to))
    .map((e) => ({ nodeId: e.to, inboundEdgeIds: [e.id] })),
};
const expectedArea = regionEdges.reduce((sum, e) => sum + (e.lengthM / 1000) * e.lanes, 0);
const opts = (enabled = true, over: Partial<GatingOptions> = {}): GatingOptions => ({
  region, calibration: { kc: 0.0001, method: 'test' }, enabled, ...over,
});

describe('GatingController nối sim', () => {
  it('dữ liệu vùng được kiểm lúc dựng: cạnh lạ, cửa ngõ không đèn, cạnh vào sai chiều', () => {
    const bad = (r: Partial<GatingRegionData>): (() => void) => () => createSim({
      network: grid, scenario, seed: 1, gating: opts(true, { region: { ...region, ...r } }),
    });
    expect(bad({ regionEdgeIds: ['khong-co'] })).toThrow('không có trong mạng');
    expect(bad({ gateways: [{ nodeId: 'bS1', inboundEdgeIds: ['bS1~g1_0'] }] })).toThrow();
    expect(bad({ gateways: [{ nodeId: 'g1_0', inboundEdgeIds: ['g0_0~g1_0'] }] })).toThrow('nằm trong vùng');
    expect(bad({ gateways: [{ nodeId: 'g1_0', inboundEdgeIds: ['g1_0~bS1'] }] })).toThrow('không tới cửa ngõ');
    expect(bad({ gateways: [{ nodeId: 'g1_0', inboundEdgeIds: [] }] })).toThrow('không có cạnh vào');
  });

  it('dựng kế hoạch cửa ngõ: uMin/uMax từ geometry, 4 cửa ngõ lưới, A = 4,8 km·làn', () => {
    const sim = createSim({ network: grid, scenario, seed: 1, gating: opts() });
    const g = sim.gating!;
    expect(g).not.toBeNull();
    expect(g.areaKm).toBeCloseTo(expectedArea, 9);
    expect(g.gatewayNodeIds.sort()).toEqual(['g0_1', 'g1_0', 'g1_2', 'g2_1']);
    expect(g.config.kP).toBeCloseTo(0.5 * expectedArea, 9);
    expect(g.config.kI).toBeCloseTo(0.05 * expectedArea, 9);
    expect(g.config.uMax).toBeGreaterThan(g.config.uMin);
    expect(g.config.uMin).toBeGreaterThan(0);
    for (const gw of g.config.gateways) {
      expect(gw.gMin).toBe(7);
      expect(gw.gCap).toBeGreaterThanOrEqual(7);
      expect(gw.gCap).toBeLessThan(gw.cycleS);
    }
  });

  it('sau chu kỳ 60 s đầu: vượt ngưỡng ⇒ bật, có xanh cửa ngõ và đổi nhịp đèn so với không gating', () => {
    const a = createSim({ network: grid, scenario, seed: 7, gating: opts() });
    const b = createSim({ network: grid, scenario, seed: 7 });
    a.step(120);
    const v0 = a.mfdView()!;
    expect(v0.enabled).toBe(true);
    expect(v0.active).toBe(true); // k_c = 0,0001 nên chắc chắn vượt 70%
    expect(v0.kc).toBeCloseTo(0.0001, 9);
    expect(v0.u).toBeCloseTo(a.gating!.config.uMin, 9); // k ≫ k_c ⇒ PI kẹp về uMin
    expect(Object.keys(v0.greenByNode ?? {}).sort()).toEqual(['g0_1', 'g1_0', 'g1_2', 'g2_1']);
    for (const node of v0.gatewayNodeIds) {
      const geo = a.gating!.config.gateways.find((g) => g.nodeId === node)!;
      const green = a.gating!.greenOf(node)!;
      expect(green).toBeGreaterThanOrEqual(geo.gMin - 1e-9);
      expect(green).toBeLessThanOrEqual(geo.gCap + 1e-9);
    }
    expect(v0.history.length).toBeGreaterThan(0);
    const kAvg = a.gating!.lastMeasured().k;
    expect(kAvg).toBeGreaterThan(0);
    a.step(180);
    b.step(300);
    expect(a.hash()).not.toBe(b.hash());
    expect(a.mfdView()!.history.length).toBeGreaterThanOrEqual(2);
  });

  it('setGating(false) tắt điều tiết ngay, trả kế hoạch cũ; bật lại thì điều tiết trở lại', () => {
    const sim = createSim({ network: grid, scenario, seed: 3, gating: opts() });
    sim.step(120);
    expect(sim.mfdView()!.active).toBe(true);
    const before = sim.hash();
    sim.setGating(false);
    expect(sim.mfdView()).toMatchObject({ active: false, enabled: false, greenByNode: null });
    sim.step(2);
    expect(sim.hash()).not.toBe(before);
    sim.step(118);
    expect(sim.mfdView()!.active).toBe(false);
    sim.setGating(true);
    sim.step(130);
    expect(sim.mfdView()!.enabled).toBe(true);
    expect(sim.mfdView()!.active).toBe(true);
  });

  it('không cấu hình vùng: gating null, mfdView null, hành vi sim không đổi', () => {
    const sim = createSim({ network: grid, scenario, seed: 5 });
    sim.step(40);
    expect(sim.gating).toBeNull();
    expect(sim.mfdView()).toBeNull();
    sim.setGating(true);
  });
});
