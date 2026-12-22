import { loadNetwork } from '@smtf/network';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import { GATES, parseScenario } from '../demand/scenario.ts';
import { compileNetwork, type SimNetwork } from '../engine/network.ts';
import {
  ALL_RED_S, CLASS_PARAMS, CLS_CAR, DT, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, YELLOW_S,
} from '../engine/params.ts';
import { createSim } from '../engine/sim.ts';
import { placeVehicle } from '../engine/spawner.ts';
import { createState, type SimState } from '../engine/state.ts';
import { addRoute, createRouteTable, type RouteTable } from '../routing/static-route.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { freeSlot } from '../vehicles/store.ts';
import {
  ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S, ACTUATED_MIN_GREEN_S, MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S, PRESSURE_SMOOTHING,
} from './signal-params.ts';
import { createSignalRuntime, type SignalRuntime } from './runtime.ts';
import { buildSignalSystem, type SignalSystem } from './system.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const sn = compileNetwork(grid);
const zeroFlow = new Map<string, number>();

interface Harness { sn: SimNetwork; sys: SignalSystem; routes: RouteTable; st: SimState; runtime: SignalRuntime }

function harness(mode: 'fixed' | 'actuated' | 'max-pressure' = 'fixed'): Harness {
  const sys = buildSignalSystem(sn, zeroFlow);
  const routes = createRouteTable();
  const st = createState(sn, 1, 0);
  return { sn, sys, routes, st, runtime: createSignalRuntime(sn, routes, sys, mode) };
}

function moveOf(sys: SignalSystem, ci: number, gi: number): number {
  for (let m = 0; m < sys.moveCtrl.length; m++) {
    if (sys.moveCtrl[m] === ci && sys.moveGroup[m] === gi) return m;
  }
  throw new Error(`Không có chuyển động cho bộ điều khiển ${ci} nhóm ${gi}`);
}

function put(h: Harness, m: number, id: number, pos?: number): number {
  const fe = h.sn.moveFrom[m]!;
  const te = h.sn.moveTo[m]!;
  const rid = addRoute(h.routes, `r${fe}>${te}`, { edges: Int32Array.of(fe, te), moves: Int32Array.of(m) });
  const len = CLASS_PARAMS[CLS_CAR]!.lengthM;
  const p = pos ?? Math.max(len + 1, h.sn.edgeLength[fe]! - 5);
  return placeVehicle(h.st, {
    id, cls: CLS_CAR, route: rid, step: 0, edge: fe, lane: h.sn.edgeLaneStart[fe]!, sub: -1, pos: p, speed: 0, v0f: 1, spawnT: 0,
  });
}

/** Chạy các bước k0..k1 (thời điểm t = k·DT), gọi `onStep(k)` sau update; trả đèn từng chuyển động theo k. */
function runSteps(
  h: Harness, k0: number, k1: number, moves: number[], onStep?: (k: number) => void,
): Array<Map<number, number>> {
  const out = moves.map(() => new Map<number, number>());
  for (let k = k0; k <= k1; k++) {
    h.st.time = k * DT;
    h.runtime.update(h.st);
    moves.forEach((m, i) => out[i]!.set(k, h.sys.moveState[m]!));
    onStep?.(k);
  }
  return out;
}

describe('đèn cảm ứng', () => {
  it('hằng số spec: xanh tối thiểu 7 s, khe hụt 3 s, trần 60 s', () => {
    expect([ACTUATED_MIN_GREEN_S, ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S]).toEqual([7, 3, 60]);
    expect(YELLOW_S + ALL_RED_S).toBe(4);
  });

  it('không có xe: xanh 7 s → vàng 3 s → đỏ toàn phần 1 s → nhóm kế tiếp xanh', () => {
    const h = harness('actuated');
    const m0 = moveOf(h.sys, 0, 0);
    const m1 = moveOf(h.sys, 0, 1);
    const [a, b] = runSteps(h, 0, 24, [m0, m1]);
    for (let k = 0; k <= 13; k++) expect(a!.get(k), `bước ${k}`).toBe(LIGHT_GREEN);
    for (let k = 14; k <= 19; k++) expect(a!.get(k), `bước ${k}`).toBe(LIGHT_YELLOW);
    for (let k = 20; k <= 21; k++) expect(a!.get(k), `bước ${k}`).toBe(LIGHT_RED);
    expect(a!.get(22)).toBe(LIGHT_RED);
    expect(b!.get(22)).toBe(LIGHT_GREEN);
  });

  it('xe đến thì kéo dài xanh; hết xe 3 s thì vàng', () => {
    const h = harness('actuated');
    const m0 = moveOf(h.sys, 0, 0);
    const slot = put(h, m0, 1);
    const [lights] = runSteps(h, 0, 22, [m0], (k) => { if (k === 10) freeSlot(h.st.store, slot); });
    // Phát hiện tới t = 5,0 s (bước 10); ngừng 3 s → pha xanh kết thúc ở t = 8,0 s (bước 16).
    expect(lights!.get(15)).toBe(LIGHT_GREEN);
    expect(lights!.get(16)).toBe(LIGHT_YELLOW);
  });

  it('có xe liên tục: xanh bị chặn trên đúng 60 s', () => {
    const h = harness('actuated');
    const m0 = moveOf(h.sys, 0, 0);
    put(h, m0, 1);
    const [lights] = runSteps(h, 0, 124, [m0]);
    expect(lights!.get(119)).toBe(LIGHT_GREEN);
    expect(lights!.get(120)).toBe(LIGHT_YELLOW);
  });
});

describe('max-pressure và chống bỏ đói', () => {
  it('hằng số: xanh tối thiểu 7 s, trần chờ 90 s', () => {
    expect([MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S]).toEqual([7, 90]);
  });

  it('nhóm kẹt hơn được giữ xanh; nhóm chờ chạm 86 s + 4 s chuyển pha thì được xanh ở đúng 90 s', () => {
    const h = harness('max-pressure');
    const m0 = moveOf(h.sys, 0, 0);
    const m1 = moveOf(h.sys, 0, 1);
    for (let i = 0; i < 10; i++) put(h, m0, 100 + i, 5 + i * 6);
    put(h, m1, 200);
    h.st.time = 0;
    h.runtime.update(h.st);
    const v0 = h.runtime.view(h.st).controllers[0]!;
    expect(v0.groups[0]!.pressure).toBeGreaterThan(v0.groups[1]!.pressure);
    expect(v0.groups.map((g) => g.phaseIds[0]).sort()).toEqual(['g0_0:A', 'g0_0:B']);
    const [a, b] = runSteps(h, 1, 180, [m0, m1]);
    expect(a!.get(13)).toBe(LIGHT_GREEN); // xanh tối thiểu 7 s
    expect(a!.get(14)).toBe(LIGHT_GREEN); // áp lực nhóm 0 cao hơn: giữ xanh sau 7 s
    expect(a!.get(171)).toBe(LIGHT_GREEN); // t = 85,5 s
    expect(a!.get(172)).toBe(LIGHT_YELLOW); // t = 86,0 s: chờ 86 + 4 = 90
    expect(a!.get(178)).toBe(LIGHT_RED); // t = 89,0 s: đỏ toàn phần
    expect(a!.get(180)).toBe(LIGHT_RED); // t = 90,0 s: nhóm 0 đỏ
    expect(b!.get(180)).toBe(LIGHT_GREEN); // t = 90,0 s: nhóm 1 xanh
    expect(h.runtime.maxGroupWaitS()).toBeLessThanOrEqual(MAX_WAIT_S + 1e-9);
    expect(h.runtime.maxGroupWaitS()).toBeCloseTo(90, 6);
  });

  it('không để nhóm pha nào chờ quá 90 s qua nhiều seed và mức tải (kiểm theo thuộc tính)', () => {
    fc.assert(fc.property(
      fc.integer({ min: 0, max: 0xffff_ffff }),
      fc.integer({ min: 300, max: 1200 }),
      (seed, rate) => {
        const scenario = parseScenario({
          id: 'thu-mp', name: 'Thử MP', description: 'Thử max-pressure', source: 'giả định cho test',
          mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
          od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: rate }))),
          closedStreets: [], warmStartVehicles: 80,
        });
        const sim = createSim({ network: grid, scenario, seed, signalMode: 'max-pressure' });
        sim.step(900);
        return sim.runtime.maxGroupWaitS() <= MAX_WAIT_S + 1e-9;
      },
    ), { numRuns: 6 });
  });
});

describe('điều khiển tay', () => {
  it('ép nhóm khác nhóm đang xanh: vàng 3 s → đỏ toàn phần 1 s → nhóm ép xanh; thời hạn tính từ lúc nhóm ép xanh', () => {
    const h = harness('fixed');
    const m0 = moveOf(h.sys, 0, 0);
    const m1 = moveOf(h.sys, 0, 1);
    // t = 0, kế hoạch cố định đang xanh nhóm 0; ép nhóm 1 trong 1 s.
    h.runtime.setPhase('g0_0', 'g0_0:B', 1, 0);
    const v = h.runtime.view(h.st).controllers[0]!;
    expect(v.manualRemainingS).toBe(1);
    expect(v.groups[0]!.state).toBe(LIGHT_YELLOW);
    expect(v.groups[1]!.state).toBe(LIGHT_RED);
    const rem = new Map<number, number | null>();
    const [a, b] = runSteps(h, 0, 18, [m0, m1], (k) => {
      if (k === 8 || k === 9 || k === 10) rem.set(k, h.runtime.view(h.st).controllers[0]!.manualRemainingS);
    });
    for (let k = 0; k <= 5; k++) {
      expect(a!.get(k), `vàng nhóm 0 bước ${k}`).toBe(LIGHT_YELLOW);
      expect(b!.get(k), `nhóm 1 đỏ bước ${k}`).toBe(LIGHT_RED);
    }
    for (let k = 6; k <= 7; k++) {
      expect(a!.get(k), `đỏ toàn phần bước ${k}`).toBe(LIGHT_RED);
      expect(b!.get(k), `đỏ toàn phần bước ${k}`).toBe(LIGHT_RED);
    }
    for (let k = 8; k <= 9; k++) {
      expect(a!.get(k), `nhóm ép xanh bước ${k}`).toBe(LIGHT_RED);
      expect(b!.get(k), `nhóm ép xanh bước ${k}`).toBe(LIGHT_GREEN);
    }
    // Hết hạn t=5 s (bước 10); kế hoạch lúc này đang xanh nhóm 0 nên phải vàng nhóm 1 → đỏ → trở lại kế hoạch.
    for (let k = 10; k <= 15; k++) {
      expect(a!.get(k), `trả nhóm vàng bước ${k}`).toBe(LIGHT_RED);
      expect(b!.get(k), `trả nhóm vàng bước ${k}`).toBe(LIGHT_YELLOW);
    }
    for (let k = 16; k <= 17; k++) {
      expect(a!.get(k), `trả nhóm đỏ toàn phần bước ${k}`).toBe(LIGHT_RED);
      expect(b!.get(k), `trả nhóm đỏ toàn phần bước ${k}`).toBe(LIGHT_RED);
    }
    expect(a!.get(18)).toBe(LIGHT_GREEN); // t = 9 s: kế hoạch xanh nhóm 0
    expect(b!.get(18)).toBe(LIGHT_RED);
    expect(rem.get(8)).toBe(1); // t = 4 s: nhóm ép bắt đầu xanh, hạn 1 s tính từ đây
    expect(rem.get(9)).toBeCloseTo(0.5, 9);
    expect(rem.get(10)).toBeNull();
  });

  it('đèn cảm ứng: hết hạn tay rồi đổi nhóm tiếp theo cũng qua vàng 3 s → đỏ toàn phần 1 s → xanh', () => {
    const h = harness('actuated');
    const m0 = moveOf(h.sys, 0, 0);
    const m1 = moveOf(h.sys, 0, 1);
    h.runtime.setPhase('g0_0', 'g0_0:B', 1, 0);
    const [a, b] = runSteps(h, 0, 24, [m0, m1]);
    // t=0..2,5 vàng nhóm 0; t=3..3,5 đỏ toàn phần; t=4 nhóm 1 xanh (hạn 1 s → t=5 hết hạn)
    for (let k = 8; k <= 15; k++) expect(b!.get(k), `nhóm ép xanh bước ${k}`).toBe(LIGHT_GREEN);
    for (let k = 16; k <= 21; k++) expect(b!.get(k), `nhóm 1 vàng bước ${k}`).toBe(LIGHT_YELLOW);
    for (let k = 22; k <= 23; k++) {
      expect(a!.get(k), `đỏ toàn phần bước ${k}`).toBe(LIGHT_RED);
      expect(b!.get(k), `đỏ toàn phần bước ${k}`).toBe(LIGHT_RED);
    }
    expect(a!.get(24)).toBe(LIGHT_GREEN); // nhóm 0 xanh sau đỏ toàn phần
    expect(b!.get(24)).toBe(LIGHT_RED);
  });

  it('từ chối pha không có, sai nút, thời lượng không dương', () => {
    const h = harness('fixed');
    expect(() => h.runtime.setPhase('g0_0', 'g0_0:Z', 5)).toThrow('Không có pha');
    expect(() => h.runtime.setPhase('g0_1', 'g0_0:A', 5)).toThrow('không thuộc nút');
    expect(() => h.runtime.setPhase('g0_0', 'g0_0:A', 0)).toThrow('Thời lượng');
  });
});

describe('làn sóng xanh áp cho đèn cảm ứng và đổi chế độ', () => {
  const net = loadNetwork(networkJson as unknown);
  it('đèn cảm ứng khởi đầu theo đúng pha của kế hoạch có offset làn sóng xanh', () => {
    const scenario = parseScenario(sangJson);
    const sim = createSim({ network: net, scenario, seed: 1, signalMode: 'actuated' });
    const view = sim.signalView();
    expect(view.mode).toBe('actuated');
    expect(view.wave.controllers.map((e) => e.controllerId)).toEqual(['c:n75617751', 'c:n75618029']);
    const down = view.controllers.find((c) => c.id === 'c:n75618029')!;
    expect(down.offsetS).toBeGreaterThan(0);
    expect(down.activeGroup).toBe(1);
    expect(down.groups[1]!.state).toBe(LIGHT_GREEN);
    const up = view.controllers.find((c) => c.id === 'c:n75617751')!;
    expect(up.activeGroup).toBe(0);
  });

  it('áp lực trong view là số đã làm mượt mà bộ chọn pha dùng, không phải số tức thời', () => {
    const h = harness('max-pressure');
    const m = moveOf(h.sys, 0, 1);
    put(h, m, 1);
    const seen: number[] = [];
    runSteps(h, 0, 60, [], () => seen.push(h.runtime.view(h.st).controllers[0]!.groups[1]!.pressure));
    const settled = seen.at(-1)!;
    expect(settled).toBeGreaterThan(0);
    expect(seen[0]!).toBeCloseTo(settled * PRESSURE_SMOOTHING, 2);
    expect(seen[1]!).toBeGreaterThan(seen[0]!);
  });

  it('setMode đổi chế độ giữa chừng và trả lại fixed', () => {
    const h = harness('fixed');
    expect(h.runtime.mode).toBe('fixed');
    h.runtime.setMode('max-pressure');
    expect(h.runtime.mode).toBe('max-pressure');
    expect(h.runtime.view(h.st).mode).toBe('max-pressure');
    h.runtime.setMode('fixed');
    expect(h.runtime.mode).toBe('fixed');
  });
});
