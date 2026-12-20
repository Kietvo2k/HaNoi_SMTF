import { nearestAhead } from '../vehicles/motorbike.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS } from './params.ts';
import type { SimState } from './state.ts';

// Chỗ trống ở đầu cạnh kế tiếp: (làn, nửa làn) có đuôi xe cuối hàng xa đầu cạnh nhất.
// space = vị trí đuôi xe cuối hàng tính từ đầu cạnh (có thể âm: xe dài còn thò về cạnh trước); Infinity nếu làn trống.
export interface Downstream { lane: number; sub: number; space: number; tail: number }

export const createDownstream = (): Downstream => ({ lane: -1, sub: -1, space: -Infinity, tail: -1 });

export function downstreamSpace(sn: SimNetwork, st: SimState, edge: number, cls: number, out: Downstream): void {
  const s = st.store;
  const full = CLASS_PARAMS[cls]!.fullWidth;
  out.lane = -1;
  out.sub = -1;
  out.space = -Infinity;
  out.tail = -1;
  const first = sn.edgeLaneStart[edge]!;
  for (let l = first; l < first + sn.edgeLanes[edge]!; l++) {
    for (let sb = full ? -1 : 0; sb <= (full ? -1 : 1); sb++) {
      const t = nearestAhead(s, st.lanes[l]!, -1, -Infinity, sb);
      const space = t < 0 ? Infinity : s.pos[t]! - CLASS_PARAMS[s.cls[t]!]!.lengthM;
      if (space > out.space) {
        out.lane = l;
        out.sub = sb;
        out.space = space;
        out.tail = t;
      }
    }
  }
}
