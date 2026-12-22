import { SNAPSHOT_STRIDE } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { interpolate, makeFrame, pushFrame, type FramePair } from './frames.ts';

const V = 10; // m/s, xe chạy đều
const frame = (sim: number, at: number) => makeFrame(sim, 1, Float32Array.from([1, sim * V, 0, 0, 1, V]), at);

/** Phát 60 FPS, ảnh tới lệch ngẫu nhiên tất định; trả quãng xe đi được mỗi khung vẽ. */
function play(jitter: (k: number) => number, frames = 40): number[] {
  const p: FramePair = { prev: null, curr: null };
  const out = new Float32Array(SNAPSHOT_STRIDE);
  const steps: number[] = [];
  let k = 0;
  let last: number | null = null;
  for (let now = 0; now < frames * 500; now += 1000 / 60) {
    while (k * 500 + jitter(k) <= now) { pushFrame(p, frame(k * 0.5, k * 500 + jitter(k))); k++; }
    if (k < 6) continue;
    interpolate(p, now, out);
    if (last !== null) steps.push(out[1]! - last);
    last = out[1]!;
  }
  return steps;
}

describe('phát xe mượt', () => {
  it('ảnh tới lệch tới 110 ms: xe không đứng khựng, không nhảy, không lùi', () => {
    const steps = play((k) => (k * 37) % 111);
    const ideal = V / 60;
    expect(Math.min(...steps)).toBeGreaterThan(ideal * 0.6);
    expect(Math.max(...steps)).toBeLessThan(ideal * 1.4);
  });

  it('tạm dừng: xe trôi nốt tới ảnh cuối rồi đứng yên đúng chỗ', () => {
    const p: FramePair = { prev: null, curr: null };
    for (let k = 0; k < 6; k++) pushFrame(p, frame(k * 0.5, k * 500));
    const out = new Float32Array(SNAPSHOT_STRIDE);
    for (let now = 2500; now < 6000; now += 16) interpolate(p, now, out);
    expect(out[1]).toBeCloseTo(25, 6);
  });

  it('tua hoặc nạp lại: không vẽ xe trượt ngang từ chỗ cũ', () => {
    const p: FramePair = { prev: null, curr: null };
    for (let k = 0; k < 6; k++) pushFrame(p, frame(k * 0.5, k * 500));
    pushFrame(p, frame(600, 3000));
    expect(p.queue).toHaveLength(1);
  });
});
