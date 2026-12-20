import { describe, expect, it } from 'vitest';
import { SAMPLE, setup } from './sim-host-fixture.ts';

describe('sim host — đèn thông minh và KPI (M4)', () => {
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
