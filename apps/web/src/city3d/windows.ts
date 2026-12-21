// Cửa sổ sáng ban đêm: tỉ lệ sáng 35–55% tất định theo toà, màu ấm/trung tính/lạnh; cùng hash và ngưỡng với shader.
export const LIT_MIN = 0.35;
export const LIT_MAX = 0.55;
export const TONE_WARM_MAX = 0.62;
export const TONE_NEUTRAL_MAX = 0.86;
/** Khoảng cách camera (m) bắt đầu gộp ô thô rồi trộn về tỉ lệ trung bình để giảm tần số/moiré. */
export const WINDOW_DIST = { coarseStart: 260, coarseEnd: 900, flatStart: 800, flatEnd: 1600 } as const;

const fract = (v: number): number => v - Math.floor(v);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Giống hash21 của shader: p = fract(p * (123.34, 456.21)); p += dot(p, p + 45.32); fract(p.x * p.y). */
export function hash21(x: number, y: number): number {
  let px = fract(x * 123.34);
  let py = fract(y * 456.21);
  const d = px * (px + 45.32) + py * (py + 45.32);
  px += d;
  py += d;
  return fract(px * py);
}

/** Tỉ lệ cửa sáng của toà có hạt giống `seed` = phần lẻ mã cửa sổ (0,05…0,9). */
export function litFraction(seed: number): number {
  const norm = clamp01((seed - 0.05) / 0.85);
  return LIT_MIN + (LIT_MAX - LIT_MIN) * norm;
}

export function windowLit(cellX: number, cellY: number, seed: number): boolean {
  return hash21(cellX + seed * 91.7, cellY + seed * 91.7) < litFraction(seed);
}

export type WindowTone = 'warm' | 'neutral' | 'cool';

export function windowTone(cellX: number, cellY: number): WindowTone {
  const h2 = hash21(cellX * 1.37 + 5.1, cellY * 1.37 + 5.1);
  return h2 < TONE_WARM_MAX ? 'warm' : h2 < TONE_NEUTRAL_MAX ? 'neutral' : 'cool';
}
