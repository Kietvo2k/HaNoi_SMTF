import { CLASS_PARAMS } from '../engine/params.ts';

// Quan hệ chiếm chỗ ngang trong một làn: ô tô/buýt (sub = -1) chiếm cả làn,
// xe máy chiếm nửa làn 0 hoặc 1. Hai xe "chồng ngang" nếu một trong hai chiếm cả làn hoặc cùng nửa làn.
export interface LaneArrays { pos: Float64Array; cls: Uint8Array; sub: Int8Array }

export const overlaps = (a: number, b: number): boolean => a < 0 || b < 0 || a === b;

const lengthOf = (a: LaneArrays, i: number): number => CLASS_PARAMS[a.cls[i]!]!.lengthM;

/** Xe chồng ngang gần nhất phía trước vị trí pos (đuôi gần nhất); -1 nếu không có. self bị bỏ qua. */
export function nearestAhead(a: LaneArrays, members: readonly number[], self: number, pos: number, sub: number): number {
  let best = -1;
  let bestRear = Infinity;
  for (const j of members) {
    if (j === self || !overlaps(sub, a.sub[j]!)) continue;
    const pj = a.pos[j]!;
    if (pj < pos) continue;
    const rear = pj - lengthOf(a, j);
    if (rear < bestRear) {
      bestRear = rear;
      best = j;
    }
  }
  return best;
}

/** Xe chồng ngang gần nhất phía sau (đầu xe lớn nhất mà vẫn < pos); -1 nếu không có. */
export function nearestBehind(a: LaneArrays, members: readonly number[], self: number, pos: number, sub: number): number {
  let best = -1;
  let bestPos = -Infinity;
  for (const j of members) {
    if (j === self || !overlaps(sub, a.sub[j]!)) continue;
    const pj = a.pos[j]!;
    if (pj >= pos) continue;
    if (pj > bestPos) {
      bestPos = pj;
      best = j;
    }
  }
  return best;
}

export interface SlotGaps { ahead: number; behind: number }

/** Khoảng trống trước/sau nếu đặt một xe dài len, đầu xe ở pos, nửa làn sub. Infinity nếu trống. */
export function slotGaps(a: LaneArrays, members: readonly number[], self: number, pos: number, len: number, sub: number): SlotGaps {
  const f = nearestAhead(a, members, self, pos, sub);
  const b = nearestBehind(a, members, self, pos, sub);
  return {
    ahead: f < 0 ? Infinity : a.pos[f]! - lengthOf(a, f) - pos,
    behind: b < 0 ? Infinity : pos - len - a.pos[b]!,
  };
}

export interface SlotOption { lane: number; sub: number; gapAhead: number; gapBehind: number }

/**
 * Khe chen: chọn chỗ có khoảng trống phía trước lớn nhất, chỉ khi hơn chỗ hiện tại ít nhất minGain
 * và cả trước lẫn sau đều ≥ s0. Hoà thì giữ lựa chọn đứng trước trong options (xác định).
 */
export function chooseSlot(current: SlotOption, options: readonly SlotOption[], s0: number, minGain: number): SlotOption {
  let best = current;
  for (const o of options) {
    if (o.gapAhead < s0 || o.gapBehind < s0) continue;
    if (o.gapAhead < current.gapAhead + minGain) continue;
    if (best === current || o.gapAhead > best.gapAhead) best = o;
  }
  return best;
}
