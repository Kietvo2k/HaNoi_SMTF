import type { DecisionInput } from '../explain/log.ts';
import type { Phase, MachineState } from './machine.ts';
import {
  ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S, ACTUATED_MIN_GREEN_S, MAX_WAIT_S, TRANSITION_S,
} from './signal-params.ts';

export interface PhaseCapture { phaseBefore: Phase; elapsed: number; fromGroup: number }

/** Chụp trạng thái pha trước một bước máy trạng thái để ghi quyết định khi chuyển xanh → vàng. */
export function capturePhase(cs: MachineState): PhaseCapture {
  return { phaseBefore: cs.phase, elapsed: cs.phaseT, fromGroup: cs.activeGroup };
}

const letter = (g: number): string => String.fromCharCode(65 + g);

/** Ghi quyết định đèn cảm ứng/max-pressure kèm đúng các giá trị mà bộ chọn pha đã dùng. */
export function emitSwitchDecision(
  onDecision: ((d: DecisionInput) => void) | undefined, t: number, nodeId: string,
  mode: 'actuated' | 'max-pressure', pre: PhaseCapture, cs: MachineState, n: number,
  demands?: ArrayLike<number>,
): void {
  if (!onDecision || pre.phaseBefore !== 'green' || cs.phase !== 'yellow') return;
  if (mode === 'actuated') {
    const maxed = pre.elapsed + 1e-9 >= ACTUATED_MAX_GREEN_S;
    if (maxed) {
      onDecision({
        kind: 'signal_phase', code: 'actuated.maxgreen', simTime: t, nodeId, choice: letter(pre.fromGroup),
        factors: { greenS: pre.elapsed, maxGreenS: ACTUATED_MAX_GREEN_S },
      });
    } else if (pre.elapsed <= ACTUATED_MIN_GREEN_S + 1e-9) {
      onDecision({
        kind: 'signal_phase', code: 'actuated.mingreen', simTime: t, nodeId, choice: letter(pre.fromGroup),
        factors: { greenS: pre.elapsed, minGreenS: ACTUATED_MIN_GREEN_S },
      });
    } else {
      onDecision({
        kind: 'signal_phase', code: 'actuated.gap', simTime: t, nodeId, choice: letter(pre.fromGroup),
        factors: { greenS: pre.elapsed, gapS: ACTUATED_GAP_S },
      });
    }
    return;
  }
  const ng = cs.nextGroup;
  if (cs.waitS[ng]! + TRANSITION_S >= MAX_WAIT_S - 1e-9) {
    onDecision({
      kind: 'signal_override', code: 'maxpressure.starvation', simTime: t, nodeId, choice: letter(ng),
      factors: { waitS: cs.waitS[ng]!, maxWaitS: MAX_WAIT_S },
    });
    return;
  }
  // So với các pha thực sự được bộ chọn xét: bỏ pha không có xe chờ, luôn tính pha đang xanh làm mốc.
  let nextBest = -Infinity;
  for (let g = 0; g < n; g++) {
    if (g === ng) continue;
    if (demands !== undefined && g !== pre.fromGroup && !(demands[g]! > 0)) continue;
    if (cs.pressures[g]! > nextBest) nextBest = cs.pressures[g]!;
  }
  if (nextBest === -Infinity) nextBest = cs.pressures[pre.fromGroup]!;
  const chosen = cs.pressures[ng]!;
  onDecision({
    kind: chosen > nextBest + 1e-9 ? 'signal_phase' : 'signal_override',
    code: chosen > nextBest + 1e-9 ? 'maxpressure.argmax' : 'maxpressure.tie',
    simTime: t, nodeId, choice: letter(ng), factors: { pressureChosen: chosen, pressureNext: nextBest },
  });
}
