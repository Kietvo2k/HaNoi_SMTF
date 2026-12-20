import type { SignalControllerView, SignalGroupView, SignalMode, SignalView } from '@smtf/shared';
import type { SimNetwork } from '../engine/network.ts';
import { ALL_RED_S, DT, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, YELLOW_S } from '../engine/params.ts';
import type { SimState } from '../engine/state.ts';
import type { RouteTable } from '../routing/static-route.ts';
import { createSignalCounts, detectVehicles } from './detect.ts';
import { groupStateAt, type FixedPlan } from './fixed-plan.ts';
import { choosePressureGroup, groupPressure } from './pressure.ts';
import {
  ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S, ACTUATED_MIN_GREEN_S, MAX_PRESSURE_MIN_GREEN_S, PRESSURE_SMOOTHING,
} from './signal-params.ts';
import type { SignalSystem } from './system.ts';

// Điều khiển đèn theo 3 chế độ (spec mục 5.2): cố định Webster có offset làn sóng xanh, cảm ứng (khe 3 s, trần 60 s),
// max-pressure (áp lực pha, xanh tối thiểu 7 s, trần chờ 90 s), kèm ghi đè pha tay có thời hạn.
type Phase = 'green' | 'yellow' | 'all-red';

interface CtrlState {
  activeGroup: number; phase: Phase; phaseT: number; // phaseT = thời gian đã ở pha hiện tại (s)
  nextGroup: number; lastDetectT: number;           // lastDetectT = phaseT lúc phát hiện xe gần nhất (cảm ứng)
  waitS: Float64Array; maxWaitS: number; pressures: Float64Array;
  manualGroup: number; manualEndS: number;          // manualGroup = -1 nếu không có điều khiển tay
}

export interface SignalRuntime {
  readonly system: SignalSystem;
  readonly mode: SignalMode;
  setMode(mode: SignalMode): void;
  setPhase(node: string, phaseId: string, durationS: number, nowS?: number): void;
  update(st: SimState): void;
  view(st: SimState): SignalView;
  maxGroupWaitS(): number;
}

function groupLights(n: number, active: number, phase: 'green' | 'yellow' | 'red'): number[] {
  const out = new Array<number>(n).fill(LIGHT_RED);
  out[active] = phase === 'green' ? LIGHT_GREEN : phase === 'yellow' ? LIGHT_YELLOW : LIGHT_RED;
  return out;
}

// Vị trí pha trong chu kỳ kế hoạch có offset tại thời điểm tS (dùng để khởi động đèn cảm ứng theo làn sóng xanh).
function planPhaseAt(plan: FixedPlan, tS: number): { group: number; phase: Phase; phaseT: number } {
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

export function createSignalRuntime(
  sn: SimNetwork, routes: RouteTable, system: SignalSystem, initialMode: SignalMode = 'fixed',
): SignalRuntime {
  const ctrls = system.controllers;
  const plans = system.plans;
  const counts = createSignalCounts(sn);
  const states: CtrlState[] = ctrls.map((c) => ({
    activeGroup: 0, phase: 'green', phaseT: 0, nextGroup: c.groups.length > 1 ? 1 : 0,
    lastDetectT: -Infinity, waitS: new Float64Array(c.groups.length), maxWaitS: 0,
    pressures: new Float64Array(c.groups.length), manualGroup: -1, manualEndS: 0,
  }));
  const groupMoves: number[][][] = ctrls.map((c) => c.groups.map(() => []));
  for (let m = 0; m < system.moveCtrl.length; m++) {
    const ci = system.moveCtrl[m]!;
    if (ci >= 0) groupMoves[ci]![system.moveGroup[m]!]!.push(m);
  }
  const demands: number[][] = ctrls.map((c) => c.groups.map(() => 0));
  let mode: SignalMode = initialMode;
  let lastTime = 0;

  const anyNearLine = (ci: number, group: number): boolean => {
    for (const m of groupMoves[ci]![group]!) if (counts.nearLine[m]! > 0) return true;
    return false;
  };
  const chooseNextGroup = (ci: number, from: number): number => {
    const n = ctrls[ci]!.groups.length;
    for (let k = 1; k <= n; k++) {
      const g = (from + k) % n;
      if (demands[ci]![g]! > 0) return g;
    }
    return (from + 1) % n;
  };
  const initMachine = (ci: number, tS: number, fromPlan: boolean): void => {
    const cs = states[ci]!;
    const n = ctrls[ci]!.groups.length;
    cs.waitS.fill(0);
    cs.maxWaitS = 0;
    cs.lastDetectT = -Infinity;
    if (n <= 1 || !fromPlan) {
      Object.assign(cs, { activeGroup: 0, phase: 'green', phaseT: 0, nextGroup: n > 1 ? 1 : 0 });
      return;
    }
    const snap = planPhaseAt(plans[ci]!, tS);
    cs.activeGroup = snap.group;
    cs.phase = snap.phase;
    cs.phaseT = snap.phaseT;
    cs.nextGroup = (snap.group + 1) % n;
  };
  const stepActuated = (ci: number, cs: CtrlState, n: number): number[] => {
    if (cs.phase === 'green') {
      if (anyNearLine(ci, cs.activeGroup)) cs.lastDetectT = cs.phaseT;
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
      cs.activeGroup = chooseNextGroup(ci, cs.activeGroup);
      cs.phase = 'green';
      cs.phaseT = 0;
      cs.lastDetectT = -Infinity;
      return groupLights(n, cs.activeGroup, 'green');
    }
    return groupLights(n, cs.activeGroup, 'red');
  };
  const stepMaxPressure = (ci: number, cs: CtrlState, n: number): number[] => {
    if (cs.phase === 'green') {
      const target = choosePressureGroup({
        activeGroup: cs.activeGroup, greenElapsedS: cs.phaseT, pressures: cs.pressures, groupWaitsS: cs.waitS,
        groupDemands: demands[ci]!,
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
  };

  if (mode === 'actuated') states.forEach((_, ci) => initMachine(ci, 0, true));

  const update = (st: SimState): void => {
    const t = st.time;
    lastTime = t;
    detectVehicles(sn, st, routes, counts);
    ctrls.forEach((ctrl, ci) => {
      const cs = states[ci]!;
      const n = ctrl.groups.length;
      const movesByGroup = groupMoves[ci]!;
      const demand = demands[ci]!;
      for (let g = 0; g < n; g++) {
        const rawP = groupPressure(sn, movesByGroup[g]!, counts);
        cs.pressures[g] = cs.pressures[g]! + PRESSURE_SMOOTHING * (rawP - cs.pressures[g]!);
        let d = 0;
        for (const m of movesByGroup[g]!) d += counts.queueCount[m]!;
        demand[g] = d;
      }
      if (cs.manualGroup >= 0 && t + 1e-9 >= cs.manualEndS) {
        cs.manualGroup = -1;
        cs.manualEndS = 0;
        if (mode !== 'fixed' && n > 1) {
          cs.phase = 'green';
          cs.phaseT = mode === 'actuated' ? ACTUATED_MIN_GREEN_S : MAX_PRESSURE_MIN_GREEN_S;
          cs.lastDetectT = cs.phaseT;
        }
      }
      let gs: number[];
      if (cs.manualGroup >= 0) {
        Object.assign(cs, { activeGroup: cs.manualGroup, phase: 'green', phaseT: 0 });
        gs = groupLights(n, cs.manualGroup, 'green');
      } else if (n === 1) {
        cs.activeGroup = 0;
        gs = [LIGHT_GREEN];
      } else if (mode === 'fixed') {
        gs = ctrl.groups.map((_, g) => groupStateAt(plans[ci]!, g, t));
        const gi = gs.indexOf(LIGHT_GREEN);
        const yi = gs.indexOf(LIGHT_YELLOW);
        cs.activeGroup = gi >= 0 ? gi : yi >= 0 ? yi : 0;
      } else if (mode === 'actuated') {
        gs = stepActuated(ci, cs, n);
      } else {
        gs = stepMaxPressure(ci, cs, n);
      }
      for (let g = 0; g < n; g++) {
        if (gs[g] === LIGHT_GREEN) cs.waitS[g] = 0;
        else if (demand[g]! > 0) {
          cs.waitS[g] = cs.waitS[g]! + DT;
          if (cs.waitS[g]! > cs.maxWaitS) cs.maxWaitS = cs.waitS[g]!;
        } else cs.waitS[g] = 0;
        for (const m of movesByGroup[g]!) system.moveState[m] = gs[g]!;
      }
      if (mode !== 'fixed' && n > 1 && cs.manualGroup < 0) cs.phaseT += DT;
    });
  };

  const setPhase = (node: string, phaseId: string, durationS: number, nowS = lastTime): void => {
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
    const cs = states[ci]!;
    Object.assign(cs, { manualGroup: gi, manualEndS: nowS + durationS, activeGroup: gi, phase: 'green', phaseT: 0 });
  };

  const view = (st: SimState): SignalView => {
    const t = st.time;
    detectVehicles(sn, st, routes, counts);
    const controllers: SignalControllerView[] = ctrls.map((ctrl, ci) => {
      const cs = states[ci]!;
      const plan = plans[ci]!;
      const n = ctrl.groups.length;
      const manualActive = cs.manualGroup >= 0 && t + 1e-9 < cs.manualEndS;
      let gs: number[];
      if (manualActive) gs = groupLights(n, cs.manualGroup, 'green');
      else if (n === 1) gs = [LIGHT_GREEN];
      else if (mode === 'fixed') gs = ctrl.groups.map((_, g) => groupStateAt(plan, g, t));
      else gs = groupLights(n, cs.activeGroup, cs.phase === 'green' ? 'green' : cs.phase === 'yellow' ? 'yellow' : 'red');
      const gi = gs.indexOf(LIGHT_GREEN);
      const yi = gs.indexOf(LIGHT_YELLOW);
      const activeGroup = manualActive ? cs.manualGroup : gi >= 0 ? gi : yi >= 0 ? yi : cs.activeGroup;
      const groups: SignalGroupView[] = ctrl.groups.map((phaseIds, g) => ({
        phaseIds: [...phaseIds],
        state: gs[g]!,
        pressure: groupPressure(sn, groupMoves[ci]![g]!, counts),
        waitS: cs.waitS[g] ?? 0,
      }));
      return {
        id: ctrl.id, nodes: [...ctrl.nodes], groups,
        cycleS: plan.cycleS, offsetS: plan.offsetS, greensS: [...plan.greensS],
        activeGroup, manualRemainingS: manualActive ? cs.manualEndS - t : null,
      };
    });
    return { mode, controllers, wave: { targetSpeedMs: system.axis.targetSpeedMs, controllers: system.axis.controllers.map((e) => ({ ...e })) } };
  };

  return {
    system,
    get mode() {
      return mode;
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      if (next !== 'fixed') states.forEach((_, ci) => initMachine(ci, lastTime, true));
    },
    setPhase,
    update,
    view,
    maxGroupWaitS: () => states.reduce((m, s) => Math.max(m, s.maxWaitS), 0),
  };
}
