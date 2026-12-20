import { hashFloat64 } from './hash.ts';
import { pendingCount, type SimState } from './state.ts';

const PER_VEHICLE = 18;
const PER_PENDING = 5;

/** Hash FNV-1a của toàn bộ trạng thái động (xe theo thứ tự slot, hàng chờ, RNG, bộ đếm). */
export function stateHash(st: SimState): string {
  const s = st.store;
  const header = [st.time, st.steps, st.rng.s, st.nextId, st.spawned, st.arrived, st.tripTimeSum, s.count];
  const buf = new Float64Array(header.length + s.count * PER_VEHICLE + pendingCount(st) * PER_PENDING + st.nextArrival.length);
  let k = 0;
  for (const h of header) buf[k++] = h;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    for (const v of [i, s.id[i]!, s.cls[i]!, s.sub[i]!, s.edge[i]!, s.lane[i]!, s.route[i]!, s.step[i]!,
      s.pos[i]!, s.speed[i]!, s.v0f[i]!, s.spawnT[i]!, s.lastLc[i]!, s.dest[i]!, s.app[i]!, s.lastReroute[i]!, s.emg[i]!, s.reckless[i]!]) buf[k++] = v;
  }
  for (const q of st.pending) for (const p of q) for (const v of [p.id, p.cls, p.route, p.v0f, p.spawnT]) buf[k++] = v;
  for (const t of st.nextArrival) buf[k++] = t;
  return hashFloat64(buf);
}
