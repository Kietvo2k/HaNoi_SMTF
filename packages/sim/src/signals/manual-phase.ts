import type { DecisionInput } from '../explain/log.ts';
import type { SimNetwork } from '../engine/network.ts';
import type { SignalController } from './cluster.ts';
import type { MachineState } from './machine.ts';
import { startManual, type CurrentDisplay, type HandoffState, type ManualState } from './manual.ts';

// Trạng thái một bộ điều khiển đèn trong runtime (máy pha + hàng chờ + ép tay); tách để runtime.ts gọn dưới 300 dòng.
export interface CtrlState extends MachineState {
  maxWaitS: number;
  manual: ManualState | null;
  handoff: HandoffState | null; // ép pha tay có thời hạn; chuyển an toàn khi hết hạn
}

export interface PhaseControlDeps {
  sn: SimNetwork;
  ctrls: readonly SignalController[];
  states: CtrlState[];
  onDecision?: (d: DecisionInput) => void;
  currentDisplay(ci: number, cs: CtrlState, t: number, n: number): CurrentDisplay;
}

/** Ép pha tay (giây): từ chối pha/nút/thời lượng sai; chuyển pha an toàn qua máy trạng thái tay. */
export function setManualPhase(
  deps: PhaseControlDeps, node: string, phaseId: string, durationS: number, nowS: number, silent: boolean,
): void {
  const { sn, ctrls, states, onDecision } = deps;
  if (!Number.isFinite(durationS) || !(durationS > 0)) throw new Error(`Thời lượng pha phải > 0, nhận ${durationS}`);
  const phase = sn.source.phases.find((p) => p.id === phaseId);
  if (!phase) throw new Error(`Không có pha "${phaseId}" trong mạng`);
  if (phase.node !== node) throw new Error(`Pha "${phaseId}" không thuộc nút "${node}"`);
  let ci = -1;
  let gi = -1;
  for (let i = 0; i < ctrls.length && ci < 0; i++) {
    const g = ctrls[i]!.groups.findIndex((group) => group.includes(phaseId));
    if (g >= 0) {
      ci = i;
      gi = g;
    }
  }
  if (ci < 0) throw new Error(`Pha "${phaseId}" không thuộc bộ điều khiển đèn nào`);
  if (!silent && onDecision) {
    onDecision({
      kind: 'signal_override', code: 'manual.force', simTime: nowS, nodeId: node,
      choice: String.fromCharCode(65 + gi), factors: { durationS },
    });
  }
  const cs = states[ci]!;
  const n = ctrls[ci]!.groups.length;
  if (cs.manual) {
    const m = cs.manual;
    if (m.phase === 'green') {
      if (m.group === gi) {
        m.durationS = durationS;
        m.endS = nowS + durationS;
        cs.handoff = null;
        return;
      }
      cs.manual = startManual({ target: gi, durationS, nowS, current: { greenGroup: m.group, yellowGroup: -1 } });
    } else {
      m.group = gi;
      m.durationS = durationS;
    }
    cs.handoff = null;
    return;
  }
  if (cs.handoff) {
    const h = cs.handoff;
    if (h.phase === 'all-red') {
      cs.manual = { group: gi, phase: 'all-red', phaseT: h.phaseT, fromGroup: h.group, durationS, endS: 0 };
    } else {
      cs.manual = { ...startManual({ target: gi, durationS, nowS, current: { greenGroup: -1, yellowGroup: h.group } }), phaseT: h.phaseT };
    }
    cs.handoff = null;
    return;
  }
  const m = startManual({ target: gi, durationS, nowS, current: deps.currentDisplay(ci, cs, nowS, n) });
  cs.manual = m;
  cs.handoff = null;
  if (m.phase === 'green') {
    cs.activeGroup = gi;
    cs.phase = 'green';
    cs.phaseT = 0;
  }
}
