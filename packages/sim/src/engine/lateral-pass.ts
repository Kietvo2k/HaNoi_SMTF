import { chooseSlot, slotGaps, type SlotOption } from '../vehicles/motorbike.ts';
import { insertSorted, removeFromLane } from './lanes.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS, CLS_MOTORBIKE, KHE_CHEN_COOLDOWN_S, KHE_CHEN_LOOK_M, KHE_CHEN_MIN_GAIN_M } from './params.ts';
import type { SimState } from './state.ts';

// Xe máy chen ngang (spec mục 4): khi bị chặn phía trước, xét đổi sang nửa làn còn lại
// hoặc nửa làn của làn kề trên cùng cạnh nếu ở đó trống hơn ít nhất KHE_CHEN_MIN_GAIN_M.
const MB = CLASS_PARAMS[CLS_MOTORBIKE]!;

export function lateralPass(sn: SimNetwork, st: SimState): void {
  const s = st.store;
  for (let l = 0; l < sn.laneCount; l++) {
    if (st.lanes[l]!.length === 0) continue;
    const members = st.lanes[l]!.slice();
    for (let k = members.length - 1; k >= 0; k--) {
      const i = members[k]!;
      if (s.cls[i] !== CLS_MOTORBIKE || s.lane[i] !== l || st.time - s.lastLc[i]! < KHE_CHEN_COOLDOWN_S) continue;
      const pos = s.pos[i]!;
      const sub = s.sub[i]!;
      const cur = slotGaps(s, st.lanes[l]!, i, pos, MB.lengthM, sub);
      if (cur.ahead >= KHE_CHEN_LOOK_M) continue;
      const e = s.edge[i]!;
      const first = sn.edgeLaneStart[e]!;
      const lastLane = first + sn.edgeLanes[e]! - 1;
      const options: SlotOption[] = [];
      for (let ol = Math.max(first, l - 1); ol <= Math.min(lastLane, l + 1); ol++) {
        for (let os = 0; os <= 1; os++) {
          if (ol === l && os === sub) continue;
          const g = slotGaps(s, st.lanes[ol]!, i, pos, MB.lengthM, os);
          options.push({ lane: ol, sub: os, gapAhead: g.ahead, gapBehind: g.behind });
        }
      }
      const current: SlotOption = { lane: l, sub, gapAhead: cur.ahead, gapBehind: cur.behind };
      const pick = chooseSlot(current, options, MB.s0, KHE_CHEN_MIN_GAIN_M);
      if (pick === current) continue;
      removeFromLane(st, l, i);
      s.lane[i] = pick.lane;
      s.sub[i] = pick.sub;
      s.lastLc[i] = st.time;
      insertSorted(st, pick.lane, i);
    }
  }
}
