import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import truaJson from '../../../../data/hoan-kiem/scenarios/trua.json' with { type: 'json' };
import { compileDemand } from '../demand/demand.ts';
import { parseScenario } from '../demand/scenario.ts';
import { compileNetwork } from '../engine/network.ts';
import { LIGHT_GREEN } from '../engine/params.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { clusterSignals } from './cluster.ts';
import { criticalRatios, groupStateAt, makeFixedPlan } from './fixed-plan.ts';
import {
  applyGreenWave, computeGreenWave, GREEN_WAVE_STREETS, GREEN_WAVE_TARGET_KMH,
} from './green-wave.ts';
import { buildSignalSystem } from './system.ts';
import { websterTiming } from './webster.ts';

const net = loadNetwork(networkJson as unknown);

describe('trục làn sóng xanh Đinh Tiên Hoàng – Tràng Tiền', () => {
  const ctrls = clusterSignals(net);
  const sang = parseScenario(sangJson);
  const sn = compileNetwork(net);
  const demand = compileDemand(sn, sang);
  const plans = ctrls.map((c) => makeFixedPlan(c.id, websterTiming(criticalRatios(c, net, demand.movementFlowPcuh))));

  it('chọn đúng hai bộ điều khiển trên hai phố trục, theo thứ tự và có khoảng cách thật', () => {
    const axis = computeGreenWave(net, ctrls, plans);
    expect(GREEN_WAVE_STREETS).toEqual(['Phố Đinh Tiên Hoàng', 'Phố Tràng Tiền']);
    expect(axis.controllers.map((e) => e.controllerId)).toEqual(['c:n75617751', 'c:n75618029']);
    expect(axis.controllers[0]!.distanceM).toBe(0);
    expect(axis.controllers[1]!.distanceM).toBeCloseTo(207.69, 1);
    expect(axis.controllers.map((e) => e.axisGroup)).toEqual([0, 1]);
    expect(axis.targetSpeedMs).toBeCloseTo(GREEN_WAVE_TARGET_KMH / 3.6, 12);
  });

  it('áp offset: xe đi với vận tốc mục tiêu tới mỗi nút đúng lúc đèn trục bắt đầu xanh', () => {
    const axis = computeGreenWave(net, ctrls, plans);
    const tuned = plans.map((p) => ({ ...p }));
    applyGreenWave(tuned, axis);
    for (const e of axis.controllers) {
      const plan = tuned[ctrls.findIndex((c) => c.id === e.controllerId)]!;
      expect(plan.offsetS).toBeGreaterThanOrEqual(0);
      expect(plan.offsetS).toBeLessThan(plan.cycleS);
      const arriveT = e.distanceM / axis.targetSpeedMs;
      expect(groupStateAt(plan, e.axisGroup, arriveT), `${e.controllerId} lúc ${arriveT.toFixed(2)} s`).toBe(LIGHT_GREEN);
      expect(groupStateAt(plan, e.axisGroup, arriveT + 0.5)).toBe(LIGHT_GREEN);
    }
  });

  it('vận tốc mục tiêu khác cho offset khác, vẫn đúng lúc xanh; vận tốc ≤ 0 bị từ chối', () => {
    const slow = computeGreenWave(net, ctrls, plans, 20);
    const fast = computeGreenWave(net, ctrls, plans, 40);
    const pSlow = plans.map((p) => ({ ...p }));
    applyGreenWave(pSlow, slow);
    for (const e of slow.controllers) {
      const plan = pSlow[ctrls.findIndex((c) => c.id === e.controllerId)]!;
      expect(groupStateAt(plan, e.axisGroup, e.distanceM / slow.targetSpeedMs)).toBe(LIGHT_GREEN);
    }
    expect(slow.controllers[1]!.offsetS).not.toBeCloseTo(fast.controllers[1]!.offsetS, 3);
    expect(() => computeGreenWave(net, ctrls, plans, 0)).toThrow('vận tốc mục tiêu');
  });

  it('buildSignalSystem áp làn sóng xanh cho kế hoạch cố định mọi kịch bản; lưới tổng hợp không có trục thì offset 0', () => {
    for (const json of [sangJson, truaJson]) {
      const sc = parseScenario(json);
      const sim = buildSignalSystem(sn, compileDemand(sn, sc).movementFlowPcuh);
      const axis = sim.axis!;
      expect(axis.controllers.map((e) => e.controllerId)).toEqual(['c:n75617751', 'c:n75618029']);
      for (const e of axis.controllers) {
        const plan = sim.plans[sim.controllers.findIndex((c) => c.id === e.controllerId)]!;
        expect(plan.offsetS).toBeCloseTo(e.offsetS, 12);
        expect(groupStateAt(plan, e.axisGroup, e.distanceM / axis.targetSpeedMs)).toBe(LIGHT_GREEN);
      }
    }
    const snGrid = compileNetwork(makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true }));
    const sysGrid = buildSignalSystem(snGrid, new Map());
    expect(sysGrid.axis!.controllers).toEqual([]);
    expect(sysGrid.plans.every((p) => p.offsetS === 0)).toBe(true);
  });
});
