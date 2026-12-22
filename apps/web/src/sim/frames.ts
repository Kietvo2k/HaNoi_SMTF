import { SNAPSHOT_STRIDE } from '@smtf/shared';
import { newClock, playhead, resetsPlayback, type PlayClock } from './playback.ts';

// Host gửi ảnh chụp khi có bước chạy (bước 0,5 s, tối đa 10 Hz); lớp vẽ chạy 60 FPS và nội suy giữa hai ảnh
// quanh con trỏ phát (playback.ts). Hai ảnh đầu tiên nội suy theo chu kỳ đo được, kẹp 100..600 ms.
const MIN_PERIOD_MS = 100;
const MAX_PERIOD_MS = 600;
const QUEUE_MAX = 8;
export interface Frame { simTimeS: number; count: number; buf: Float32Array; receivedAt: number; index: Map<number, number> }
export interface FramePair { prev: Frame | null; curr: Frame | null; queue?: Frame[]; clock?: PlayClock }

export function makeFrame(simTimeS: number, count: number, buf: Float32Array, receivedAt: number): Frame {
  const index = new Map<number, number>();
  for (let k = 0; k < count; k++) index.set(buf[k * SNAPSHOT_STRIDE]!, k);
  return { simTimeS, count, buf, receivedAt, index };
}

export function pushFrame(p: FramePair, f: Frame): void {
  if (!p.queue || !p.curr || resetsPlayback(p.curr, f)) {
    p.queue = [];
    p.clock = newClock();
  }
  p.queue.push(f);
  if (p.queue.length > QUEUE_MAX) p.queue.shift();
  p.prev = p.curr;
  p.curr = f;
}

export function clearFrames(p: FramePair): void {
  p.prev = null;
  p.curr = null;
  delete p.queue;
  delete p.clock;
}

/** Hai ảnh cần nội suy và tỉ lệ t tại thời điểm vẽ. */
export function framesAt(p: FramePair, now: number): { prev: Frame | null; curr: Frame; t: number } | null {
  const c = p.curr;
  if (!c) return null;
  if (p.queue && p.clock && p.queue.length >= 3) return playhead(p.queue, p.clock, now);
  const measured = p.prev ? c.receivedAt - p.prev.receivedAt : MIN_PERIOD_MS;
  const periodMs = Math.min(MAX_PERIOD_MS, Math.max(MIN_PERIOD_MS, measured));
  return { prev: p.prev, curr: c, t: Math.min(1, Math.max(0, (now - c.receivedAt) / periodMs)) };
}

const lerpAngle = (a: number, b: number, t: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

/**
 * Ghi vào `out` vị trí nội suy của mọi xe tại thời điểm vẽ; trả số xe đã ghi.
 * Xe mới (không có trong ảnh trước) vẽ ở vị trí mới; xe đã ra khỏi mạng thì không vẽ.
 */
export function interpolate(p: FramePair, now: number, out: Float32Array): number {
  const at = framesAt(p, now);
  if (!at) return 0;
  const { prev, curr: c, t } = at;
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

/** Số ô Float32 đủ chứa mọi xe của ảnh đang vẽ (ảnh trong hàng đợi có thể nhiều xe hơn ảnh mới nhất). */
export function bufferNeed(p: FramePair): number {
  let n = p.curr?.count ?? 0;
  for (const f of p.queue ?? []) if (f.count > n) n = f.count;
  return n * SNAPSHOT_STRIDE;
}

/** Ảnh đúng như đang hiện trên màn hình (đã nội suy), để bấm xe trúng vị trí người dùng nhìn thấy. */
export function displayedFrame(p: FramePair, now: number): Frame | null {
  if (!p.curr) return null;
  const out = new Float32Array(bufferNeed(p));
  const n = interpolate(p, now, out);
  return makeFrame(p.curr.simTimeS, n, out, now);
}
