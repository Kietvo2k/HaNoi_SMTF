import type { VehicleStore } from '../vehicles/store.ts';
import type { SimState } from './state.ts';

// Mỗi làn giữ danh sách slot tăng dần theo (pos, id): đuôi hàng ở đầu mảng, xe dẫn đầu ở cuối mảng.
const before = (s: VehicleStore, a: number, b: number): boolean =>
  s.pos[a]! < s.pos[b]! || (s.pos[a] === s.pos[b] && s.id[a]! < s.id[b]!);

export function insertSorted(st: SimState, lane: number, slot: number): void {
  const arr = st.lanes[lane]!;
  let k = 0;
  while (k < arr.length && before(st.store, arr[k]!, slot)) k++;
  arr.splice(k, 0, slot);
}

export function removeFromLane(st: SimState, lane: number, slot: number): void {
  const arr = st.lanes[lane]!;
  const k = arr.indexOf(slot);
  if (k < 0) throw new Error(`Xe ở slot ${slot} không nằm trong làn ${lane}`);
  arr.splice(k, 1);
}

/** Sắp chèn: mảng gần như đã sắp nên gần O(n). */
export function sortLane(st: SimState, lane: number): void {
  const arr = st.lanes[lane]!;
  for (let k = 1; k < arr.length; k++) {
    const x = arr[k]!;
    let j = k - 1;
    while (j >= 0 && before(st.store, x, arr[j]!)) {
      arr[j + 1] = arr[j]!;
      j--;
    }
    arr[j + 1] = x;
  }
}
