import { describe, expect, it } from 'vitest';
import { describeDecision, type NodeLabel } from '../explain/describe.ts';
import type { DecisionInput } from '../explain/log.ts';
import { ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S, ACTUATED_MIN_GREEN_S, MAX_WAIT_S } from './signal-params.ts';
import { capturePhase, emitSwitchDecision } from './signal-explain.ts';
import type { MachineState } from './machine.ts';

const label: NodeLabel = () => 'Nút thử';
const machine = (o: Partial<MachineState> = {}): MachineState => ({
  activeGroup: 0, phase: 'yellow', phaseT: 0, nextGroup: 1, lastDetectT: -Infinity,
  waitS: Float64Array.of(0, 0, 0), pressures: Float64Array.of(1, 5, 3), ...o,
});
const caps = (o: Partial<MachineState> = {}): ReturnType<typeof capturePhase> =>
  capturePhase(machine({ phase: 'green', ...o }));

function run(mode: 'actuated' | 'max-pressure', pre: ReturnType<typeof capturePhase>, cs: MachineState, n = 3,
  demands?: readonly number[]): DecisionInput[] {
  const out: DecisionInput[] = [];
  emitSwitchDecision((d) => out.push(d), 12, 'n1', mode, pre, cs, n, demands);
  return out;
}

describe('signal-explain: mô tả đúng lý do chuyển pha', () => {
  it('max-pressure: chỉ ghi argmax "A > B" khi pha chọn thực sự áp lực lớn hơn các pha được xét', () => {
    const cs = machine({ pressures: Float64Array.of(1, 5, 3), waitS: Float64Array.of(0, 0, 0) });
    const ds = run('max-pressure', caps({ activeGroup: 0 }), cs, 3, [1, 1, 1]);
    expect(ds).toHaveLength(1);
    expect(ds[0]).toMatchObject({ code: 'maxpressure.argmax', factors: { pressureChosen: 5, pressureNext: 3 } });
    const txt = describeDecision({ ...ds[0]!, seq: 1 }, label);
    expect(txt).toContain('5,0 > 3,0');

    // Nhóm không có xe chờ (demand 0) bị bỏ qua khi chọn: không được lấy áp lực nhóm đó làm "B".
    const cs2 = machine({ pressures: Float64Array.of(1, 5, 9), waitS: Float64Array.of(0, 0, 0) });
    const ds2 = run('max-pressure', caps({ activeGroup: 0 }), cs2, 3, [1, 1, 0]);
    expect(ds2[0]).toMatchObject({ code: 'maxpressure.argmax', factors: { pressureChosen: 5, pressureNext: 1 } });
    expect(describeDecision({ ...ds2[0]!, seq: 1 }, label)).toContain('5,0 > 1,0');
  });

  it('max-pressure: hoà áp lực thì không viết dấu >, ghi đúng là hoà', () => {
    const cs = machine({ pressures: Float64Array.of(1, 5, 5), waitS: Float64Array.of(0, 0, 0) });
    const [d] = run('max-pressure', caps({ activeGroup: 0 }), cs, 3, [1, 1, 1]);
    expect(d).toMatchObject({ code: 'maxpressure.tie', factors: { pressureChosen: 5, pressureNext: 5 } });
    const txt = describeDecision({ ...d!, seq: 1 }, label);
    expect(txt).toContain('bằng');
    expect(txt).not.toContain('>');
  });

  it('max-pressure: trần chờ 90 s là lý do riêng (starvation), không phải argmax', () => {
    const cs = machine({ pressures: Float64Array.of(100, 0, 0), waitS: Float64Array.of(0, MAX_WAIT_S - 4, 0) });
    const [d] = run('max-pressure', caps({ activeGroup: 0 }), cs, 3, [1, 1, 0]);
    expect(d).toMatchObject({ code: 'maxpressure.starvation', factors: { waitS: MAX_WAIT_S - 4, maxWaitS: MAX_WAIT_S } });
    const txt = describeDecision({ ...d!, seq: 1 }, label);
    expect(txt).not.toContain('>');
    expect(txt).toContain('trần');
  });

  it('đèn cảm ứng: hết xanh tối thiểu 7 s là mã riêng; khe hụt và trần 60 s giữ nguyên lý do', () => {
    const min = machine({ phase: 'yellow', lastDetectT: -Infinity });
    const [dMin] = run('actuated', caps({ activeGroup: 0, phaseT: ACTUATED_MIN_GREEN_S }), min);
    expect(dMin).toMatchObject({
      code: 'actuated.mingreen', factors: { greenS: ACTUATED_MIN_GREEN_S, minGreenS: ACTUATED_MIN_GREEN_S },
    });
    const txtMin = describeDecision({ ...dMin!, seq: 1 }, label);
    expect(txtMin).toContain('tối thiểu');
    expect(txtMin).toContain('7,0');

    const gap = machine({ phase: 'yellow', lastDetectT: ACTUATED_MIN_GREEN_S + 1 });
    const [dGap] = run('actuated', caps({ activeGroup: 0, phaseT: ACTUATED_MIN_GREEN_S + 1 + ACTUATED_GAP_S }),
      gap, 2);
    expect(dGap).toMatchObject({ code: 'actuated.gap', factors: { gapS: ACTUATED_GAP_S } });
    expect(describeDecision({ ...dGap!, seq: 1 }, label)).toContain('không xe mới');

    const max = machine({ phase: 'yellow', lastDetectT: ACTUATED_MAX_GREEN_S });
    const [dMax] = run('actuated', caps({ activeGroup: 0, phaseT: ACTUATED_MAX_GREEN_S }), max, 2);
    expect(dMax).toMatchObject({ code: 'actuated.maxgreen', factors: { maxGreenS: ACTUATED_MAX_GREEN_S } });
  });

  it('ép tay vẫn mô tả đúng lý do ép tay', () => {
    const d: DecisionInput = {
      kind: 'signal_override', code: 'manual.force', simTime: 1, nodeId: 'n1', choice: 'B', factors: { durationS: 15 },
    };
    expect(describeDecision({ seq: 1, ...d }, label)).toContain('ép pha B');
  });
});
