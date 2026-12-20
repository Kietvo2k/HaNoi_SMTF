import { describe, expect, it } from 'vitest';
import { compileDemand } from '../demand/demand.ts';
import { parseScenario } from '../demand/scenario.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { conservation, findOverlaps, laneConsistency } from './invariants.ts';
import { insertSorted, removeFromLane, sortLane } from './lanes.ts';
import { compileNetwork } from './network.ts';
import { CLS_CAR, CLS_MOTORBIKE } from './params.ts';
import { prefill } from './prefill.ts';
import { generateArrivals, initArrivals, insertPending, pickClass, placeVehicle } from './spawner.ts';
import { createState, pendingCount } from './state.ts';

const sn = compileNetwork(makeGridNetwork({ cols: 4, rows: 4, blockM: 120, lanes: 2, speedKmh: 36, signals: true }));
const scenario = parseScenario({
  id: 'thu', name: 'Thử', description: 'Thử', source: 'giả định',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: [{ from: 'tay', to: 'dong', vehPerHour: 2400 }, { from: 'bac', to: 'nam', vehPerHour: 1200 }],
  closedStreets: [], warmStartVehicles: 0,
});
const demand = compileDemand(sn, scenario);
const fresh = (seed = 1) => {
  const st = createState(sn, seed, demand.streams.length);
  initArrivals(st, demand);
  return st;
};

describe('làn sắp theo (pos, id)', () => {
  it('chèn, xoá, sắp lại', () => {
    const st = fresh();
    const e = demand.routes.list[0]!.edges[0]!;
    const lane = sn.edgeLaneStart[e]!;
    const mk = (id: number, pos: number) => placeVehicle(st, { id, cls: CLS_CAR, route: 0, step: 0, edge: e, lane, sub: -1, pos, speed: 0, v0f: 1, spawnT: 0 });
    const a = mk(1, 50);
    const b = mk(2, 10);
    const c = mk(3, 30);
    expect(st.lanes[lane]).toEqual([b, c, a]);
    st.store.pos[b] = 40;
    sortLane(st, lane);
    expect(st.lanes[lane]).toEqual([c, b, a]);
    removeFromLane(st, lane, b);
    expect(st.lanes[lane]).toEqual([c, a]);
    expect(() => removeFromLane(st, lane, b)).toThrow('không nằm trong làn');
    st.store.pos[b] = 30;
    insertSorted(st, lane, b);
    expect(st.lanes[lane]).toEqual([b, c, a]); // cùng pos thì id nhỏ đứng trước
  });
});

describe('sinh xe theo OD', () => {
  it('pickClass theo tỉ lệ tích luỹ', () => {
    expect([0, 0.749, 0.75, 0.969, 0.97, 0.9999].map((u) => pickClass(demand.mixCum, u))).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it('1 giờ sinh ≈ 3.600 xe (±4σ), tỉ lệ loại xe ≈ 75/22/3', () => {
    const st = fresh(11);
    generateArrivals(st, demand, 3600);
    const all = st.pending.flat();
    expect(all.length).toBe(st.spawned);
    expect(st.spawned).toBeGreaterThan(3600 - 240);
    expect(st.spawned).toBeLessThan(3600 + 240);
    const share = (c: number) => all.filter((p) => p.cls === c).length / all.length;
    expect(share(CLS_MOTORBIKE)).toBeCloseTo(0.75, 1);
    expect(share(CLS_CAR)).toBeCloseTo(0.22, 1);
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length); // id không trùng
  });

  it('cùng seed sinh ra cùng dãy xe', () => {
    const a = fresh(5);
    const b = fresh(5);
    generateArrivals(a, demand, 600);
    generateArrivals(b, demand, 600);
    expect(b.pending).toEqual(a.pending);
  });
});

describe('sinh xe Poisson không thuần nhất (profile + thinning)', () => {
  const profScenario = parseScenario({
    id: 'thu-profile', name: 'Thử profile', description: 'Tải tăng dần', source: 'giả định',
    mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
    od: [{ from: 'tay', to: 'dong', vehPerHour: 3600 }],
    closedStreets: [], warmStartVehicles: 0,
    profile: [{ tS: 0, factor: 1 }, { tS: 600, factor: 3 }, { tS: 1200, factor: 3 }],
  });
  const profDemand = compileDemand(sn, profScenario);

  it('cùng seed tất định, khác seed thì khác dãy', () => {
    const a = createState(sn, 3, profDemand.streams.length);
    const b = createState(sn, 3, profDemand.streams.length);
    const c = createState(sn, 4, profDemand.streams.length);
    initArrivals(a, profDemand);
    initArrivals(b, profDemand);
    initArrivals(c, profDemand);
    generateArrivals(a, profDemand, 1200);
    generateArrivals(b, profDemand, 1200);
    generateArrivals(c, profDemand, 1200);
    expect(b.pending).toEqual(a.pending);
    expect(c.spawned).toBeGreaterThan(0);
    expect(JSON.stringify(c.pending)).not.toBe(JSON.stringify(a.pending));
  });

  it('số xe sinh trong các cửa sổ khớp ∫ rate·factor (nhiều seed)', () => {
    // rate = 3600 xe/giờ = 1 xe/s. factor: 1→3 trên [0,600] (TB 2), 3 trên [600,1200].
    // Cửa sổ [0,300] (f TB 1,5): 450 xe; [300,600] (f TB 2,5): 750; [600,900]: 900; [900,1200]: 900.
    const want = [450, 750, 900, 900];
    const got = [0, 0, 0, 0];
    const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
    for (const seed of seeds) {
      const st = createState(sn, seed, profDemand.streams.length);
      initArrivals(st, profDemand);
      let prev = 0;
      for (let k = 0; k < 4; k++) {
        generateArrivals(st, profDemand, (k + 1) * 300);
        got[k]! += st.spawned - prev;
        prev = st.spawned;
      }
    }
    for (let k = 0; k < 4; k++) {
      const avg = got[k]! / seeds.length;
      expect(Math.abs(avg - want[k]!) / want[k]!, `cửa sổ ${k}: TB ${avg} so với ${want[k]}`).toBeLessThan(0.08);
    }
  });

  it('profile factor 0 thì không sinh xe trong khoảng đó, hết 0 thì sinh lại', () => {
    const zeroScenario = parseScenario({
      id: 'thu-zero', name: 'Thử 0', description: 'Tắt rồi bật', source: 'giả định',
      mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
      od: [{ from: 'tay', to: 'dong', vehPerHour: 3600 }],
      closedStreets: [], warmStartVehicles: 0,
      profile: [{ tS: 0, factor: 0 }, { tS: 600, factor: 0 }, { tS: 601, factor: 2 }],
    });
    const d = compileDemand(sn, zeroScenario);
    const st = createState(sn, 1, d.streams.length);
    initArrivals(st, d);
    generateArrivals(st, d, 600);
    expect(st.spawned).toBe(0);
    generateArrivals(st, d, 900);
    expect(st.spawned).toBeGreaterThan(400);
  });
});

describe('chèn xe vào cửa', () => {
  it('xe vào đầu cạnh khi có chỗ; hàng chờ còn lại được giữ; bảo toàn số xe', () => {
    const st = fresh(2);
    generateArrivals(st, demand, 60);
    const before = pendingCount(st);
    const n = insertPending(sn, st);
    expect(n).toBeGreaterThan(0);
    expect(pendingCount(st)).toBe(before - n);
    expect(conservation(st).ok).toBe(true);
    expect(findOverlaps(st)).toEqual([]);
    expect(laneConsistency(sn, st, demand.routes)).toEqual([]);
  });

  it('cửa bị chặn sát vạch đầu thì không chèn thêm', () => {
    const st = fresh(3);
    generateArrivals(st, demand, 60);
    for (const e of sn.entryEdges) {
      for (let l = sn.edgeLaneStart[e]!; l < sn.edgeLaneStart[e]! + sn.edgeLanes[e]!; l++) {
        placeVehicle(st, { id: 900_000 + l, cls: CLS_CAR, route: 0, step: 0, edge: e, lane: l, sub: -1, pos: 5, speed: 0, v0f: 1, spawnT: 0 });
      }
    }
    expect(insertPending(sn, st)).toBe(0);
  });
});

describe('nạp sẵn', () => {
  it('đặt đúng số xe, không xuyên nhau, đúng tuyến, tăng spawned', () => {
    const st = fresh(4);
    expect(prefill(sn, st, demand, 500)).toBe(500);
    expect(st.store.count).toBe(500);
    expect(st.spawned).toBe(500);
    expect(findOverlaps(st)).toEqual([]);
    expect(laneConsistency(sn, st, demand.routes)).toEqual([]);
    expect(conservation(st).ok).toBe(true);
  });

  it('xác định theo seed', () => {
    const a = fresh(9);
    const b = fresh(9);
    prefill(sn, a, demand, 200);
    prefill(sn, b, demand, 200);
    expect(Array.from(b.store.pos)).toEqual(Array.from(a.store.pos));
  });
});
