import { describe, expect, it } from 'vitest';
import { compileDemand } from '../demand/demand.ts';
import { parseScenario } from '../demand/scenario.ts';
import { compileNetwork } from '../engine/network.ts';
import { CLS_CAR, CLS_MOTORBIKE, DT } from '../engine/params.ts';
import { createSim } from '../engine/sim.ts';
import { placeVehicle } from '../engine/spawner.ts';
import { createState } from '../engine/state.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { kpiOf, updateKpi, WAIT_SPEED_MPS } from './kpi.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const sn = compileNetwork(grid);

describe('updateKpi', () => {
  it('cộng thời gian chờ cho xe dưới ngưỡng tốc độ, xe đang chạy thì không', () => {
    expect(WAIT_SPEED_MPS).toBe(0.5);
    const st = createState(sn, 1, 0);
    const lane = sn.edgeLaneStart[0]!;
    const car = placeVehicle(st, { id: 1, cls: CLS_CAR, route: 0, step: 0, edge: 0, lane, sub: -1, pos: 10, speed: 0, v0f: 1, spawnT: 0 });
    placeVehicle(st, { id: 2, cls: CLS_MOTORBIKE, route: 0, step: 0, edge: 0, lane: sn.edgeLaneStart[1]!, sub: 0, pos: 20, speed: 5, v0f: 1, spawnT: 0 });
    updateKpi(st);
    updateKpi(st);
    expect(st.store.wait[car]).toBeCloseTo(2 * DT, 12);
    expect(st.waiting).toBe(1);
    expect(st.maxQueue).toBe(1);
  });

  it('hàng đợi dài nhất là đỉnh số xe chờ cùng lúc, không phải tổng số xe', () => {
    const st = createState(sn, 1, 0);
    const lane = sn.edgeLaneStart[0]!;
    const put = (id: number, pos: number, speed: number): void => {
      placeVehicle(st, { id, cls: CLS_MOTORBIKE, route: 0, step: 0, edge: 0, lane, sub: id % 2, pos, speed, v0f: 1, spawnT: 0 });
    };
    put(1, 10, 0);
    put(2, 20, 0);
    updateKpi(st);
    expect(st.maxQueue).toBe(2);
    st.store.speed[0] = 5;
    st.store.speed[1] = 5;
    updateKpi(st);
    expect(st.waiting).toBe(0);
    expect(st.maxQueue).toBe(2);
  });
});

describe('kpiOf', () => {
  it('tính thời gian chờ TB, PCU/phút, số xe né kẹt = 0 khi chưa có M3', () => {
    const st = createState(sn, 1, 0);
    st.arrived = 2;
    st.waitTimeSum = 10;
    st.arrivedPcu = 3.2;
    st.time = 120;
    st.maxQueue = 7;
    expect(kpiOf(st)).toEqual({ avgWaitS: 5, maxQueue: 7, throughputPcuPerMin: 1.6, avoidedJams: 0, pendingVehicles: 0 });
  });

  it('tính cả xe đang kẹt chưa đến: mẫu số gồm xe đã đến + xe còn sống; pendingVehicles báo hàng chờ vào mạng', () => {
    const st = createState(sn, 1, 0);
    const lane = sn.edgeLaneStart[0]!;
    const car = placeVehicle(st, { id: 1, cls: CLS_CAR, route: 0, step: 0, edge: 0, lane, sub: -1, pos: 10, speed: 0, v0f: 1, spawnT: 0 });
    updateKpi(st);
    updateKpi(st); // xe kẹt 1 s, chưa đến đích
    let k = kpiOf(st);
    expect(k.avgWaitS).not.toBeNull();
    expect(k.avgWaitS!).toBeCloseTo(2 * DT, 12);
    expect(k.avgWaitS!).toBeGreaterThan(0);
    expect(st.store.wait[car]).toBeCloseTo(2 * DT, 12);
    st.arrived = 1;
    st.waitTimeSum = 2;
    st.pending[0]!.push({ id: 2, cls: CLS_CAR, route: 0, v0f: 1, spawnT: 0 });
    k = kpiOf(st);
    expect(k.avgWaitS!).toBeCloseTo((2 + 2 * DT) / 2, 12);
    expect(k.pendingVehicles).toBe(1);
  });

  it('chưa có xe vào mạng hoặc thời gian 0 thì trả null/0, không NaN', () => {
    const st = createState(sn, 1, 0);
    expect(kpiOf(st)).toEqual({ avgWaitS: null, maxQueue: 0, throughputPcuPerMin: 0, avoidedJams: 0, pendingVehicles: 0 });
  });
});

describe('createSim cộng KPI trong lúc chạy', () => {
  const scenario = parseScenario({
    id: 'luoi-kpi', name: 'Lưới KPI', description: 'Thử KPI', source: 'giả định cho test',
    mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
    od: [{ from: 'tay', to: 'dong', vehPerHour: 1200 }, { from: 'bac', to: 'nam', vehPerHour: 1200 }],
    closedStreets: [], warmStartVehicles: 0,
  });
  const demand = compileDemand(sn, scenario);

  it('chạy 600 bước: mọi KPI hữu hạn, thông lượng khớp PCU đã đến / thời gian', () => {
    const sim = createSim({ network: grid, scenario, seed: 4 });
    sim.step(600);
    const c = sim.counters();
    expect(c.kpi.avgWaitS).not.toBeNull();
    expect(c.kpi.avgWaitS!).toBeGreaterThanOrEqual(0);
    expect(c.kpi.maxQueue).toBeGreaterThan(0);
    expect(c.kpi.avoidedJams).toBe(0);
    expect(c.kpi.pendingVehicles).toBeGreaterThanOrEqual(0);
    expect(c.arrived).toBeGreaterThan(0);
    expect(c.kpi.throughputPcuPerMin).toBeCloseTo(sim.state.arrivedPcu / (sim.state.time / 60), 12);
    expect(c.kpi.throughputPcuPerMin).toBeGreaterThan(0);
    expect(demand.streams.length).toBeGreaterThan(0);
  });
});
