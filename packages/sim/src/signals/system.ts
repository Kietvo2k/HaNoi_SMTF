import type { SimNetwork } from '../engine/network.ts';
import { LIGHT_GREEN } from '../engine/params.ts';
import { clusterSignals, type SignalController } from './cluster.ts';
import { criticalRatios, groupStateAt, makeFixedPlan, type FixedPlan } from './fixed-plan.ts';
import { applyGreenWave, computeGreenWave, type GreenWaveAxis } from './green-wave.ts';
import { websterTiming, type WebsterTiming } from './webster.ts';

// Hệ đèn của cả mạng ở chế độ cố định Webster: mỗi bộ điều khiển một kế hoạch tính từ lưu lượng OD của kịch bản.
// M4 thêm trục làn sóng xanh (offset) áp cho kế hoạch cố định; runtime cảm ứng/max-pressure ở signals/runtime.ts.
export interface SignalSystem {
  controllers: SignalController[];
  timings: WebsterTiming[];
  plans: FixedPlan[];
  axis: GreenWaveAxis;
  moveCtrl: Int32Array;  // bộ điều khiển của chuyển động, -1 nếu nút không đèn
  moveGroup: Int32Array; // nhóm pha của chuyển động trong bộ điều khiển
  moveState: Uint8Array; // trạng thái đèn hiện tại của từng chuyển động (LIGHT_*)
}

export function buildSignalSystem(sn: SimNetwork, flowPcuh: ReadonlyMap<string, number>): SignalSystem {
  const controllers = clusterSignals(sn.source);
  const M = sn.movementIds.length;
  const moveCtrl = new Int32Array(M).fill(-1);
  const moveGroup = new Int32Array(M).fill(-1);
  const phaseById = new Map(sn.source.phases.map((p) => [p.id, p]));
  const timings: WebsterTiming[] = [];
  const plans: FixedPlan[] = [];
  controllers.forEach((c, ci) => {
    c.groups.forEach((group, gi) => {
      for (const pid of group) {
        for (const mid of phaseById.get(pid)!.movements) {
          const m = sn.movementIndex.get(mid);
          if (m === undefined) throw new Error(`Pha ${pid} nhắc chuyển động không có: ${mid}`);
          moveCtrl[m] = ci;
          moveGroup[m] = gi;
        }
      }
    });
    const t = websterTiming(criticalRatios(c, sn.source, flowPcuh));
    timings.push(t);
    plans.push(makeFixedPlan(c.id, t, 0));
  });
  const axis = computeGreenWave(sn.source, controllers, plans);
  applyGreenWave(plans, axis);
  return { controllers, timings, plans, axis, moveCtrl, moveGroup, moveState: new Uint8Array(M).fill(LIGHT_GREEN) };
}

export function updateMoveState(sys: SignalSystem, timeS: number): void {
  for (let m = 0; m < sys.moveState.length; m++) {
    const c = sys.moveCtrl[m]!;
    sys.moveState[m] = c < 0 ? LIGHT_GREEN : groupStateAt(sys.plans[c]!, sys.moveGroup[m]!, timeS);
  }
}
