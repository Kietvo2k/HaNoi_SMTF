import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addRoute, createRouteTable, extractRoute, routeTree } from '../routing/static-route.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { conservation, findOverlaps, laneConsistency } from './invariants.ts';
import { compileNetwork, type SimNetwork } from './network.ts';
import { CLASS_PARAMS, CLS_BUS, CLS_CAR, CLS_MOTORBIKE, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, STOP_EPS_M } from './params.ts';
import { placeVehicle } from './spawner.ts';
import { createState, type SimState } from './state.ts';
import { stepSim } from './step.ts';

// Phố thẳng Tây → Đông: bW0 → g0_0 → g1_0 → g2_0 → bE0, mỗi đoạn 100 m.
function setup(lanes: number) {
  const sn = compileNetwork(makeGridNetwork({ cols: 3, rows: 1, blockM: 100, lanes, speedKmh: 36, signals: true }));
  const routes = createRouteTable();
  const from = sn.edgeIndex.get('bW0~g0_0')!;
  const to = sn.edgeIndex.get('g2_0~bE0')!;
  const route = addRoute(routes, 'thang', extractRoute(sn, routeTree(sn, from, new Uint8Array(sn.edgeIds.length)), to)!);
  const st = createState(sn, 1, 0);
  const green = new Uint8Array(sn.movementIds.length).fill(LIGHT_GREEN);
  const red = new Uint8Array(sn.movementIds.length).fill(LIGHT_RED);
  let nextId = 1;
  const put = (cls: number, step: number, pos: number, opts: { lane?: number; sub?: number; speed?: number } = {}): number => {
    const e = routes.list[route]!.edges[step]!;
    st.spawned++;
    return placeVehicle(st, {
      id: nextId++, cls, route, step, edge: e, lane: sn.edgeLaneStart[e]! + (opts.lane ?? 0),
      sub: CLASS_PARAMS[cls]!.fullWidth ? -1 : (opts.sub ?? 0), pos, speed: opts.speed ?? 0, v0f: 1, spawnT: 0,
    });
  };
  return { sn, routes, route, st, green, red, put, entry: from };
}

function check(sn: SimNetwork, st: SimState, routes: ReturnType<typeof createRouteTable>): void {
  expect(findOverlaps(st)).toEqual([]);
  expect(laneConsistency(sn, st, routes)).toEqual([]);
  expect(conservation(st).ok).toBe(true);
}

describe('stepSim', () => {
  it('đèn xanh: một ô tô đi hết 4 đoạn (400 m) rồi ra khỏi khu', () => {
    const { sn, routes, st, green, put } = setup(1);
    put(CLS_CAR, 0, 5, { speed: 10 });
    let k = 0;
    while (st.store.count > 0 && k < 400) {
      stepSim(sn, st, routes, green);
      k++;
    }
    expect(st.arrived).toBe(1);
    expect(st.time).toBe(k * 0.5);
    // 395 m ở 10 m/s = 39,5 s; ghi nhận đến ở cuối bước vượt vạch nên trong [39,5; 40,5].
    expect(st.tripTimeSum).toBeGreaterThanOrEqual(39.5);
    expect(st.tripTimeSum).toBeLessThanOrEqual(40.5);
  });

  it('đèn đỏ: xe dừng trước vạch cuối cạnh và không bao giờ sang cạnh sau', () => {
    const { sn, routes, st, red, put, entry } = setup(1);
    const i = put(CLS_CAR, 0, 5, { speed: 10 });
    for (let k = 0; k < 200; k++) {
      stepSim(sn, st, routes, red);
      expect(st.store.edge[i]).toBe(entry);
      expect(st.store.pos[i]).toBeLessThanOrEqual(sn.edgeLength[entry]! - STOP_EPS_M + 1e-9);
    }
    expect(st.store.speed[i]).toBeLessThan(0.01);
  });

  it('đèn vàng: xe còn xa vạch hơn v²/(2b) thì dừng trước vạch', () => {
    const { sn, routes, st, put, entry } = setup(1);
    const i = put(CLS_CAR, 0, 50, { speed: 10 }); // cách vạch 50 m > 10²/(2×2) = 25 m
    const yellow = new Uint8Array(sn.movementIds.length).fill(LIGHT_YELLOW);
    for (let k = 0; k < 200; k++) {
      stepSim(sn, st, routes, yellow);
      expect(st.store.edge[i]).toBe(entry);
      expect(st.store.pos[i]).toBeLessThanOrEqual(sn.edgeLength[entry]! - STOP_EPS_M + 1e-9);
    }
    expect(st.store.speed[i]).toBeLessThan(0.01);
  });

  it('đèn vàng: xe còn gần vạch hơn v²/(2b) thì đi qua nút', () => {
    const { sn, routes, st, put, entry, route } = setup(1);
    const i = put(CLS_CAR, 0, 85, { speed: 10 }); // cách vạch 15 m < 10²/(2×2) = 25 m
    const yellow = new Uint8Array(sn.movementIds.length).fill(LIGHT_YELLOW);
    let passed = false;
    for (let k = 0; k < 20 && !passed; k++) {
      stepSim(sn, st, routes, yellow);
      passed = st.store.edge[i] !== entry;
    }
    expect(passed).toBe(true);
    expect(st.store.edge[i]).toBe(routes.list[route]!.edges[1]);
  });

  it('hàng đợi 12 ô tô trước đèn đỏ: không xuyên nhau, mỗi xe chiếm ≈ dài xe + s0', () => {
    const { sn, routes, st, red, put, entry } = setup(1);
    for (let k = 0; k < 12; k++) put(CLS_CAR, 0, 5 + k * 8, { speed: 8 });
    for (let k = 0; k < 300; k++) {
      stepSim(sn, st, routes, red);
      check(sn, st, routes);
    }
    const lane = st.lanes[sn.edgeLaneStart[entry]!]!;
    const queue = sn.edgeLength[entry]! - (st.store.pos[lane[0]!]! - 4.5);
    expect(queue / 12).toBeGreaterThan(4.5 + 1.5);
    expect(queue / 12).toBeLessThan(4.5 + 3);
  });

  it('xe máy xếp hàng dày hơn ô tô: 24 xe máy chiếm ít chỗ hơn 12 ô tô', () => {
    const queueLen = (cls: number, n: number): number => {
      const { sn, routes, st, red, put, entry } = setup(1);
      for (let k = 0; k < n; k++) put(cls, 0, 3 + k * 3.5, { sub: k % 2, speed: 5 });
      for (let k = 0; k < 300; k++) stepSim(sn, st, routes, red);
      expect(findOverlaps(st)).toEqual([]);
      const rear = Math.min(...st.lanes[sn.edgeLaneStart[entry]!]!.map((i) => st.store.pos[i]! - CLASS_PARAMS[cls]!.lengthM));
      return sn.edgeLength[entry]! - rear;
    };
    expect(queueLen(CLS_MOTORBIKE, 24)).toBeLessThan(queueLen(CLS_CAR, 12) / 2);
  });

  it('xe máy dồn lên đầu vạch: chen sang nửa làn/làn trống để vượt ô tô đang chờ', () => {
    const { sn, routes, st, red, put, entry } = setup(2);
    // làn 0: 3 ô tô sát vạch; làn 1 trống; 6 xe máy phía sau ở làn 0.
    for (let k = 0; k < 3; k++) put(CLS_CAR, 0, 99 - k * 7, { lane: 0 });
    for (let k = 0; k < 6; k++) put(CLS_MOTORBIKE, 0, 60 - k * 4, { lane: 0, sub: k % 2, speed: 6 });
    for (let k = 0; k < 200; k++) {
      stepSim(sn, st, routes, red);
      check(sn, st, routes);
    }
    const nearLine = [...st.lanes.flat()].filter((i) => st.store.cls[i] === CLS_MOTORBIKE && st.store.edge[i] === entry && st.store.pos[i]! > 90);
    expect(nearLine.length).toBeGreaterThanOrEqual(4);
  });

  it('cạnh sau kín: xe dừng sau đuôi hàng chờ bên kia nút dù đèn xanh, kể cả khi đuôi hàng thò về cạnh này', () => {
    const { sn, routes, st, green, put, entry } = setup(1);
    const next = routes.list[0]!.edges[1]!;
    // Hàng chờ kín cạnh sau: buýt ở vạch, 12 ô tô sát nhau, cuối hàng là buýt thứ hai thò đuôi ≈ 8,5 m về cạnh trước.
    put(CLS_BUS, 1, 97);
    for (let k = 0; k < 12; k++) put(CLS_CAR, 1, 82 - 6.5 * k);
    put(CLS_BUS, 1, 3.5);
    const i = put(CLS_CAR, 0, 50, { speed: 10 });
    const hold = new Uint8Array(green);
    for (const m of sn.outMoves[next]!) hold[m] = LIGHT_RED; // giữ hàng chờ ở cạnh sau đứng yên
    for (let k = 0; k < 120; k++) {
      stepSim(sn, st, routes, hold);
      check(sn, st, routes);
    }
    const tailRear = Math.min(...st.lanes[sn.edgeLaneStart[next]!]!.map((j) => st.store.pos[j]! - CLASS_PARAMS[st.store.cls[j]!]!.lengthM));
    expect(tailRear).toBeLessThan(0);
    expect(st.store.edge[i]).toBe(entry);
    expect(st.store.pos[i]).toBeLessThanOrEqual(sn.edgeLength[entry]! + tailRear + 1e-9);
    expect(st.store.speed[i]).toBeLessThan(0.01);
  });

  it('kiểm theo thuộc tính: xe ngẫu nhiên, đèn đổi ngẫu nhiên → không xuyên nhau, bảo toàn, nhất quán', () => {
    fc.assert(fc.property(
      fc.array(fc.record({
        cls: fc.constantFrom(CLS_MOTORBIKE, CLS_MOTORBIKE, CLS_CAR, CLS_BUS),
        step: fc.integer({ min: 0, max: 3 }), pos: fc.double({ min: 13, max: 95, noNaN: true }),
        lane: fc.integer({ min: 0, max: 1 }), sub: fc.integer({ min: 0, max: 1 }), speed: fc.double({ min: 0, max: 10, noNaN: true }),
      }), { maxLength: 40 }),
      fc.array(fc.boolean(), { minLength: 10, maxLength: 10 }),
      (cars, lights) => {
        const { sn, routes, st, put } = setup(2);
        for (const c of cars) {
          const e = routes.list[0]!.edges[c.step]!;
          const lane = st.lanes[sn.edgeLaneStart[e]! + c.lane]!;
          const sub = CLASS_PARAMS[c.cls]!.fullWidth ? -1 : c.sub;
          const clash = lane.some((j) => (sub < 0 || st.store.sub[j]! < 0 || st.store.sub[j] === sub)
            && Math.abs(st.store.pos[j]! - c.pos) < 14);
          if (!clash) put(c.cls, c.step, c.pos, { lane: c.lane, sub: c.sub, speed: c.speed });
        }
        const state = new Uint8Array(sn.movementIds.length);
        for (let k = 0; k < 300; k++) {
          state.fill(lights[Math.floor(k / 30)] ? LIGHT_GREEN : LIGHT_RED);
          stepSim(sn, st, routes, state);
          if (findOverlaps(st).length > 0 || !conservation(st).ok || laneConsistency(sn, st, routes).length > 0) return false;
        }
        return true;
      },
    ), { numRuns: 40 });
  });

  it('cạnh rất ngắn (2 m, như ngã tư đường đôi thật): xe không bao giờ nằm quá cuối cạnh, không xuyên nhau', () => {
    const sn = compileNetwork(makeGridNetwork({ cols: 6, rows: 1, blockM: 2, lanes: 1, speedKmh: 50, signals: false }));
    const routes = createRouteTable();
    const from = sn.edgeIndex.get('bW0~g0_0')!;
    const route = addRoute(routes, 'r', extractRoute(sn, routeTree(sn, from, new Uint8Array(sn.edgeIds.length)), sn.edgeIndex.get('g5_0~bE0')!)!);
    const st = createState(sn, 1, 0);
    const green = new Uint8Array(sn.movementIds.length).fill(LIGHT_GREEN);
    for (let k = 0; k < 4; k++) {
      st.spawned++;
      placeVehicle(st, { id: k + 1, cls: k % 2 ? CLS_CAR : CLS_MOTORBIKE, route, step: k, edge: routes.list[route]!.edges[k]!,
        lane: sn.edgeLaneStart[routes.list[route]!.edges[k]!]!, sub: k % 2 ? -1 : 0, pos: 1.95, speed: 12, v0f: 1, spawnT: 0 });
    }
    for (let k = 0; k < 60; k++) {
      stepSim(sn, st, routes, green);
      check(sn, st, routes);
      for (let i = 0; i < st.store.cap; i++) {
        if (st.store.alive[i]) expect(st.store.pos[i]).toBeLessThanOrEqual(sn.edgeLength[st.store.edge[i]!]!);
      }
    }
    expect(st.arrived).toBe(4);
  });

  it('ném lỗi khi moveState sai kích thước', () => {
    const { sn, routes, st } = setup(1);
    expect(() => stepSim(sn, st, routes, new Uint8Array(1))).toThrow('moveState có 1 phần tử');
  });
});
