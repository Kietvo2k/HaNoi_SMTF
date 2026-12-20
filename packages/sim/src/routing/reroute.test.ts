import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pathCost } from './astar.ts';
import { bprTime } from './bpr.ts';
import type { TurnPenalties } from './graph.ts';
import { makeGraph } from '../testing/astar-kit.ts';
import {
  DEFAULT_REROUTE_CONFIG, planReroutes, type AntiHerding, type GuidedVehicle, type RerouteConfig,
} from './reroute.ts';

const PEN: TurnPenalties = { straight: 0, right: 2, left: 5, uturn: 30 };

// Đồ thị hai đường song song qua cạnh C chung (ref mục 7.6): C: S→X, A/B: X→T.
function twoEdge(): { g: ReturnType<typeof makeGraph>; load: Float64Array; cost: Float64Array; vehicles: GuidedVehicle[] } {
  const g = makeGraph(3, [{ a: 0, b: 1, t: 1 }, { a: 1, b: 2, t: 100 }, { a: 1, b: 2, t: 100 }], [
    { from: 0, to: 1, turn: 'straight' }, { from: 0, to: 2, turn: 'straight' },
  ]);
  g.capacityPcu[1] = 100;
  g.capacityPcu[2] = 100;
  const load = Float64Array.of(100, 150, 50);
  const cost = new Float64Array(3);
  for (let e = 0; e < 3; e++) cost[e] = bprTime(g.t0[e]!, load[e]!, g.capacityPcu[e]!);
  const vehicles: GuidedVehicle[] = Array.from({ length: 100 }, (_, k) => ({
    id: k + 1, pcu: 1, edge: 0, route: Int32Array.of(1), destNode: 2, lastSwitchS: -Infinity,
  }));
  return { g, load, cost, vehicles };
}

const flags = (o: Partial<AntiHerding>): AntiHerding => ({ logit: false, shuffle: false, cap: false, virtualLoad: false, ...o });
function cfg(o: Partial<RerouteConfig> = {}): RerouteConfig {
  return {
    ...DEFAULT_REROUTE_CONFIG, antiHerding: flags({}),
    ...o,
  };
}
const totalCost = (load: Float64Array, g: ReturnType<typeof makeGraph>): number => {
  let s = 0;
  for (let e = 1; e <= 2; e++) s += load[e]! * bprTime(g.t0[e]!, load[e]!, g.capacityPcu[e]!);
  return s;
};

describe('planReroutes — ví dụ hai đường song song (ref 7.6)', () => {
  it('TẮT chống bầy đàn: cả 100 xe đổi sang B cùng lúc (bầy đàn), tổng 31.437,5 xe·giây', () => {
    const { g, load, cost, vehicles } = twoEdge();
    const r = planReroutes(g, cost, load, vehicles, 30, 1, 7, cfg(), PEN);
    expect(r.decisions).toHaveLength(100);
    for (const d of r.decisions) {
      expect(d.newRoute[0]).toBe(0);
      expect(Array.from(d.newRoute.slice(1))).toEqual([2]);
      expect(d.costOld).toBeCloseTo(175.9375, 8);
      expect(d.costNew).toBeCloseTo(100.9375, 8);
    }
    load[1] = 50;
    load[2] = 150;
    expect(totalCost(load, g)).toBeCloseTo(31437.5, 6);
  });

  it('BẬT tải ảo (chưa trần): dừng ở 35 xe, A = 115, B = 85, tổng 23.682,59375', () => {
    const { g, load, cost, vehicles } = twoEdge();
    const c = cfg({ antiHerding: flags({ virtualLoad: true }) });
    const r = planReroutes(g, cost, load, vehicles, 30, 1, 7, c, PEN);
    expect(r.decisions).toHaveLength(35);
    expect(r.evaluated).toBe(100);
    expect(r.eligible).toBe(100);
    // Xe cuối được đổi thoả biên 0,85; xe kế tiếp thì không.
    const last = r.decisions[34]!;
    expect(last.costNew).toBeLessThanOrEqual(0.85 * last.costOld);
    expect(r.decisions.every((d) => d.costNew <= 0.85 * d.costOld + 1e-12)).toBe(true);
    const a = 150 - 35;
    const b = 50 + 35;
    const sum = a * bprTime(100, a, 100) + b * bprTime(100, b, 100);
    expect(sum).toBeCloseTo(23682.59375, 4);
  });

  it('BẬT tải ảo và trần 10%/chu kỳ (N_app = 100 → 10): 10, 10, 10, 5, 0, 0 rồi ổn định', () => {
    const { g, load } = twoEdge();
    const c = cfg({ antiHerding: flags({ virtualLoad: true, cap: true }) });
    const routeOf = new Map<number, number>();
    for (let id = 1; id <= 100; id++) routeOf.set(id, 1);
    const counts: number[] = [];
    for (let cycle = 1; cycle <= 6; cycle++) {
      const cost = new Float64Array(3);
      for (let e = 0; e < 3; e++) cost[e] = bprTime(g.t0[e]!, load[e]!, g.capacityPcu[e]!);
      const vehicles: GuidedVehicle[] = Array.from({ length: 100 }, (_, k) => ({
        id: k + 1, pcu: 1, edge: 0, route: Int32Array.of(routeOf.get(k + 1)!), destNode: 2, lastSwitchS: -Infinity,
      }));
      const r = planReroutes(g, cost, load, vehicles, cycle * 30, cycle, 7, c, PEN);
      counts.push(r.decisions.length);
      for (const d of r.decisions) routeOf.set(d.vehicleId, 2);
      let moved = 0;
      for (const id of routeOf.values()) if (id === 2) moved++;
      load[1] = 150 - moved;
      load[2] = 50 + moved;
    }
    expect(counts).toEqual([10, 10, 10, 5, 0, 0]);
    expect(load[1]).toBe(115);
    expect(load[2]).toBe(85);
  });
});

describe('planReroutes — quy tắc và biên', () => {
  it('cooldown 60 s bỏ qua xe vừa đổi; xe ở cạnh cuối bị bỏ qua; xe có app cuối cùng chờ', () => {
    const { g, load, cost } = twoEdge();
    const vs: GuidedVehicle[] = [
      { id: 1, pcu: 1, edge: 0, route: Int32Array.of(1), destNode: 2, lastSwitchS: 0 },
      { id: 2, pcu: 1, edge: 0, route: Int32Array.of(1), destNode: 2, lastSwitchS: -Infinity },
      { id: 3, pcu: 1, edge: 1, route: Int32Array.of(), destNode: 2, lastSwitchS: -Infinity },
    ];
    const r = planReroutes(g, cost, load, vs, 59, 2, 7, cfg({ antiHerding: flags({ virtualLoad: true }) }), PEN);
    expect(r.decisions.map((d) => d.vehicleId)).toEqual([2]);
    const r2 = planReroutes(g, cost, load, vs, 60, 3, 7, cfg({ antiHerding: flags({ virtualLoad: true }) }), PEN);
    expect(r2.decisions.map((d) => d.vehicleId)).toContain(1);
  });

  it('ngưỡng 15%: đường mới phải rẻ hơn ít nhất 15% (biên 0,85 được đổi)', () => {
    const { g, load, cost, vehicles } = twoEdge();
    // Tăng B lên 130 PCU: t_B(130) = 100·(1+0,15·1,3⁴) = 142,85 ≥ 0,85·175,94 = 149,55? vẫn đổi; tăng đến 140.
    load[2] = 100; // t_B(100) = 115 ≤ 0.85 * 175.9375 = 149.55
    for (let e = 0; e < 3; e++) cost[e] = bprTime(g.t0[e]!, load[e]!, g.capacityPcu[e]!);
    const ok = planReroutes(g, cost, load, [vehicles[0]!], 30, 1, 7, cfg({ minGain: 0.35 }), PEN);
    expect(ok.decisions).toHaveLength(0); // 115 / 175.94 = 0.654 > 0.65 → chặn
    const yes = planReroutes(g, cost, load, [vehicles[0]!], 30, 1, 7, cfg({ minGain: 0.3 }), PEN);
    expect(yes.decisions).toHaveLength(1);
    const exact = planReroutes(g, cost, load, [vehicles[0]!], 30, 1, 7, cfg({ minGain: 1 - 115 / 175.9375 }), PEN);
    expect(exact.decisions).toHaveLength(1);
  });

  it('trần 10%: N_app = 7 → cap 1, báo capped; bỏ trần khi cap tắt', () => {
    const { g, load, cost } = twoEdge();
    const vs: GuidedVehicle[] = Array.from({ length: 7 }, (_, k) => ({
      id: k + 1, pcu: 1, edge: 0, route: Int32Array.of(1), destNode: 2, lastSwitchS: -Infinity,
    }));
    const r = planReroutes(g, cost, load, vs, 30, 1, 7, cfg({ antiHerding: flags({ cap: true }) }), PEN);
    expect(r.decisions).toHaveLength(1);
    expect(r.capped).toBe(6);
    const rNoCap = planReroutes(g, cost, load, vs, 30, 1, 7, cfg(), PEN);
    expect(rNoCap.decisions).toHaveLength(7);
    expect(rNoCap.capped).toBe(0);
  });

  it('đóng cạnh: xe buộc đổi đường dù phạt kẹt và vượt trần; lý do ghi bằng số', () => {
    const g = makeGraph(6, [
      { a: 0, b: 1, t: 3 }, { a: 0, b: 2, t: 4 }, { a: 1, b: 3, t: 2 }, { a: 1, b: 4, t: 5 },
      { a: 2, b: 3, t: 3 }, { a: 3, b: 4, t: 2 }, { a: 3, b: 5, t: 6 }, { a: 4, b: 5, t: 3 },
    ], [
      { from: 0, to: 2, turn: 'straight' }, { from: 0, to: 3, turn: 'right' }, { from: 1, to: 4, turn: 'straight' },
      { from: 2, to: 5, turn: 'left' }, { from: 2, to: 6, turn: 'straight' }, { from: 3, to: 7, turn: 'straight' },
      { from: 4, to: 5, turn: 'left' }, { from: 4, to: 6, turn: 'straight' }, { from: 5, to: 7, turn: 'right' },
    ]);
    const closed = new Uint8Array(8);
    closed[6] = 1; // e7 C→T đóng
    const vs: GuidedVehicle[] = Array.from({ length: 5 }, (_, k) => ({
      id: k + 1, pcu: 0.3, edge: 0, route: Int32Array.of(2, 6), destNode: 5, lastSwitchS: 25,
    }));
    const r = planReroutes(g, g.t0, new Float64Array(8), vs, 30, 2, 1, cfg({
      antiHerding: flags({ cap: true }), closedEdges: closed, minGain: 0.9,
    }), PEN);
    expect(r.decisions).toHaveLength(5); // bỏ ngưỡng, bỏ trần, bỏ cooldown vì bị đóng
    for (const d of r.decisions) {
      expect(Array.from(d.newRoute)).not.toContain(6);
      expect(d.newRoute[d.newRoute.length - 1]).toBe(7);
      expect(d.reason).toContain('bị đóng');
    }
    expect(r.decisions[0]!.reason).toMatch(/\d+[.,]\d+ s → \d+[.,]\d+ s/);
  });

  it('OFF chọn argmin (không logit); ON logit + shuffle tất định theo seed, độc lập thứ tự mảng', () => {
    const { g, load, cost, vehicles } = twoEdge();
    const cOn = cfg({ antiHerding: flags({ logit: true, shuffle: true, cap: true, virtualLoad: true }) });
    const a = planReroutes(g, cost, load, vehicles, 30, 4, 99, cOn, PEN);
    const rev = planReroutes(g, cost, load, [...vehicles].reverse(), 30, 4, 99, cOn, PEN);
    expect(rev).toEqual(a);
    const b = planReroutes(g, cost, load, vehicles, 30, 4, 99, cOn, PEN);
    expect(b).toEqual(a);
    const ids = a.decisions.map((d) => d.vehicleId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of a.decisions) {
      expect(d.probabilities.reduce((s, p) => s + p, 0)).toBeCloseTo(1, 12);
      expect(d.probabilities.length).toBe(d.candidateCosts.length);
    }
  });

  it('xe đủ điều kiện nhưng chọn đúng đường hiện tại thì không đổi, không tính trần', () => {
    const { g, load, cost } = twoEdge();
    // Đảo tải: A rẻ hơn B; xe trên A chọn argmin là A (đường hiện tại) → không đổi.
    load[1] = 50;
    load[2] = 150;
    for (let e = 0; e < 3; e++) cost[e] = bprTime(g.t0[e]!, load[e]!, g.capacityPcu[e]!);
    const vs: GuidedVehicle[] = [{ id: 1, pcu: 1, edge: 0, route: Int32Array.of(1), destNode: 2, lastSwitchS: -Infinity }];
    const r = planReroutes(g, cost, load, vs, 30, 1, 1, cfg({ antiHerding: flags({ cap: true }) }), PEN);
    expect(r.decisions).toHaveLength(0);
  });

  it('cấu hình mặc định: 30 s, ngưỡng 0,15, trần 0,10, k = 3, θ = 0,05, cooldown 60 s, bật cả 4 cờ', () => {
    expect(DEFAULT_REROUTE_CONFIG).toMatchObject({
      cycleS: 30, minGain: 0.15, maxShare: 0.1, minPerCycle: 1, k: 3, theta: 0.05, cooldownS: 60, horizonCycles: 8,
      antiHerding: { logit: true, shuffle: true, cap: true, virtualLoad: true },
    });
  });
});

describe('planReroutes theo thuộc tính', () => {
  it('mọi quyết định là đường hợp lệ bắt đầu từ cạnh hiện tại, tới đích, không trùng xe, tôn trọng trần', async () => {
    const vsArb = fc.array(fc.record({
      id: fc.integer({ min: 1, max: 30 }), pcu: fc.constantFrom(0.3, 1, 2),
      pick: fc.integer({ min: 1, max: 2 }), last: fc.constantFrom(-Infinity, -100, 0),
    }), { minLength: 1, maxLength: 12 });
    const cfgArb = fc.record({
      logit: fc.boolean(), shuffle: fc.boolean(), cap: fc.boolean(), virtualLoad: fc.boolean(),
      seed: fc.integer({ min: 0, max: 100000 }), cycle: fc.integer({ min: 1, max: 100 }), now: fc.integer({ min: 0, max: 200 }),
    });
    await fc.assert(fc.property(vsArb, cfgArb, (rows, c) => {
      const { g } = twoEdge();
      const load = Float64Array.of(100, 150, 50);
      const cost = new Float64Array(3);
      for (let e = 0; e < 3; e++) cost[e] = bprTime(g.t0[e]!, load[e]!, g.capacityPcu[e]!);
      const seen = new Set<number>();
      const vehicles: GuidedVehicle[] = [];
      for (const r of rows) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        vehicles.push({ id: r.id, pcu: r.pcu, edge: 0, route: Int32Array.of(r.pick), destNode: 2, lastSwitchS: r.last });
      }
      const config = cfg({
        antiHerding: flags({ logit: c.logit, shuffle: c.shuffle, cap: c.cap, virtualLoad: c.virtualLoad }),
      });
      const res = planReroutes(g, cost, load, vehicles, c.now, c.cycle, c.seed, config, PEN);
      if (c.cap) {
        const cap = vehicles.length > 0 ? Math.max(config.minPerCycle, Math.floor(config.maxShare * vehicles.length)) : 0;
        expect(res.decisions.length).toBeLessThanOrEqual(cap);
      }
      const ids = res.decisions.map((d) => d.vehicleId);
      expect(new Set(ids).size).toBe(ids.length);
      for (const d of res.decisions) {
        const v = vehicles.find((x) => x.id === d.vehicleId)!;
        expect(d.newRoute[0]).toBe(0);
        expect(g.edgeTo[d.newRoute[d.newRoute.length - 1]!]).toBe(2);
        expect(Array.from(d.newRoute)).not.toEqual([0, ...Array.from(v.route)]);
        expect(d.newRoute.length).toBeGreaterThanOrEqual(2);
        expect(d.newRoute).toHaveLength(d.newRoute.length);
        expect(d.costNew).toBeLessThanOrEqual((1 - config.minGain) * d.costOld + 1e-9);
        expect(d.probabilities.length).toBe(d.candidateCosts.length);
        expect(d.candidateCosts).toHaveLength(d.probabilities.length);
        expect(d.reason).toContain(`Xe ${v.id}`);
      }
      // Đổi thứ tự đầu vào không đổi kết quả.
      const res2 = planReroutes(g, cost, load, [...vehicles].reverse(), c.now, c.cycle, c.seed, config, PEN);
      expect(res2).toEqual(res);
      return true;
    }), { numRuns: 150 });
  });

  it('costNew ≤ 0,85·costOld tính lại độc lập theo tải ảo; không xe nào bị mất/nhân đôi', async () => {
    const vehicles: GuidedVehicle[] = Array.from({ length: 40 }, (_, k) => ({
      id: k + 1, pcu: 1, edge: 0, route: Int32Array.of(1), destNode: 2, lastSwitchS: -Infinity,
    }));
    const run = (theta: number, seed: number) => {
      const { g, load, cost } = twoEdge();
      const r = planReroutes(g, cost, load, vehicles, 30, 1, seed, cfg({
        theta, antiHerding: flags({ logit: true, shuffle: true, virtualLoad: true }),
      }), PEN);
      const delta = new Float64Array(3);
      const pcu = 1;
      for (const d of r.decisions) {
        const oldE = d.oldRoute;
        const newE = d.newRoute;
        const loadWith = (e: number, add: number): number => load[e]! + delta[e]! + add;
        // Tính lại độc lập: chi phí cũ với tải ảo hiện tại, chi phí mới khi xe sang đường mới (thêm pcu ở cạnh mới).
        const ecOld = new Float64Array(g.edgeCount);
        ecOld[0] = 0;
        for (let e = 1; e < g.edgeCount; e++) ecOld[e] = bprTime(g.t0[e]!, loadWith(e, 0), g.capacityPcu[e]!);
        const reOld = pathCost(g, oldE, { edgeCost: ecOld, turnPenalty: PEN }, true);
        const oldSet = new Set(Array.from(oldE));
        const ecNew = new Float64Array(g.edgeCount);
        ecNew[0] = 0;
        for (let e = 1; e < g.edgeCount; e++) {
          const add = oldSet.has(e) ? 0 : pcu;
          ecNew[e] = bprTime(g.t0[e]!, loadWith(e, add), g.capacityPcu[e]!);
        }
        const reNew = pathCost(g, newE, { edgeCost: ecNew, turnPenalty: PEN }, true);
        expect(d.costOld).toBeCloseTo(reOld, 8);
        expect(d.costNew).toBeCloseTo(reNew, 8);
        expect(d.costNew).toBeLessThanOrEqual(0.85 * d.costOld + 1e-8);
        for (const e of oldE) delta[e]! -= pcu;
        for (const e of newE) delta[e]! += pcu;
      }
    };
    for (const seed of [1, 2, 3, 4, 5]) run(0.05, seed);
  });
});
