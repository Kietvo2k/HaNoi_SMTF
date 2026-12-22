import type { CityPoly } from './city-types.ts';

// Phân loại mặt nước: sông Hồng (lớn/quy ước `river`) dùng vật liệu phù sa, còn lại là hồ ao.
export const RIVER_MIN_AREA_M2 = 1_500_000;

export function ringArea(r: readonly number[]): number {
  let s = 0;
  const n = r.length / 2;
  for (let i = 0; i < n; i++) s += r[i * 2]! * r[((i + 1) % n) * 2 + 1]! - r[((i + 1) % n) * 2]! * r[i * 2 + 1]!;
  return Math.abs(s) / 2;
}

export function isRiverPoly(w: CityPoly): boolean {
  return w.k === 'river' || ringArea(w.p[0] ?? []) > RIVER_MIN_AREA_M2;
}
