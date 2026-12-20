import type { Demand, DemandStream } from '../demand/demand.ts';
import { profileFactor, type ProfilePoint } from '../demand/scenario.ts';
import { nearestAhead, slotGaps } from '../vehicles/motorbike.ts';
import { allocSlot } from '../vehicles/store.ts';
import { insertSorted } from './lanes.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS } from './params.ts';
import { rngExp, rngInt, rngNext } from './rng.ts';
import type { PendingVehicle, SimState } from './state.ts';

export interface PlaceOptions {
  id: number; cls: number; route: number; step: number; edge: number; lane: number; sub: number;
  pos: number; speed: number; v0f: number; spawnT: number;
  dest?: number; app?: number; lastReroute?: number; emg?: number;
}

/** Đặt xe vào làn (không kiểm chỗ, không tăng `spawned`: nơi gọi tự lo). Trả slot. */
export function placeVehicle(st: SimState, o: PlaceOptions): number {
  const s = st.store;
  const i = allocSlot(s);
  s.id[i] = o.id;
  s.cls[i] = o.cls;
  s.route[i] = o.route;
  s.step[i] = o.step;
  s.edge[i] = o.edge;
  s.lane[i] = o.lane;
  s.sub[i] = o.sub;
  s.pos[i] = o.pos;
  s.speed[i] = o.speed;
  s.v0f[i] = o.v0f;
  s.spawnT[i] = o.spawnT;
  s.dest[i] = o.dest ?? -1;
  s.app[i] = o.app ?? 0;
  s.lastReroute[i] = o.lastReroute ?? -Infinity;
  s.lastLc[i] = -Infinity;
  s.mark[i] = 0;
  s.wait[i] = 0;
  s.emg[i] = o.emg ?? 0;
  s.reckless[i] = 0;
  insertSorted(st, o.lane, i);
  return i;
}

/** Chọn mã loại xe theo tỉ lệ tích luỹ. */
export function pickClass(mixCum: Float64Array, u: number): number {
  let c = 0;
  while (c < mixCum.length - 1 && u >= mixCum[c]!) c++;
  return c;
}

export interface SlotPick { lane: number; sub: number; ahead: number; behind: number; leader: number }

export const createSlotPick = (): SlotPick => ({ lane: -1, sub: -1, ahead: -Infinity, behind: -Infinity, leader: -1 });

/** Chỗ (làn, nửa làn) rộng nhất trên cạnh tại vị trí pos cho loại xe cls. Hoà thì giữ chỗ đứng trước. */
export function bestSlotAt(sn: SimNetwork, st: SimState, edge: number, cls: number, pos: number, out: SlotPick): void {
  const p = CLASS_PARAMS[cls]!;
  Object.assign(out, createSlotPick());
  const first = sn.edgeLaneStart[edge]!;
  const subMin = p.fullWidth ? -1 : 0;
  const subMax = p.fullWidth ? -1 : 1;
  for (let l = first; l < first + sn.edgeLanes[edge]!; l++) {
    for (let sb = subMin; sb <= subMax; sb++) {
      const g = slotGaps(st.store, st.lanes[l]!, -1, pos, p.lengthM, sb);
      if (Math.min(g.ahead, g.behind) > Math.min(out.ahead, out.behind)) {
        out.lane = l;
        out.sub = sb;
        out.ahead = g.ahead;
        out.behind = g.behind;
        out.leader = nearestAhead(st.store, st.lanes[l]!, -1, pos, sb);
      }
    }
  }
}

function profileMax(profile: readonly ProfilePoint[]): number {
  let m = 0;
  for (const p of profile) if (p.factor > m) m = p.factor;
  return m;
}

export function initArrivals(st: SimState, demand: Demand): void {
  const profile = demand.scenario.profile;
  if (!profile) {
    demand.streams.forEach((sm, k) => {
      st.nextArrival[k] = rngExp(st.rng, sm.ratePerS);
    });
    return;
  }
  const max = profileMax(profile);
  demand.streams.forEach((sm, k) => {
    st.nextArrival[k] = max > 0 ? rngExp(st.rng, sm.ratePerS * max) : Infinity;
  });
}

function newPending(st: SimState, demand: Demand, sm: DemandStream, t: number): PendingVehicle {
  const cls = pickClass(demand.mixCum, rngNext(st.rng));
  const route = sm.routes[rngInt(st.rng, sm.routes.length)]!;
  const v0f = 0.9 + 0.2 * rngNext(st.rng);
  st.spawned++;
  return { id: st.nextId++, cls, route, v0f, spawnT: t };
}

/**
 * Sinh mọi xe có thời điểm đến ≤ untilT vào hàng chờ của cạnh vào (dòng Poisson theo từng dòng nhu cầu).
 * Có `profile`: Poisson không thuần nhất bằng thinning — ứng viên theo rate·factorMax, nhận với xác suất
 * factor(t)/factorMax (RNG của sim). Không có `profile`: giữ nguyên chuỗi RNG và hành vi cũ.
 */
export function generateArrivals(st: SimState, demand: Demand, untilT: number): void {
  const profile = demand.scenario.profile;
  if (!profile) {
    demand.streams.forEach((sm, k) => {
      while (st.nextArrival[k]! <= untilT) {
        const t = st.nextArrival[k]!;
        st.pending[sm.entryEdge]!.push(newPending(st, demand, sm, t));
        st.nextArrival[k] = t + rngExp(st.rng, sm.ratePerS);
      }
    });
    return;
  }
  const max = profileMax(profile);
  if (!(max > 0)) return;
  demand.streams.forEach((sm, k) => {
    const candRate = sm.ratePerS * max;
    while (st.nextArrival[k]! <= untilT) {
      const t = st.nextArrival[k]!;
      const f = profileFactor(profile, t);
      const u = rngNext(st.rng);
      if (f > 0 && u < f / max) {
        st.pending[sm.entryEdge]!.push(newPending(st, demand, sm, t));
      }
      st.nextArrival[k] = t + rngExp(st.rng, candRate);
    }
  });
}

const pick = createSlotPick();

/** Đưa xe từ hàng chờ vào đầu cạnh vào nếu có chỗ; mỗi cạnh tối đa 2 × số làn xe mỗi bước. */
export function insertPending(sn: SimNetwork, st: SimState, onPlace?: (slot: number, routeId: number) => void): number {
  let inserted = 0;
  for (const e of sn.entryEdges) {
    const q = st.pending[e]!;
    let budget = 2 * sn.edgeLanes[e]!;
    while (q.length > 0 && budget > 0) {
      budget--;
      const pv = q[0]!;
      const p = CLASS_PARAMS[pv.cls]!;
      bestSlotAt(sn, st, e, pv.cls, 0, pick);
      if (pick.ahead < p.s0 + 1) break;
      const v0 = sn.edgeSpeed[e]! * p.speedFactor * pv.v0f;
      const speed = pick.leader < 0 ? v0 : Math.min(v0, st.store.speed[pick.leader]!);
      const slot = placeVehicle(st, {
        id: pv.id, cls: pv.cls, route: pv.route, step: 0, edge: e, lane: pick.lane, sub: pick.sub,
        pos: 0, speed, v0f: pv.v0f, spawnT: pv.spawnT,
      });
      onPlace?.(slot, pv.route);
      q.shift();
      inserted++;
    }
  }
  return inserted;
}
