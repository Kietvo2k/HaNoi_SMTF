import { SIM_COMMAND_TYPES, SNAPSHOT_STRIDE, type SimCommand, type SimCommandType, type SimEvent } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { pointAlong, writeSnapshot } from '../engine/snapshot.ts';
import { createSim } from '../engine/sim.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { createSimHost, type HostClock } from './sim-host.ts';

const network = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const scenario = parseScenario({
  id: 'luoi', name: 'Lưới', description: 'Lưới thử', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 300 }))),
  closedStreets: [], warmStartVehicles: 50,
});

// Đồng hồ giả: advance(ms) chạy các hàm hẹn giờ đúng số lần.
function fakeClock(): HostClock & { advance(ms: number): void } {
  let t = 0;
  const timers: Array<{ ms: number; next: number; fn: () => void; on: boolean }> = [];
  return {
    now: () => t,
    every(ms, fn) {
      const timer = { ms, next: t + ms, fn, on: true };
      timers.push(timer);
      return () => { timer.on = false; };
    },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = timers.filter((x) => x.on && x.next <= end).sort((a, b) => a.next - b.next)[0];
        if (!due) break;
        t = due.next;
        due.next += due.ms;
        due.fn();
      }
      t = end;
    },
  };
}

function setup() {
  const events: Array<{ ev: SimEvent; transfer: ArrayBuffer[] }> = [];
  const clock = fakeClock();
  const host = createSimHost({ scenarios: [{ id: 'luoi', name: 'Lưới', network, scenario }], post: (ev, transfer) => events.push({ ev, transfer }), clock });
  let reqId = 0;
  const send = (cmd: SimCommand | Record<string, unknown>): SimEvent => {
    const id = ++reqId;
    host.handle({ reqId: id, cmd });
    const reply = events.map((e) => e.ev).filter((e) => (e.type === 'ack' || e.type === 'error') && e.reqId === id);
    expect(reply).toHaveLength(1);
    return reply[0]!;
  };
  const of = <T extends SimEvent['type']>(type: T) => events.map((e) => e.ev).filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
  return { host, events, clock, send, of };
}

const SAMPLE: Record<SimCommandType, SimCommand> = {
  setScenario: { type: 'setScenario', scenarioId: 'luoi', seed: 3 },
  setSignalMode: { type: 'setSignalMode', mode: 'max-pressure' },
  setPhase: { type: 'setPhase', node: 'g1_1', phaseId: 'g1_1:A', durationS: 20 },
  closeEdge: { type: 'closeEdge', edgeId: 'g0_0~g1_0' },
  openEdge: { type: 'openEdge', edgeId: 'g0_0~g1_0' },
  spawnEmergency: { type: 'spawnEmergency', fromNode: 'g0_0', toNode: 'g2_2' },
  setGuidanceShare: { type: 'setGuidanceShare', share: 0.3 },
  setAntiHerding: { type: 'setAntiHerding', enabled: true },
  setGating: { type: 'setGating', enabled: true },
  play: { type: 'play' },
  pause: { type: 'pause' },
  step: { type: 'step', count: 2 },
  setSpeed: { type: 'setSpeed', speed: 5 },
};
const IMPLEMENTED: SimCommandType[] = ['setScenario', 'setSignalMode', 'setPhase', 'play', 'pause', 'step', 'setSpeed'];

describe('ảnh chụp', () => {
  it('pointAlong nội suy trên đường gấp khúc và cho hướng', () => {
    const g = { xs: Float64Array.of(0, 10, 10), ys: Float64Array.of(0, 0, 10), cum: Float64Array.of(0, 10, 20) };
    const out = new Float64Array(3);
    pointAlong(g, 5, out);
    expect(Array.from(out)).toEqual([5, 0, 0]);
    pointAlong(g, 15, out);
    expect(out[0]).toBeCloseTo(10, 12);
    expect(out[1]).toBeCloseTo(5, 12);
    expect(out[2]).toBeCloseTo(Math.PI / 2, 12);
    pointAlong(g, 99, out);
    expect(out[1]).toBeCloseTo(10, 12);
  });

  it('mỗi xe 6 số; xe đi về phía Đông lệch sang phải (về phía Nam) so với tim đường', () => {
    const sim = createSim({ network, scenario, seed: 1 });
    const buf = writeSnapshot(sim.net, sim.state);
    expect(buf.length).toBe(sim.state.store.count * SNAPSHOT_STRIDE);
    const s = sim.state.store;
    let matched = 0;
    for (let k = 0, i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      expect(buf[k]).toBe(s.id[i]);
      expect(buf[k + 4]).toBe(s.cls[i]);
      const g = sim.net.geom[s.edge[i]!]!;
      const heading = buf[k + 3]!;
      if (Math.abs(heading) < 0.01) {
        matched++;
        expect(buf[k + 2]!).toBeLessThan(g.ys[0]!); // hướng Đông
      }
      k += SNAPSHOT_STRIDE;
    }
    expect(matched).toBeGreaterThan(0);
  });
});

describe('sim host', () => {
  it('khởi tạo báo ready kèm danh sách kịch bản', () => {
    const { of } = setup();
    expect(of('ready')[0]!.scenarios).toEqual([{ id: 'luoi', name: 'Lưới' }]);
  });

  it('mọi lệnh của hợp đồng đều có đúng một ack hoặc error; lệnh của mốc sau trả NOT_IMPLEMENTED', () => {
    const { send } = setup();
    send(SAMPLE.setScenario);
    for (const type of SIM_COMMAND_TYPES) {
      const r = send(SAMPLE[type]);
      if (IMPLEMENTED.includes(type)) expect(r).toEqual({ type: 'ack', reqId: expect.any(Number), cmd: type });
      else expect(r).toMatchObject({ type: 'error', cmd: type, code: 'NOT_IMPLEMENTED' });
    }
  });

  it('lỗi có mã: thông điệp sai, tham số sai, kịch bản lạ, chưa nạp kịch bản', () => {
    const { host, send, of } = setup();
    host.handle('rác');
    expect(of('error')[0]).toMatchObject({ reqId: null, code: 'BAD_MESSAGE' });
    expect(send({ type: 'setSpeed', speed: 7 })).toMatchObject({ code: 'BAD_ARGUMENT', cmd: 'setSpeed' });
    expect(send({ type: 'setScenario', scenarioId: 'khong-co', seed: 1 })).toMatchObject({ code: 'UNKNOWN_SCENARIO' });
    expect(send({ type: 'play' })).toMatchObject({ code: 'NO_SCENARIO' });
    expect(send({ type: 'step', count: 1 })).toMatchObject({ code: 'NO_SCENARIO' });
  });

  it('setScenario gửi scenarioLoaded, ảnh chụp và thống kê ban đầu', () => {
    const { send, of } = setup();
    send(SAMPLE.setScenario);
    expect(of('scenarioLoaded')[0]!.info).toMatchObject({ id: 'luoi', seed: 3, vehiclesPerHour: 3600, signalControllers: 9 });
    expect(of('snapshot')[0]!.count).toBe(50);
    expect(of('stats')[0]!.stats).toMatchObject({ simTimeS: 0, active: 50, running: false, speed: 1 });
  });

  it('play ở 10×: 1 giây đồng hồ → 10 giây sim, 10 ảnh chụp có chuyển quyền buffer, 1 thống kê', () => {
    const { send, of, events, clock } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'setSpeed', speed: 10 });
    send({ type: 'play' });
    const before = of('snapshot').length;
    clock.advance(1000);
    const snaps = events.filter((e) => e.ev.type === 'snapshot').slice(before);
    expect(snaps).toHaveLength(10);
    expect(snaps.every((e) => e.transfer.length === 1 && e.transfer[0] === (e.ev as { buf: Float32Array }).buf.buffer)).toBe(true);
    const stats = of('stats').at(-1)!.stats;
    expect(stats.simTimeS).toBe(10);
    expect(stats.running).toBe(true);
    expect(stats.achievedX).toBeCloseTo(10, 6);
    send({ type: 'pause' });
    clock.advance(1000);
    expect(of('stats').at(-1)!.stats.simTimeS).toBe(10);
  });

  it('play ở 1× và 5×: 100 nhịp × 100 ms cho đúng thời gian sim', () => {
    for (const [speed, expected] of [[1, 10], [5, 50]] as const) {
      const { send, of, clock } = setup();
      send(SAMPLE.setScenario);
      if (speed !== 1) send({ type: 'setSpeed', speed });
      send({ type: 'play' });
      clock.advance(100 * 100);
      expect(of('stats').at(-1)!.stats.simTimeS).toBeCloseTo(expected, 0);
    }
  });

  it('không gửi ảnh chụp trùng simTimeS khi nhịp không chạy bước nào (1×)', () => {
    const { send, of, events, clock } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'play' });
    clock.advance(1000);
    const snaps = events.map((e) => e.ev).filter((e): e is Extract<SimEvent, { type: 'snapshot' }> => e.type === 'snapshot');
    expect(snaps.map((e) => e.simTimeS)).toEqual([0, 0.5, 1]);
    expect(of('stats').at(-1)!.stats.simTimeS).toBe(1);
  });

  it('lỗi trong vòng chạy: dừng, gửi error INTERNAL và stats running=false', () => {
    const events: Array<{ ev: SimEvent; transfer: ArrayBuffer[] }> = [];
    const base = fakeClock();
    let broken = false;
    const clock: HostClock = {
      now: () => {
        if (broken) throw new Error('đồng hồ hỏng');
        return base.now();
      },
      every: (ms, fn) => base.every(ms, fn),
    };
    const host = createSimHost({ scenarios: [{ id: 'luoi', name: 'Lưới', network, scenario }], post: (ev, transfer) => events.push({ ev, transfer }), clock });
    host.handle({ reqId: 1, cmd: SAMPLE.setScenario });
    host.handle({ reqId: 2, cmd: { type: 'play' } });
    broken = true;
    base.advance(100);
    const evs = events.map((e) => e.ev);
    expect(evs.some((e) => e.type === 'error' && e.reqId === null && e.code === 'INTERNAL')).toBe(true);
    const stats = evs.filter((e): e is Extract<SimEvent, { type: 'stats' }> => e.type === 'stats').at(-1)!;
    expect(stats.stats.running).toBe(false);
  });

  it('capacityX là số hữu hạn dương khi tính cả thời gian gửi ảnh chụp', () => {
    const base = fakeClock();
    let workMs = 0;
    const events: Array<{ ev: SimEvent; transfer: ArrayBuffer[] }> = [];
    const clock: HostClock = { now: () => base.now() + workMs, every: (ms, fn) => base.every(ms, fn) };
    const host = createSimHost({
      scenarios: [{ id: 'luoi', name: 'Lưới', network, scenario }],
      post: (ev, transfer) => {
        if (ev.type === 'snapshot') workMs += 1;
        events.push({ ev, transfer });
      },
      clock,
    });
    host.handle({ reqId: 1, cmd: SAMPLE.setScenario });
    host.handle({ reqId: 2, cmd: { type: 'setSpeed', speed: 10 } });
    host.handle({ reqId: 3, cmd: { type: 'play' } });
    base.advance(1000);
    const stats = events.map((e) => e.ev).filter((e): e is Extract<SimEvent, { type: 'stats' }> => e.type === 'stats').at(-1)!.stats;
    expect(stats.capacityX).not.toBeNull();
    expect(Number.isFinite(stats.capacityX!)).toBe(true);
    expect(stats.capacityX!).toBeGreaterThan(0);
  });

  it('step khi đang chạy thì tạm dừng rồi chạy đúng số bước', () => {
    const { send, of, clock } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'play' });
    clock.advance(1000);
    const t = of('stats').at(-1)!.stats.simTimeS;
    send({ type: 'step', count: 4 });
    const s = of('stats').at(-1)!.stats;
    expect(s.running).toBe(false);
    expect(s.simTimeS).toBe(t + 2);
  });

  it('cùng seed thì cùng hash qua host như chạy createSim trực tiếp', () => {
    const { send, of } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'step', count: 40 });
    const direct = createSim({ network, scenario, seed: 3 });
    direct.step(40);
    expect(of('stats').at(-1)!.stats.hash).toBe(direct.hash());
  });

  it('stats có kpi; mỗi lần gửi stats kèm sự kiện signals', () => {
    const { send, of } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'step', count: 4 });
    const st = of('stats').at(-1)!.stats;
    expect(st.kpi).toMatchObject({ maxQueue: expect.any(Number), avoidedJams: 0 });
    const view = of('signals').at(-1)!.view;
    expect(view.mode).toBe('fixed');
    expect(view.controllers).toHaveLength(9);
    expect(view.wave.controllers).toEqual([]);
  });

  it('setSignalMode đổi chế độ và gửi signals mới; chưa nạp kịch bản thì NO_SCENARIO', () => {
    const { send, of } = setup();
    expect(send({ type: 'setSignalMode', mode: 'actuated' })).toMatchObject({ code: 'NO_SCENARIO' });
    send(SAMPLE.setScenario);
    expect(send({ type: 'setSignalMode', mode: 'max-pressure' })).toMatchObject({ type: 'ack', cmd: 'setSignalMode' });
    expect(of('signals').at(-1)!.view.mode).toBe('max-pressure');
    send({ type: 'setSignalMode', mode: 'actuated' });
    expect(of('signals').at(-1)!.view.mode).toBe('actuated');
  });

  it('setSignalMode từ chối chế độ ngoài hợp đồng bằng BAD_ARGUMENT và giữ nguyên chế độ hiện tại', () => {
    const { send, of } = setup();
    send(SAMPLE.setScenario);
    expect(send({ type: 'setSignalMode', mode: 'actuated' })).toMatchObject({ type: 'ack', cmd: 'setSignalMode' });
    const bad = send({ type: 'setSignalMode', mode: 'turbo' });
    expect(bad).toMatchObject({ type: 'error', cmd: 'setSignalMode', code: 'BAD_ARGUMENT' });
    expect(of('signals').at(-1)!.view.mode).toBe('actuated');
  });

  it('setPhase ghi đè pha có thời hạn; pha/nút sai trả BAD_ARGUMENT', () => {
    const { send, of } = setup();
    expect(send({ type: 'setPhase', node: 'g1_1', phaseId: 'g1_1:A', durationS: 10 })).toMatchObject({ code: 'NO_SCENARIO' });
    send(SAMPLE.setScenario);
    expect(send({ type: 'setPhase', node: 'g1_1', phaseId: 'g1_1:A', durationS: 12 })).toMatchObject({ type: 'ack', cmd: 'setPhase' });
    const c = of('signals').at(-1)!.view.controllers.find((x) => x.id === 'c:g1_1')!;
    expect(c.manualRemainingS).toBe(12);
    expect(c.groups[0]!.phaseIds).toContain('g1_1:A');
    expect(c.groups[0]!.state).toBe(2);
    const badPhase = send({ type: 'setPhase', node: 'g1_1', phaseId: 'g1_1:Z', durationS: 12 });
    expect(badPhase).toMatchObject({ type: 'error', cmd: 'setPhase', code: 'BAD_ARGUMENT' });
    if (badPhase.type === 'error') expect(badPhase.message).toContain('Không có pha');
    expect(send({ type: 'setPhase', node: 'g0_0', phaseId: 'g1_1:A', durationS: 12 })).toMatchObject({ code: 'BAD_ARGUMENT' });
  });
});
