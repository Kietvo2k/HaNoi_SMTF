import type { SignalControllerView, SignalGroupView, SignalMode, SignalView } from '@smtf/shared';
import type { SimNetwork } from '../engine/network.ts';
import { DT, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW } from '../engine/params.ts';
import type { SimState } from '../engine/state.ts';
import type { RouteTable } from '../routing/static-route.ts';
import { createSignalCounts, detectVehicles } from './detect.ts';
import { groupStateAt } from './fixed-plan.ts';
import { applyGatingPlans, createGatingPlansState, requestGatingPlans } from './gating-apply.ts';
import {
  groupLights, manualLights, manualRemainingS, startManual, stepHandoff, stepManual,
  type CurrentDisplay, type HandoffState, type ManualState,
} from './manual.ts';
import { planPhaseAt, stepActuated, stepMaxPressure, type MachineState, type StepContext } from './machine.ts';
import { groupPressure } from './pressure.ts';
import { ACTUATED_MIN_GREEN_S, MAX_PRESSURE_MIN_GREEN_S, PRESSURE_SMOOTHING } from './signal-params.ts';
import type { SignalSystem } from './system.ts';
import type { DecisionInput } from '../explain/log.ts';
import { capturePhase, emitSwitchDecision } from './signal-explain.ts';

// Điều khiển đèn theo 3 chế độ (spec mục 5.2): cố định Webster có offset làn sóng xanh, cảm ứng (khe 3 s, trần 60 s),
// max-pressure (áp lực pha, xanh tối thiểu 7 s, trần chờ 90 s), kèm ghi đè pha tay có thời hạn.
interface CtrlState extends MachineState {
  maxWaitS: number;
  manual: ManualState | null; handoff: HandoffState | null; // ép pha tay có thời hạn; chuyển an toàn khi hết hạn
}

export interface SignalRuntime {
  readonly system: SignalSystem;
  readonly mode: SignalMode;
  setMode(mode: SignalMode): void;
  setPhase(node: string, phaseId: string, durationS: number, nowS?: number, silent?: boolean): void;
  update(st: SimState): void;
  setGatingPlans(plans: ReadonlyMap<string, number[]> | null): void;
  view(st: SimState): SignalView;
  maxGroupWaitS(): number;
}

export function createSignalRuntime(
  sn: SimNetwork, routes: RouteTable, system: SignalSystem, initialMode: SignalMode = 'fixed',
  onDecision?: (d: DecisionInput) => void,
): SignalRuntime {
  const ctrls = system.controllers;
  const plans = system.plans;
  const counts = createSignalCounts(sn);
  const states: CtrlState[] = ctrls.map((c) => ({
    activeGroup: 0, phase: 'green', phaseT: 0, nextGroup: c.groups.length > 1 ? 1 : 0,
    lastDetectT: -Infinity, waitS: new Float64Array(c.groups.length), maxWaitS: 0,
    pressures: new Float64Array(c.groups.length), manual: null, handoff: null,
  }));
  const groupMoves: number[][][] = ctrls.map((c) => c.groups.map(() => []));
  for (let m = 0; m < system.moveCtrl.length; m++) {
    const ci = system.moveCtrl[m]!;
    if (ci >= 0) groupMoves[ci]![system.moveGroup[m]!]!.push(m);
  }
  const demands: number[][] = ctrls.map((c) => c.groups.map(() => 0));
  let mode: SignalMode = initialMode;
  let lastTime = 0;
  const gpState = createGatingPlansState();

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
  const stepCtx: StepContext[] = ctrls.map((_, ci) => ({
    anyNearLine: (group) => anyNearLine(ci, group),
    chooseNextGroup: (from) => chooseNextGroup(ci, from),
    demands: demands[ci]!,
  }));

  if (mode === 'actuated') states.forEach((_, ci) => initMachine(ci, 0, true));

  const currentDisplay = (ci: number, cs: CtrlState, t: number, n: number): CurrentDisplay => {
    if (n === 1) return { greenGroup: 0, yellowGroup: -1 };
    if (mode === 'fixed') {
      let greenGroup = -1;
      let yellowGroup = -1;
      for (let g = 0; g < n; g++) {
        const state = groupStateAt(plans[ci]!, g, t);
        if (state === LIGHT_GREEN) greenGroup = g;
        else if (state === LIGHT_YELLOW) yellowGroup = g;
      }
      return { greenGroup, yellowGroup };
    }
    if (cs.phase === 'green') return { greenGroup: cs.activeGroup, yellowGroup: -1 };
    if (cs.phase === 'yellow') return { greenGroup: -1, yellowGroup: cs.activeGroup };
    return { greenGroup: -1, yellowGroup: -1 };
  };

  const update = (st: SimState): void => {
    const t = st.time;
    lastTime = t;
    const changed = applyGatingPlans(gpState, t, ctrls, plans);
    if (changed) for (const ci of changed) initMachine(ci, t, true);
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
      if (cs.manual && cs.manual.phase === 'green' && t + 1e-9 >= cs.manual.endS) {
        const forced = cs.manual.group;
        cs.manual = null;
        if (n === 1) {
          cs.activeGroup = 0;
        } else if (mode === 'fixed') {
          // Hết hạn tay mà kế hoạch cố định không còn xanh đúng nhóm vừa ép: qua vàng → đỏ toàn phần rồi trả quyền.
          if (groupStateAt(plans[ci]!, forced, t) !== LIGHT_GREEN) {
            cs.handoff = { group: forced, phase: 'yellow', phaseT: 0 };
          }
        } else {
          cs.activeGroup = forced;
          cs.phase = 'green';
          cs.phaseT = mode === 'actuated' ? ACTUATED_MIN_GREEN_S : MAX_PRESSURE_MIN_GREEN_S;
          cs.lastDetectT = cs.phaseT;
        }
      }
      let gs: number[] | null = null;
      if (cs.manual) {
        const m = cs.manual;
        gs = stepManual(m, t, n);
        cs.activeGroup = m.phase === 'green' ? m.group : m.phase === 'yellow' ? m.fromGroup : cs.activeGroup;
      }
      if (gs === null && cs.handoff) {
        cs.activeGroup = cs.handoff.group;
        gs = stepHandoff(cs.handoff, n);
        if (gs === null) cs.handoff = null;
      }
      const gp = gpState.active.get(ci);
      if (gs === null && gp) {
        gs = ctrl.groups.map((_, g) => groupStateAt(gp, g, t));
        const gi = gs.indexOf(LIGHT_GREEN);
        const yi = gs.indexOf(LIGHT_YELLOW);
        cs.activeGroup = gi >= 0 ? gi : yi >= 0 ? yi : cs.activeGroup;
      }
      if (gs === null) {
        if (n === 1) {
          cs.activeGroup = 0;
          gs = [LIGHT_GREEN];
        } else if (mode === 'fixed') {
          gs = ctrl.groups.map((_, g) => groupStateAt(plans[ci]!, g, t));
          const gi = gs.indexOf(LIGHT_GREEN);
          const yi = gs.indexOf(LIGHT_YELLOW);
          cs.activeGroup = gi >= 0 ? gi : yi >= 0 ? yi : 0;
        } else if (mode === 'actuated') {
          const pre = capturePhase(cs);
          gs = stepActuated(cs, n, stepCtx[ci]!);
          cs.phaseT += DT;
          emitSwitchDecision(onDecision, t, ctrl.nodes[0]!, 'actuated', pre, cs, n);
        } else {
          const pre = capturePhase(cs);
          gs = stepMaxPressure(cs, n, stepCtx[ci]!);
          cs.phaseT += DT;
          emitSwitchDecision(onDecision, t, ctrl.nodes[0]!, 'max-pressure', pre, cs, n);
        }
      }
      for (let g = 0; g < n; g++) {
        if (gs[g] === LIGHT_GREEN) cs.waitS[g] = 0;
        else if (demand[g]! > 0) {
          cs.waitS[g] = cs.waitS[g]! + DT;
          if (cs.waitS[g]! > cs.maxWaitS) cs.maxWaitS = cs.waitS[g]!;
        } else cs.waitS[g] = 0;
        for (const m of movesByGroup[g]!) system.moveState[m] = gs[g]!;
      }
    });
  };

  const setPhase = (node: string, phaseId: string, durationS: number, nowS = lastTime, silent = false): void => {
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
      onDecision({ kind: 'signal_override', code: 'manual.force', simTime: nowS, nodeId: node, choice: String.fromCharCode(65 + gi), factors: { durationS } });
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
    const m = startManual({ target: gi, durationS, nowS, current: currentDisplay(ci, cs, nowS, n) });
    cs.manual = m;
    cs.handoff = null;
    if (m.phase === 'green') {
      cs.activeGroup = gi;
      cs.phase = 'green';
      cs.phaseT = 0;
    }
  };

  const view = (st: SimState): SignalView => {
    const t = st.time;
    detectVehicles(sn, st, routes, counts);
    const controllers: SignalControllerView[] = ctrls.map((ctrl, ci) => {
      const cs = states[ci]!;
      const plan = plans[ci]!;
      const n = ctrl.groups.length;
      let gs: number[];
      let manualRemain: number | null = null;
      if (cs.manual) {
        gs = manualLights(cs.manual, n);
        manualRemain = manualRemainingS(cs.manual, t);
      } else if (cs.handoff) {
        gs = cs.handoff.phase === 'yellow' ? groupLights(n, cs.handoff.group, 'yellow') : new Array<number>(n).fill(LIGHT_RED);
      } else if (n === 1) {
        gs = [LIGHT_GREEN];
      } else if (gpState.active.get(ci)) {
        const gp = gpState.active.get(ci)!;
        gs = ctrl.groups.map((_, g) => groupStateAt(gp, g, t));
      } else if (mode === 'fixed') {
        gs = ctrl.groups.map((_, g) => groupStateAt(plan, g, t));
      } else {
        gs = groupLights(n, cs.activeGroup, cs.phase === 'green' ? 'green' : cs.phase === 'yellow' ? 'yellow' : 'red');
      }
      const gi = gs.indexOf(LIGHT_GREEN);
      const yi = gs.indexOf(LIGHT_YELLOW);
      const activeGroup = gi >= 0 ? gi : yi >= 0 ? yi : cs.activeGroup;
      const groups: SignalGroupView[] = ctrl.groups.map((phaseIds, g) => ({
        phaseIds: [...phaseIds],
        state: gs[g]!,
        pressure: groupPressure(sn, groupMoves[ci]![g]!, counts),
        waitS: cs.waitS[g] ?? 0,
      }));
      return {
        id: ctrl.id, nodes: [...ctrl.nodes], groups,
        cycleS: plan.cycleS, offsetS: plan.offsetS, greensS: [...plan.greensS],
        activeGroup, manualRemainingS: manualRemain,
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
    setGatingPlans: (next) => requestGatingPlans(gpState, next),
    update,
    view,
    maxGroupWaitS: () => states.reduce((m, s) => Math.max(m, s.maxWaitS), 0),
  };
}
