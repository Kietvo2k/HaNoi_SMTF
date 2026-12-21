import { SNAPSHOT_STRIDE } from '@smtf/shared';

// Host gửi ảnh chụp khi có bước chạy (tối đa 10 Hz); lớp vẽ chạy 60 FPS nội suy giữa ảnh trước và
// ảnh mới nhất theo chu kỳ đo được giữa hai ảnh (kẹp 100..600 ms).
const MIN_PERIOD_MS = 100;
const MAX_PERIOD_MS = 600;
export interface Frame { simTimeS: number; count: number; buf: Float32Array; receivedAt: number; index: Map<number, number> }
export interface FramePair { prev: Frame | null; curr: Frame | null }

export function makeFrame(simTimeS: number, count: number, buf: Float32Array, receivedAt: number): Frame {
  const index = new Map<number, number>();
  for (let k = 0; k < count; k++) index.set(buf[k * SNAPSHOT_STRIDE]!, k);
  return { simTimeS, count, buf, receivedAt, index };
}

export function pushFrame(p: FramePair, f: Frame): void {
  p.prev = p.curr;
  p.curr = f;
}

export function clearFrames(p: FramePair): void {
  p.prev = null;
  p.curr = null;
}

const lerpAngle = (a: number, b: number, t: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

/**
 * Ghi vào `out` vị trí nội suy của mọi xe trong ảnh mới nhất; trả số xe đã ghi.
 * Xe mới (không có trong ảnh trước) vẽ ở vị trí mới; xe đã ra khỏi mạng thì không vẽ.
 */
export function interpolate(p: FramePair, now: number, out: Float32Array): number {
  const c = p.curr;
  if (!c) return 0;
  const prev = p.prev;
  const measured = prev ? c.receivedAt - prev.receivedAt : MIN_PERIOD_MS;
  const periodMs = Math.min(MAX_PERIOD_MS, Math.max(MIN_PERIOD_MS, measured));
  const t = Math.min(1, Math.max(0, (now - c.receivedAt) / periodMs));
  for (let k = 0; k < c.count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    const j = prev ? prev.index.get(c.buf[o]!) : undefined;
    for (let f = 0; f < SNAPSHOT_STRIDE; f++) out[o + f] = c.buf[o + f]!;
    if (prev && j !== undefined) {
      const q = j * SNAPSHOT_STRIDE;
      const dx = c.buf[o + 1]! - prev.buf[q + 1]!;
      const dy = c.buf[o + 2]! - prev.buf[q + 2]!;
      if (Math.hypot(dx, dy) <= 80) {
        out[o + 1] = prev.buf[q + 1]! + dx * t;
        out[o + 2] = prev.buf[q + 2]! + dy * t;
        out[o + 3] = lerpAngle(prev.buf[q + 3]!, c.buf[o + 3]!, t);
      }
    }
  }
  return c.count;
}
