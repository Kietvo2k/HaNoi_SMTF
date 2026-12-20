import { overlaps } from '../vehicles/motorbike.ts';
import type { RouteTable } from '../routing/static-route.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS } from './params.ts';
import { pendingCount, type SimState } from './state.ts';

// Bất biến dùng trong test (spec mục 10): bảo toàn số xe, xe không xuyên nhau, dữ liệu làn nhất quán.

export interface Conservation { spawned: number; pending: number; active: number; arrived: number; ok: boolean }

export function conservation(st: SimState): Conservation {
  const pending = pendingCount(st);
  const active = st.store.count;
  return { spawned: st.spawned, pending, active, arrived: st.arrived, ok: st.spawned === pending + active + st.arrived };
}

/** Mọi cặp xe chồng ngang trong cùng làn: đuôi xe trước phải không nhỏ hơn đầu xe sau. */
export function findOverlaps(st: SimState, tol = 1e-6): string[] {
  const s = st.store;
  const out: string[] = [];
  st.lanes.forEach((arr, l) => {
    for (const i of arr) {
      for (const j of arr) {
        if (i === j || !overlaps(s.sub[i]!, s.sub[j]!) || s.pos[j]! < s.pos[i]!) continue;
        const gap = s.pos[j]! - CLASS_PARAMS[s.cls[j]!]!.lengthM - s.pos[i]!;
        if (gap < -tol) out.push(`Làn ${l}: xe ${s.id[i]} xuyên xe ${s.id[j]} (${gap.toFixed(3)} m)`);
      }
    }
  });
  return out;
}

/** Mỗi xe sống nằm đúng một làn, làn thuộc cạnh của xe, cạnh khớp tuyến, nửa làn hợp loại xe. */
export function laneConsistency(sn: SimNetwork, st: SimState, routes: RouteTable): string[] {
  const s = st.store;
  const out: string[] = [];
  const seen = new Map<number, number>();
  st.lanes.forEach((arr, l) => {
    for (const i of arr) {
      seen.set(i, (seen.get(i) ?? 0) + 1);
      if (s.lane[i] !== l) out.push(`Xe ${s.id[i]} ghi làn ${s.lane[i]} nhưng nằm ở làn ${l}`);
      if (sn.laneEdge[l] !== s.edge[i]) out.push(`Xe ${s.id[i]}: làn ${l} không thuộc cạnh ${s.edge[i]}`);
    }
  });
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    if (seen.get(i) !== 1) out.push(`Xe ${s.id[i]} nằm ở ${seen.get(i) ?? 0} làn`);
    const route = routes.list[s.route[i]!];
    if (!route || route.edges[s.step[i]!] !== s.edge[i]) out.push(`Xe ${s.id[i]}: cạnh không khớp tuyến`);
    const full = CLASS_PARAMS[s.cls[i]!]!.fullWidth;
    if (full ? s.sub[i] !== -1 : s.sub[i] !== 0 && s.sub[i] !== 1) out.push(`Xe ${s.id[i]}: nửa làn ${s.sub[i]} sai loại xe`);
  }
  return out;
}
