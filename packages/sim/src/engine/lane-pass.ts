import { PCU_BY_CLASS } from '../metrics/kpi.ts';
import type { RouteTable } from '../routing/static-route.ts';
import { ballisticSpeed, ballisticTravel, idmAccel } from '../vehicles/idm.ts';
import { freeSlot } from '../vehicles/store.ts';
import { createDownstream, downstreamSpace } from './downstream.ts';
import { insertSorted } from './lanes.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS, DT, LIGHT_CLOSED, LIGHT_GREEN, LIGHT_YELLOW, MIN_GAP_M, STOP_EPS_M } from './params.ts';
import type { SimState } from './state.ts';
import { slowForTurns } from './turn-speed.ts';
import { RECKLESS_RED } from '../violations/reckless.ts';

// Cập nhật dọc (bám xe IDM + qua nút) cho mọi xe, từng làn, xe dẫn đầu trước (Gauss–Seidel, xác định).
// Bất biến: không xe nào vượt đuôi xe chồng ngang phía trước; không xe nào qua vạch khi đèn đỏ.

const ds = createDownstream();

const rearOf = (st: SimState, i: number): number => st.store.pos[i]! - CLASS_PARAMS[st.store.cls[i]!]!.lengthM;

/** Trong hai xe chặn (một ở mỗi nửa làn), xe có đuôi gần hơn. */
function nearer(st: SimState, a: number, b: number): number {
  if (a < 0) return b;
  if (b < 0) return a;
  return rearOf(st, a) <= rearOf(st, b) ? a : b;
}

export interface StepObserver {
  onCross?(st: SimState, id: number, fromEdge: number, toEdge: number, movement: number, tPrev: number, posPrev: number, posNew: number, cls: number): void;
  onArrive?(st: SimState, id: number, timeS: number): void;
}

function arrive(st: SimState, i: number, observer?: StepObserver): void {
  observer?.onArrive?.(st, st.store.id[i]!, st.time + DT);
  st.arrived++;
  st.tripTimeSum += st.time + DT - st.store.spawnT[i]!;
  st.waitTimeSum += st.store.wait[i]!;
  st.arrivedPcu += PCU_BY_CLASS[st.store.cls[i]!]!;
  freeSlot(st.store, i);
}

/** Cập nhật một xe; trả true nếu xe rời làn này (đã ra khỏi khu hoặc sang cạnh kế tiếp). */
function moveVehicle(sn: SimNetwork, st: SimState, routes: RouteTable, moveState: Uint8Array, i: number, lead: number, observer?: StepObserver): boolean {
  const s = st.store;
  const e = s.edge[i]!;
  const edgeLen = sn.edgeLength[e]!;
  const p = CLASS_PARAMS[s.cls[i]!]!;
  const v = s.speed[i]!;
  const pos = s.pos[i]!;
  const route = routes.list[s.route[i]!]!;
  const stepIdx = s.step[i]!;
  const last = stepIdx >= route.edges.length - 1;
  const turnV = last ? Infinity : sn.moveSpeed[route.moves[stepIdx]!]!;
  const v0 = slowForTurns(sn.edgeSpeed[e]! * p.speedFactor * s.v0f[i]!, pos, sn.edgeSlow[e]!, edgeLen - pos, turnV);
  let gap = Infinity;
  let dv = 0;
  let limit = Infinity;
  let limitV = Infinity;
  let canEnter = false;
  if (lead >= 0) {
    const rear = rearOf(st, lead);
    gap = rear - pos;
    dv = v - s.speed[lead]!;
    limit = rear - MIN_GAP_M;
    limitV = s.speed[lead]!;
  } else if (!last) {
    downstreamSpace(sn, st, route.edges[stepIdx + 1]!, s.cls[i]!, ds);
    const toLine = edgeLen - pos;
    const light = moveState[route.moves[stepIdx]!]!;
    // Vàng: chỉ đi tiếp khi không kịp dừng thoải mái. Xe liều bỏ qua đèn đỏ thật nhưng không bao giờ
    // được vượt chốt chặn cạnh đóng (LIGHT_CLOSED).
    const recklessRed = s.reckless[i] === RECKLESS_RED;
    const allowed = light !== LIGHT_CLOSED
      && (light === LIGHT_GREEN || (light === LIGHT_YELLOW && toLine <= (v * v) / (2 * p.decel)) || recklessRed);
    const tailGap = toLine + ds.space;
    const tailV = ds.tail >= 0 ? s.speed[ds.tail]! : v;
    if (allowed) {
      gap = tailGap;
      dv = ds.tail >= 0 ? v - tailV : 0;
      limit = edgeLen + ds.space - MIN_GAP_M;
      limitV = ds.tail >= 0 ? tailV : Infinity;
      canEnter = true;
    } else {
      gap = Math.min(toLine, tailGap);
      dv = tailGap < toLine ? v - tailV : v;
      limit = Math.min(edgeLen - STOP_EPS_M, edgeLen + ds.space - MIN_GAP_M);
      limitV = 0;
    }
  }
  const a = idmAccel(p, v, v0, gap, dv);
  let vNew = ballisticSpeed(v, a, DT);
  let newPos = pos + ballisticTravel(v, a, DT);
  if (newPos > limit) {
    newPos = Math.max(pos, limit);
    vNew = Math.min(vNew, limitV);
  }
  s.pos[i] = newPos;
  s.speed[i] = vNew;
  if (newPos < edgeLen) return false;
  if (last && lead < 0) {
    arrive(st, i, observer);
    return true;
  }
  // Chỉ qua nút khi được phép và không vượt chỗ trống phía trước (phòng trường hợp xe đã ở quá vạch từ trước).
  if (!canEnter || newPos > limit) return false;
  const next = route.edges[stepIdx + 1]!;
  observer?.onCross?.(st, s.id[i]!, e, next, route.moves[stepIdx]!, st.time, pos, newPos, s.cls[i]!);
  s.edge[i] = next;
  s.lane[i] = ds.lane;
  s.sub[i] = ds.sub;
  s.step[i] = stepIdx + 1;
  // Mỗi bước qua tối đa một nút: cạnh sau ngắn hơn quãng vượt thì xe dừng ở cuối cạnh đó (mạng thật có cạnh 1 m).
  s.pos[i] = Math.min(newPos - edgeLen, sn.edgeLength[next]! - STOP_EPS_M);
  insertSorted(st, ds.lane, i);
  return true;
}

export function longitudinalPass(sn: SimNetwork, st: SimState, routes: RouteTable, moveState: Uint8Array, observer?: StepObserver): void {
  const s = st.store;
  const mark = st.steps + 1;
  for (let l = 0; l < sn.laneCount; l++) {
    const arr = st.lanes[l]!;
    let blk0 = -1; // xe chặn gần nhất ở nửa làn 0 (đã cập nhật bước này)
    let blk1 = -1;
    for (let k = arr.length - 1; k >= 0; k--) {
      const i = arr[k]!;
      const sub = s.sub[i]!;
      if (s.mark[i] !== mark) {
        const lead = sub < 0 ? nearer(st, blk0, blk1) : sub === 0 ? blk0 : blk1;
        s.mark[i] = mark;
        if (moveVehicle(sn, st, routes, moveState, i, lead, observer)) {
          arr.splice(k, 1);
          continue;
        }
      }
      if (sub < 0) {
        blk0 = i;
        blk1 = i;
      } else if (sub === 0) blk0 = i;
      else blk1 = i;
    }
  }
}
