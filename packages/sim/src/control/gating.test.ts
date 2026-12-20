import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { PCU_BY_CLASS } from '../metrics/kpi.ts';
import { createSim } from '../engine/sim.ts';
import { LIGHT_GREEN, LIGHT_RED } from '../engine/params.ts';
import { placeVehicle } from '../engine/spawner.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { addRoute } from '../routing/static-route.ts';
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

  it.each(['fixed', 'max-pressure'] as const)(
    'đổi kế hoạch gating (%s): luôn ≤ 1 nhóm xanh, không xanh→đỏ trực tiếp',
    (mode) => {
      const sim = createSim({ network: grid, scenario, seed: 1, signalMode: mode, gating: opts() });
      const prev = sim.signalView().controllers.map((c) => c.groups.map((g) => g.state));
      for (let k = 0; k < 420; k++) {
        sim.step();
        const view = sim.signalView();
        view.controllers.forEach((c, ci) => {
          const now = c.groups.map((g) => g.state);
          const before = prev[ci]!;
          expect(now.filter((s) => s === LIGHT_GREEN).length, `bước ${k} ctrl ${ci}`).toBeLessThanOrEqual(1);
          for (let g = 0; g < now.length; g++) {
            if (now[g] === LIGHT_GREEN && before[g] !== LIGHT_GREEN) {
              for (let h = 0; h < now.length; h++) if (h !== g) expect(before[h], `bước ${k} ctrl ${ci}`).not.toBe(LIGHT_GREEN);
            }
            if (before[g] === LIGHT_GREEN && now[g] !== LIGHT_GREEN) {
              expect(now[g], `bước ${k} ctrl ${ci} nhóm ${g} xanh→đỏ`).not.toBe(LIGHT_RED);
            }
          }
          prev[ci] = now;
        });
      }
      expect(sim.mfdView()!.active).toBe(true);
    }, 30_000);

  it('lưu lượng vùng q tích luỹ Σ PCU_i·v_i trên từng cạnh (2–3 xe, 2 cạnh) đúng số tính tay', () => {
    const emptyScenario = parseScenario({
      id: 'luoi-rong-gating', name: 'Lưới rỗng', description: 'Không sinh xe, đặt xe tay', source: 'giả định cho test',
      mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
      od: [{ from: 'bac', to: 'tay', vehPerHour: 0 }], closedStreets: [], warmStartVehicles: 0,
    });
    const sim = createSim({ network: grid, scenario: emptyScenario, seed: 1, gating: opts(false) });
    const e1 = sim.net.edgeIndex.get('g0_0~g1_0')!;
    const e2 = sim.net.edgeIndex.get('g0_0~g0_1')!;
    const r1 = addRoute(sim.demand.routes, 'tay-e1', { edges: Int32Array.of(e1), moves: new Int32Array(0) });
    const r2 = addRoute(sim.demand.routes, 'tay-e2', { edges: Int32Array.of(e2), moves: new Int32Array(0) });
    const l1 = sim.net.edgeLaneStart[e1]!;
    const l2 = sim.net.edgeLaneStart[e2]!;
    // Cùng cạnh e1: ô tô (1 PCU) nhanh và xe máy (0,4 PCU) chậm; e2: ô tô ở tốc độ khác.
    placeVehicle(sim.state, { id: 1, cls: 1, route: r1, step: 0, edge: e1, lane: l1, sub: -1, pos: 10, speed: 8, v0f: 1, spawnT: 0 });
    placeVehicle(sim.state, { id: 2, cls: 0, route: r1, step: 0, edge: e1, lane: l1 + 1, sub: 1, pos: 10, speed: 3, v0f: 1, spawnT: 0 });
    placeVehicle(sim.state, { id: 3, cls: 1, route: r2, step: 0, edge: e2, lane: l2, sub: -1, pos: 10, speed: 5, v0f: 1, spawnT: 0 });
    sim.step(1);
    const s = sim.state.store;
    let weighted = 0;
    let lastOnEdge1 = 0;
    let pcuEdge1 = 0;
    let weightedOnE1 = 0;
    for (let i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      const p = PCU_BY_CLASS[s.cls[i]!]!;
      const v = s.speed[i]! * 3.6;
      weighted += p * v;
      if (s.edge[i] === e1) { lastOnEdge1 = v; pcuEdge1 += p; weightedOnE1 += p * v; }
    }
    const area = sim.gating!.areaKm;
    const expected = weighted / area;
    const view = sim.mfdView()!;
    expect(view.q).toBeCloseTo(expected, 9);
    // Chứng minh không phải công thức cũ (tốc độ xe cuối cạnh × tổng PCU cạnh):
    expect(Math.abs(pcuEdge1 * lastOnEdge1 - weightedOnE1)).toBeGreaterThan(1e-6);
  });
});
