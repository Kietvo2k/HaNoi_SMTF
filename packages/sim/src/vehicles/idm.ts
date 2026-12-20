import { MAX_DECEL, type ClassParams } from '../engine/params.ts';

// Gia tốc IDM: a·[1 − (v/v0)⁴ − (sSao / s)²], sSao = s0 + max(0, v·T + v·Δv / (2√(a·b))).
// gap = khoảng từ đầu xe tới đuôi xe trước (m), Infinity nếu đường trống; dv = v − v_trước.
export function idmAccel(p: ClassParams, v: number, v0: number, gap: number, dv: number): number {
  const r = v0 > 0 ? v / v0 : 1;
  const free = 1 - r * r * r * r;
  if (gap === Infinity) return Math.max(p.accel * free, -MAX_DECEL);
  const sStar = p.s0 + Math.max(0, v * p.headwayS + (v * dv) / (2 * Math.sqrt(p.accel * p.decel)));
  const s = Math.max(gap, 0.01);
  const q = sStar / s;
  return Math.max(p.accel * (free - q * q), -MAX_DECEL);
}

/** Vận tốc sau dt theo cập nhật đạn đạo, không âm. */
export function ballisticSpeed(v: number, a: number, dt: number): number {
  return Math.max(0, v + a * dt);
}

/** Quãng đường đi trong dt; nếu xe dừng giữa bước thì chỉ tính tới lúc dừng. */
export function ballisticTravel(v: number, a: number, dt: number): number {
  if (v + a * dt >= 0) return v * dt + 0.5 * a * dt * dt;
  return a < 0 ? (-v * v) / (2 * a) : 0;
}
