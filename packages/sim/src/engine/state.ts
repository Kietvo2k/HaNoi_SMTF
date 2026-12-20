import { createStore, type VehicleStore } from '../vehicles/store.ts';
import type { SimNetwork } from './network.ts';
import { createRng, type Rng } from './rng.ts';

export interface PendingVehicle { id: number; cls: number; route: number; v0f: number; spawnT: number }

// Toàn bộ trạng thái động của sim. Hash trạng thái được tính từ đúng các trường này.
// M3 sẽ thêm luồng RNG riêng cho định tuyến (ref-m3 mục 9), không dùng chung `rng` sinh xe.
export interface SimState {
  time: number;          // = steps × DT
  steps: number;
  rng: Rng;              // luồng RNG sinh xe
  nextId: number;
  spawned: number;       // đã sinh (gồm cả xe nạp sẵn)
  arrived: number;
  tripTimeSum: number;
  waitTimeSum: number;   // tổng thời gian chờ của các xe đã đến (KPI M4)
  arrivedPcu: number;    // tổng PCU xe đã đến (thông lượng)
  waiting: number;       // số xe đang chờ ở bước gần nhất
  maxQueue: number;      // hàng đợi dài nhất
  store: VehicleStore;
  lanes: number[][];     // theo làn toàn cục: slot xe, tăng dần theo (pos, id)
  pending: PendingVehicle[][]; // theo chỉ số cạnh: hàng chờ vào ở cạnh vào khu
  nextArrival: Float64Array;   // theo dòng nhu cầu: thời điểm xe kế tiếp đến
}

export function createState(sn: SimNetwork, seed: number, streamCount: number): SimState {
  return {
    time: 0, steps: 0, rng: createRng(seed), nextId: 1, spawned: 0, arrived: 0, tripTimeSum: 0,
    waitTimeSum: 0, arrivedPcu: 0, waiting: 0, maxQueue: 0,
    store: createStore(1024),
    lanes: Array.from({ length: sn.laneCount }, () => []),
    pending: Array.from({ length: sn.edgeIds.length }, () => []),
    nextArrival: new Float64Array(streamCount).fill(Infinity),
  };
}

export function pendingCount(st: SimState): number {
  let n = 0;
  for (const q of st.pending) n += q.length;
  return n;
}
