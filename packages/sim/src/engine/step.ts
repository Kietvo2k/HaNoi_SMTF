import type { RouteTable } from '../routing/static-route.ts';
import { lateralPass } from './lateral-pass.ts';
import { longitudinalPass, type StepObserver } from './lane-pass.ts';

export type { StepObserver } from './lane-pass.ts';
import { sortLane } from './lanes.ts';
import type { SimNetwork } from './network.ts';
import { DT } from './params.ts';
import type { SimState } from './state.ts';

/**
 * Một bước dt: xe máy chen ngang → cập nhật dọc và qua nút → sắp lại làn → tăng thời gian.
 * moveState[m] là trạng thái đèn của chuyển động m trong suốt bước này (LIGHT_*).
 */
export function stepSim(sn: SimNetwork, st: SimState, routes: RouteTable, moveState: Uint8Array, observer?: StepObserver): void {
  if (moveState.length !== sn.movementIds.length) {
    throw new Error(`moveState có ${moveState.length} phần tử, cần ${sn.movementIds.length}`);
  }
  lateralPass(sn, st);
  longitudinalPass(sn, st, routes, moveState, observer);
  for (let l = 0; l < sn.laneCount; l++) sortLane(st, l);
  st.steps += 1;
  st.time = st.steps * DT;
}
