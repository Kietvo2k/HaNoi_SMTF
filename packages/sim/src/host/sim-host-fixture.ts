import type { SimCommand, SimCommandType, SimEvent } from '@smtf/shared';
import { expect } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { createSimHost, type HostClock } from './sim-host.ts';

export const network = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
export const scenario = parseScenario({
  id: 'luoi', name: 'Lưới', description: 'Lưới thử', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 300 }))),
  closedStreets: [], warmStartVehicles: 50,
});

// Đồng hồ giả: advance(ms) chạy các hàm hẹn giờ đúng số lần.
export function fakeClock(): HostClock & { advance(ms: number): void } {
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

export function setup() {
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

export const SAMPLE: Record<SimCommandType, SimCommand> = {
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

export const IMPLEMENTED: SimCommandType[] = [
  'setScenario', 'setSignalMode', 'setPhase', 'closeEdge', 'openEdge', 'spawnEmergency', 'setGuidanceShare', 'setAntiHerding',
  'setGating', 'play', 'pause', 'step', 'setSpeed',
];
