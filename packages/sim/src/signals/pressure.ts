import type { SimNetwork } from '../engine/network.ts';
import type { SignalCounts } from './detect.ts';
import { MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S, TRANSITION_S } from './signal-params.ts';

export { MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S, TRANSITION_S } from './signal-params.ts';

// Max-pressure (spec mục 5.2): áp lực nhóm pha = Σ (hàng chờ cạnh vào − hàng chờ cạnh ra) theo chuyển động của pha.
/** Áp lực một nhóm pha (PCU): PCU xe trên các cạnh vào sắp qua chuyển động trừ PCU xe đang dừng/chờ trên các cạnh ra. */
export function groupPressure(sn: SimNetwork, moves: readonly number[], c: SignalCounts): number {
  let p = 0;
  for (const m of moves) p += c.queuePcu[m]! - c.occPcu[sn.moveTo[m]!]!;
  return p;
}

export interface PressureInput {
  activeGroup: number;
  greenElapsedS: number; // thời gian đã xanh của nhóm hiện tại (s)
  pressures: ArrayLike<number>; // theo nhóm pha
  groupWaitsS: ArrayLike<number>; // thời gian từng nhóm đang có xe chờ mà chưa xanh (s)
  groupDemands?: ArrayLike<number>; // số xe đang chờ theo nhóm; nhóm không có xe chờ không được chọn theo áp lực
}

/**
 * Quyết định của max-pressure khi đang xanh: null = giữ pha; trả chỉ số nhóm pha cần chuyển sang.
 * Ràng buộc: xanh tối thiểu 7 s; nhóm chờ + thời gian chuyển pha ≥ 90 s được ưu tiên (chống bỏ đói);
 * còn lại chọn nhóm áp lực lớn nhất (hoà thì giữ pha hiện tại).
 */
export function choosePressureGroup(
  x: PressureInput, minGreenS = MAX_PRESSURE_MIN_GREEN_S, maxWaitS = MAX_WAIT_S, transitionS = TRANSITION_S,
): number | null {
  if (x.greenElapsedS + 1e-9 < minGreenS) return null;
  let forced = -1;
  for (let g = 0; g < x.pressures.length; g++) {
    if (g === x.activeGroup) continue;
    const w = x.groupWaitsS[g]!;
    if (w + transitionS >= maxWaitS - 1e-9 && (forced < 0 || w > x.groupWaitsS[forced]!)) forced = g;
  }
  if (forced >= 0) return forced;
  let best = x.activeGroup;
  for (let g = 0; g < x.pressures.length; g++) {
    if (g === x.activeGroup) continue;
    if (x.groupDemands !== undefined && (x.groupDemands[g] ?? 0) <= 0) continue;
    if (x.pressures[g]! > x.pressures[best]!) best = g;
  }
  return best === x.activeGroup ? null : best;
}
