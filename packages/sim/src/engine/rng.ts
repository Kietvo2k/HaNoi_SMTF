// Bộ sinh số ngẫu nhiên mulberry32: trạng thái 1 số uint32, nên lưu và băm được.
// Không dùng Math.random ở bất kỳ đâu trong sim.
export interface Rng { s: number }

export function createRng(seed: number): Rng {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) throw new Error(`Seed không hợp lệ: ${seed}`);
  return { s: seed >>> 0 };
}

/** Số thực trong [0, 1). */
export function rngNext(r: Rng): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Số nguyên trong [0, n). */
export function rngInt(r: Rng, n: number): number {
  if (!Number.isInteger(n) || n < 1) throw new Error(`rngInt cần n nguyên ≥ 1, nhận ${n}`);
  return Math.floor(rngNext(r) * n);
}

/** Khoảng thời gian tới lần đến kế tiếp của dòng Poisson có cường độ ratePerS. */
export function rngExp(r: Rng, ratePerS: number): number {
  if (!(ratePerS > 0)) throw new Error(`rngExp cần cường độ > 0, nhận ${ratePerS}`);
  return -Math.log(1 - rngNext(r)) / ratePerS;
}
