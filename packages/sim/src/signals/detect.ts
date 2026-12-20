import type { SimNetwork } from '../engine/network.ts';
import type { SimState } from '../engine/state.ts';
import { PCU_BY_CLASS, WAIT_SPEED_MPS } from '../metrics/kpi.ts';
import type { RouteTable } from '../routing/static-route.ts';
import { DETECT_M } from './signal-params.ts';

// Đếm hàng chờ và phát hiện xe cho điều khiển đèn: quét kho xe một lần mỗi bước.
// Hàng chờ vào = mọi xe trên cạnh vào sắp qua chuyển động (kể cả đang chạy tới vạch);
// hàng chờ ra = xe đang dừng/chờ (tốc độ < WAIT_SPEED_MPS) trên cạnh ra (kẹt tràn ngược).
export interface SignalCounts {
  occPcu: Float64Array;   // theo cạnh: PCU xe đang dừng/chờ trên cạnh
  queuePcu: Float64Array; // theo chuyển động: PCU xe trên cạnh vào sắp qua chuyển động đó
  queueCount: Int32Array; // theo chuyển động: số xe tương ứng
  nearLine: Int32Array;   // theo chuyển động: số xe cách vạch cuối cạnh ≤ DETECT_M
}

export function createSignalCounts(sn: SimNetwork): SignalCounts {
  return {
    occPcu: new Float64Array(sn.edgeIds.length),
    queuePcu: new Float64Array(sn.movementIds.length),
    queueCount: new Int32Array(sn.movementIds.length),
    nearLine: new Int32Array(sn.movementIds.length),
  };
}

export function detectVehicles(sn: SimNetwork, st: SimState, routes: RouteTable, out: SignalCounts): void {
  out.occPcu.fill(0);
  out.queuePcu.fill(0);
  out.queueCount.fill(0);
  out.nearLine.fill(0);
  const s = st.store;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    const e = s.edge[i]!;
    const waiting = s.speed[i]! < WAIT_SPEED_MPS;
    const pcu = PCU_BY_CLASS[s.cls[i]!]!;
    if (waiting) out.occPcu[e] = out.occPcu[e]! + pcu;
    const route = routes.list[s.route[i]!];
    const step = s.step[i]!;
    if (!route || step >= route.moves.length) continue;
    const m = route.moves[step]!;
    out.queuePcu[m] = out.queuePcu[m]! + pcu;
    out.queueCount[m] = out.queueCount[m]! + 1;
    if (sn.edgeLength[e]! - s.pos[i]! <= DETECT_M) out.nearLine[m] = out.nearLine[m]! + 1;
  }
}
