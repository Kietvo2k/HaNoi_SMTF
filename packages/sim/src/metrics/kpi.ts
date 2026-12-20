import { PCU, VEHICLE_CLASSES, type SimKpi } from '@smtf/shared';
import { DT } from '../engine/params.ts';
import type { SimState } from '../engine/state.ts';

// KPI cho benchmark và chế độ So sánh (spec mục 5.6, 6): thời gian chờ, hàng đợi dài nhất, thông lượng PCU/phút.
// Thời gian chờ cộng dồn theo từng xe (store.wait) nên chỉ tính cho xe đã đến đích; không đưa vào hash trạng thái.
export const WAIT_SPEED_MPS = 0.5; // xe coi là đang chờ khi tốc độ dưới ngưỡng này
export const PCU_BY_CLASS: readonly number[] = Object.freeze(VEHICLE_CLASSES.map((c) => PCU[c]));

/** Cập nhật thời gian chờ từng xe và hàng đợi dài nhất sau một bước mô phỏng. */
export function updateKpi(st: SimState): void {
  const s = st.store;
  let waiting = 0;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    if (s.speed[i]! < WAIT_SPEED_MPS) {
      s.wait[i] = s.wait[i]! + DT;
      waiting++;
    }
  }
  st.waiting = waiting;
  if (waiting > st.maxQueue) st.maxQueue = waiting;
}

/** Ảnh chụp KPI hiện tại để gửi UI và benchmark. */
export function kpiOf(st: SimState): SimKpi {
  return {
    avgWaitS: st.arrived > 0 ? st.waitTimeSum / st.arrived : null,
    maxQueue: st.maxQueue,
    throughputPcuPerMin: st.time > 0 ? st.arrivedPcu / (st.time / 60) : 0,
    avoidedJams: 0,
  };
}
