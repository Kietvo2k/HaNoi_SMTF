import { ALL_RED_S, YELLOW_S } from '../engine/params.ts';
import type { FixedPlan } from './fixed-plan.ts';
import { groupLights } from './manual.ts';
import { choosePressureGroup } from './pressure.ts';
import { ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S, ACTUATED_MIN_GREEN_S } from './signal-params.ts';

// Máy trạng thái pha của đèn cảm ứng và max-pressure (spec mục 5.2), tách khỏi runtime.ts để giữ tệp dưới 300 dòng.
export type Phase = 'green' | 'yellow' | 'all-red';

export interface MachineState {
  activeGroup: number; phase: Phase; phaseT: number; // phaseT = thời gian đã ở pha hiện tại (s)
  nextGroup: number; lastDetectT: number;           // lastDetectT = phaseT lúc phát hiện xe gần nhất (cảm ứng)
  waitS: Float64Array; pressures: Float64Array;
}

export interface StepContext {
  anyNearLine(group: number): boolean;
  chooseNextGroup(from: number): number;
  demands: ArrayLike<number>;
}

// Vị trí pha trong chu kỳ kế hoạch có offset tại thời điểm tS (dùng để khởi động đèn cảm ứng theo làn sóng xanh).
export function planPhaseAt(plan: FixedPlan, tS: number): { group: number; phase: Phase; phaseT: number } {
  const n = plan.greensS.length;
  if (n <= 1) return { group: 0, phase: 'green', phaseT: 0 };
  let tc = (((tS + plan.offsetS) % plan.cycleS) + plan.cycleS) % plan.cycleS;
  for (let g = 0; g < n; g++) {
    const green = plan.greensS[g]!;
    if (tc < green - 1e-9) return { group: g, phase: 'green', phaseT: tc };
    tc -= green;
    if (tc < plan.yellowS - 1e-9) return { group: g, phase: 'yellow', phaseT: tc };
    tc -= plan.yellowS;
    if (tc < plan.allRedS - 1e-9) return { group: g, phase: 'all-red', phaseT: tc };
    tc -= plan.allRedS;
  }
  return { group: 0, phase: 'green', phaseT: 0 };
}

export function stepActuated(cs: MachineState, n: number, ctx: StepContext): number[] {
  if (cs.phase === 'green') {
    if (ctx.anyNearLine(cs.activeGroup)) cs.lastDetectT = cs.phaseT;
    const canEnd = cs.phaseT + 1e-9 >= ACTUATED_MAX_GREEN_S ||
      (cs.phaseT + 1e-9 >= ACTUATED_MIN_GREEN_S && cs.phaseT - cs.lastDetectT + 1e-9 >= ACTUATED_GAP_S);
    if (canEnd) {
      cs.phase = 'yellow';
      cs.phaseT = 0;
      return groupLights(n, cs.activeGroup, 'yellow');
    }
    return groupLights(n, cs.activeGroup, 'green');
  }
  if (cs.phase === 'yellow') {
    if (cs.phaseT + 1e-9 >= YELLOW_S) {
      cs.phase = 'all-red';
      cs.phaseT = 0;
      return groupLights(n, cs.activeGroup, 'red');
    }
    return groupLights(n, cs.activeGroup, 'yellow');
  }
  if (cs.phaseT + 1e-9 >= ALL_RED_S) {
    cs.activeGroup = ctx.chooseNextGroup(cs.activeGroup);
    cs.phase = 'green';
    cs.phaseT = 0;
    cs.lastDetectT = -Infinity;
    return groupLights(n, cs.activeGroup, 'green');
  }
  return groupLights(n, cs.activeGroup, 'red');
}

export function stepMaxPressure(cs: MachineState, n: number, ctx: StepContext): number[] {
  if (cs.phase === 'green') {
    const target = choosePressureGroup({
      activeGroup: cs.activeGroup, greenElapsedS: cs.phaseT, pressures: cs.pressures, groupWaitsS: cs.waitS,
      groupDemands: ctx.demands,
    });
    if (target !== null) {
      cs.phase = 'yellow';
      cs.phaseT = 0;
      cs.nextGroup = target;
      return groupLights(n, cs.activeGroup, 'yellow');
    }
    return groupLights(n, cs.activeGroup, 'green');
  }
  if (cs.phase === 'yellow') {
    if (cs.phaseT + 1e-9 >= YELLOW_S) {
      cs.phase = 'all-red';
      cs.phaseT = 0;
      return groupLights(n, cs.activeGroup, 'red');
    }
    return groupLights(n, cs.activeGroup, 'yellow');
  }
  if (cs.phaseT + 1e-9 >= ALL_RED_S) {
    cs.activeGroup = cs.nextGroup;
    cs.phase = 'green';
    cs.phaseT = 0;
    return groupLights(n, cs.activeGroup, 'green');
  }
  return groupLights(n, cs.activeGroup, 'red');
}
