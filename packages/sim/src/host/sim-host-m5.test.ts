import type { SimEvent } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import type { GatingOptions } from '../control/gating.ts';
import { createSimHost } from './sim-host.ts';
import { fakeClock, network, scenario, setup, SAMPLE } from './sim-host-fixture.ts';

const inner = (id: string): boolean => id.startsWith('g');
const GW = new Set(['g1_0', 'g0_1', 'g2_1', 'g1_2']);
const gating: GatingOptions = {
  region: {
    regionEdgeIds: network.edges.filter((e) => inner(e.from) && inner(e.to)).map((e) => e.id),
    gateways: network.edges.filter((e) => inner(e.to) && !inner(e.from) && GW.has(e.to)).map((e) => ({ nodeId: e.to, inboundEdgeIds: [e.id] })),
  },
  calibration: { kc: 0.0001, method: 'test' },
};

function m5Setup() {
  const events: Array<{ ev: SimEvent; transfer: ArrayBuffer[] }> = [];
  const clock = fakeClock();
  const host = createSimHost({
    scenarios: [{ id: 'luoi', name: 'Lưới', network, scenario }],
    post: (ev, transfer) => events.push({ ev, transfer }), clock, gating,
  });
  let reqId = 0;
  const send = (cmd: Record<string, unknown>): SimEvent => {
    const id = ++reqId;
    host.handle({ reqId: id, cmd });
    return events.map((e) => e.ev).filter((e) => (e.type === 'ack' || e.type === 'error') && e.reqId === id)[0]!;
  };
  const of = <T extends SimEvent['type']>(type: T) => events.map((e) => e.ev).filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
  return { host, events, clock, send, of };
}

describe('sim host — lệnh và sự kiện M5', () => {
  it('spawnEmergency/setGating ack hoặc BAD_ARGUMENT; thiếu kịch bản NO_SCENARIO', () => {
    const { send } = setup();
    expect(send({ type: 'spawnEmergency', fromNode: 'g0_0', toNode: 'g2_2' })).toMatchObject({ code: 'NO_SCENARIO' });
    expect(send({ type: 'setGating', enabled: true })).toMatchObject({ code: 'NO_SCENARIO' });
    expect(send(SAMPLE.setScenario)).toMatchObject({ type: 'ack' });
    expect(send({ type: 'spawnEmergency', fromNode: 'a', toNode: 'b' })).toMatchObject({ type: 'error', cmd: 'spawnEmergency', code: 'BAD_ARGUMENT' });
    expect(send({ type: 'spawnEmergency', fromNode: 'g0_0', toNode: 'g0_0' })).toMatchObject({ code: 'BAD_ARGUMENT' });
    expect(send(SAMPLE.spawnEmergency)).toMatchObject({ type: 'ack', cmd: 'spawnEmergency' });
    expect(send({ type: 'setGating', enabled: false })).toMatchObject({ type: 'error', cmd: 'setGating', code: 'BAD_ARGUMENT' });
    expect(send({ type: 'setGating', enabled: true })).toMatchObject({ type: 'error', cmd: 'setGating', code: 'BAD_ARGUMENT' });
  });

  it('mỗi lần stats/step gửi sự kiện violations, explain, mfd, emergency; step khi chạy trả NOT_PAUSED', () => {
    const { send, of, clock } = m5Setup();
    send(SAMPLE.setScenario);
    expect(send({ type: 'setGating', enabled: false })).toMatchObject({ type: 'ack', cmd: 'setGating' });
    expect(send({ type: 'setGating', enabled: true })).toMatchObject({ type: 'ack', cmd: 'setGating' });
    send({ type: 'setSignalMode', mode: 'max-pressure' });
    send({ type: 'step', count: 130 });
    expect(of('mfd').at(-1)!.view).toMatchObject({ enabled: true, active: true, method: 'test' });
    expect(of('mfd').at(-1)!.view!.gatewayNodeIds.length).toBe(4);
    const ex = of('explain');
    expect(ex.length).toBeGreaterThan(0);
    const seqs = ex.flatMap((e) => e.decisions.map((d) => d.seq));
    expect(seqs.length).toBeGreaterThan(0);
    for (let k = 1; k < seqs.length; k++) expect(seqs[k]!).toBeGreaterThan(seqs[k - 1]!);
    expect(of('violations').every((e) => Array.isArray(e.items))).toBe(true);
    expect(of('emergency').at(-1)!.view.latest).toBeNull();
    expect(send(SAMPLE.spawnEmergency)).toMatchObject({ type: 'ack' });
    expect(of('emergency').at(-1)!.view.latest?.fromNode).toBe('g0_0');
    send({ type: 'play' });
    clock.advance(300);
    const t = of('stats').at(-1)!.stats.simTimeS;
    expect(send({ type: 'step', count: 2 })).toMatchObject({ type: 'error', cmd: 'step', code: 'NOT_PAUSED' });
    expect(of('stats').at(-1)!.stats.simTimeS).toBe(t);
    expect(send({ type: 'pause' })).toMatchObject({ type: 'ack' });
    expect(send({ type: 'step', count: 2 })).toMatchObject({ type: 'ack' });
  });

  it('parseEnvelope vẫn từ chối count sai bằng BAD_ARGUMENT; không cấu hình vùng gating thì mfd null', () => {
    const { send, of } = setup();
    expect(send(SAMPLE.setScenario)).toMatchObject({ type: 'ack' });
    expect(send({ type: 'step', count: 0 })).toMatchObject({ code: 'BAD_ARGUMENT', cmd: 'step' });
    send({ type: 'setSignalMode', mode: 'max-pressure' });
    send({ type: 'step', count: 130 });
    expect(of('mfd').at(-1)!.view).toBeNull();
    expect(of('explain').length).toBeGreaterThan(0);
  });

  it('không cấu hình vùng gating: lệnh setGating trả BAD_ARGUMENT và không ack', () => {
    const { send, events } = setup();
    expect(send(SAMPLE.setScenario)).toMatchObject({ type: 'ack' });
    const before = events.length;
    const reply = send({ type: 'setGating', enabled: true });
    expect(reply).toMatchObject({ type: 'error', cmd: 'setGating', code: 'BAD_ARGUMENT' });
    const acks = events.slice(before).map((e) => e.ev).filter((e) => e.type === 'ack');
    expect(acks).toEqual([]);
    expect(send({ type: 'setGating', enabled: false })).toMatchObject({ type: 'error', code: 'BAD_ARGUMENT' });
  });
});
