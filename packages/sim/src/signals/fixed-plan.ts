import type { NetworkData } from '@smtf/shared';
import { ALL_RED_S, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, SAT_FLOW_PCU_PER_LANE_H, YELLOW_S } from '../engine/params.ts';
import type { SignalController } from './cluster.ts';
import type { WebsterTiming } from './webster.ts';

/**
 * Tỉ số lưu lượng tới hạn y của từng nhóm pha: lớn nhất trên các cạnh vào của nhóm,
 * y(cạnh) = Σ lưu lượng (PCU/giờ) các chuyển động của pha đi từ cạnh đó / (lưu lượng bão hoà × số làn).
 */
export function criticalRatios(
  ctrl: SignalController, net: NetworkData, flowPcuh: ReadonlyMap<string, number>, satPerLane = SAT_FLOW_PCU_PER_LANE_H,
): number[] {
  const phaseById = new Map(net.phases.map((p) => [p.id, p]));
  const moveById = new Map(net.movements.map((m) => [m.id, m]));
  const lanesOf = new Map(net.edges.map((e) => [e.id, e.lanes]));
  return ctrl.groups.map((group) => {
    let yMax = 0;
    for (const pid of group) {
      const phase = phaseById.get(pid);
      if (!phase) throw new Error(`Bộ điều khiển ${ctrl.id} nhắc pha không có: ${pid}`);
      const byEdge = new Map<string, number>();
      for (const mid of phase.movements) {
        const m = moveById.get(mid);
        if (!m) throw new Error(`Pha ${pid} nhắc chuyển động không có: ${mid}`);
        byEdge.set(m.fromEdge, (byEdge.get(m.fromEdge) ?? 0) + (flowPcuh.get(mid) ?? 0));
      }
      for (const [edgeId, q] of byEdge) yMax = Math.max(yMax, q / (satPerLane * (lanesOf.get(edgeId) ?? 1)));
    }
    return yMax;
  });
}

// Kế hoạch đèn cố định: lần lượt từng nhóm xanh → vàng → đỏ toàn phần.
export interface FixedPlan { controllerId: string; cycleS: number; offsetS: number; greensS: number[]; yellowS: number; allRedS: number }

export function makeFixedPlan(controllerId: string, timing: WebsterTiming, offsetS = 0): FixedPlan {
  return { controllerId, cycleS: timing.cycleS, offsetS, greensS: [...timing.greensS], yellowS: YELLOW_S, allRedS: ALL_RED_S };
}

/** Trạng thái đèn của nhóm `group` tại thời điểm tS. Nhóm duy nhất thì luôn xanh (không có xung đột). */
export function groupStateAt(plan: FixedPlan, group: number, tS: number): number {
  const n = plan.greensS.length;
  if (n === 1) return LIGHT_GREEN;
  let tc = (((tS + plan.offsetS) % plan.cycleS) + plan.cycleS) % plan.cycleS;
  for (let g = 0; g < n; g++) {
    const green = plan.greensS[g]!;
    if (tc < green) return g === group ? LIGHT_GREEN : LIGHT_RED;
    tc -= green;
    if (tc < plan.yellowS) return g === group ? LIGHT_YELLOW : LIGHT_RED;
    tc -= plan.yellowS;
    if (tc < plan.allRedS) return LIGHT_RED;
    tc -= plan.allRedS;
  }
  return LIGHT_RED; // sai số làm tròn ở cuối chu kỳ
}
