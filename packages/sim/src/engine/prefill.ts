import type { Demand } from '../demand/demand.ts';
import { slotGaps } from '../vehicles/motorbike.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS } from './params.ts';
import { rngInt, rngNext } from './rng.ts';
import { pickClass, placeVehicle } from './spawner.ts';
import type { SimState } from './state.ts';

const PREFILL_CLEARANCE_M = 2;

/**
 * Đặt sẵn tối đa `count` xe đứng yên rải trên các tuyến của kịch bản (khởi động nóng, và giữ đủ xe khi đo hiệu năng).
 * Mỗi lần thử chọn dòng theo cường độ, tuyến, cạnh, làn, vị trí ngẫu nhiên; bỏ qua nếu không đủ khoảng trống.
 * Trả số xe đã đặt; tăng `spawned` tương ứng.
 */
export function prefill(
  sn: SimNetwork, st: SimState, demand: Demand, count: number, maxTries = count * 20,
  onPlace?: (slot: number, routeId: number) => void,
): number {
  if (demand.streams.length === 0 || count <= 0) return 0;
  const cum = new Float64Array(demand.streams.length);
  demand.streams.reduce((acc, s, k) => (cum[k] = acc + s.ratePerS), 0);
  const total = cum[cum.length - 1]!;
  let placed = 0;
  for (let t = 0; t < maxTries && placed < count; t++) {
    const u = rngNext(st.rng) * total;
    let k = 0;
    while (k < cum.length - 1 && u >= cum[k]!) k++;
    const sm = demand.streams[k]!;
    const routeId = sm.routes[rngInt(st.rng, sm.routes.length)]!;
    const route = demand.routes.list[routeId]!;
    const step = rngInt(st.rng, route.edges.length);
    const e = route.edges[step]!;
    const cls = pickClass(demand.mixCum, rngNext(st.rng));
    const p = CLASS_PARAMS[cls]!;
    const len = sn.edgeLength[e]!;
    const room = len - p.lengthM - 2 * p.s0;
    const posU = rngNext(st.rng);
    const lane = sn.edgeLaneStart[e]! + rngInt(st.rng, sn.edgeLanes[e]!);
    const sub = p.fullWidth ? -1 : rngInt(st.rng, 2);
    if (room <= 0) continue;
    const pos = p.lengthM + p.s0 + posU * room; // cả thân xe nằm trong cạnh, cách vạch cuối ≥ s0
    const g = slotGaps(st.store, st.lanes[lane]!, -1, pos, p.lengthM, sub);
    if (g.ahead < PREFILL_CLEARANCE_M || g.behind < PREFILL_CLEARANCE_M) continue;
    const slot = placeVehicle(st, {
      id: st.nextId++, cls, route: routeId, step, edge: e, lane, sub, pos, speed: 0,
      v0f: 0.9 + 0.2 * rngNext(st.rng), spawnT: st.time,
    });
    onPlace?.(slot, routeId);
    st.spawned++;
    placed++;
  }
  return placed;
}
