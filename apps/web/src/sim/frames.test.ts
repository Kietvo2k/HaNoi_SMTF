import { SNAPSHOT_STRIDE } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { interpolate, makeFrame, pushFrame, type FramePair } from './frames.ts';

const frame = (t: number, rows: number[][], at: number) => makeFrame(t, rows.length, Float32Array.from(rows.flat()), at);

describe('ngưỡng chống dịch chuyển tức thời 80 m khi nội suy khung hình', () => {
  it('dịch ≤ 80 m: vẫn nội suy tuyến tính vị trí và góc giữa hai khung', () => {
    const p: FramePair = { prev: null, curr: null };
    pushFrame(p, frame(0, [[1, 0, 0, 0, 0, 5]], 1000));
    pushFrame(p, frame(0.5, [[1, 80, 0, 0.4, 0, 5]], 1100));
    const out = new Float32Array(SNAPSHOT_STRIDE);
    expect(interpolate(p, 1150, out)).toBe(1);
    expect(out[1]).toBeCloseTo(40, 5);
    expect(out[2]).toBeCloseTo(0, 5);
    expect(out[3]).toBeCloseTo(0.2, 5);
  });

  it('dịch > 80 m: bỏ nội suy, lấy đúng vị trí khung mới để không vẽ xe trượt ngang bản đồ', () => {
    const p: FramePair = { prev: null, curr: null };
    pushFrame(p, frame(0, [[1, 0, 0, 0.1, 0, 5], [2, 10, 10, 0.2, 1, 6]], 1000));
    pushFrame(p, frame(0.5, [[1, 80.5, 0, 1.2, 0, 5], [2, 70, 70, 2.0, 1, 6]], 1100));
    const out = new Float32Array(2 * SNAPSHOT_STRIDE);
    expect(interpolate(p, 1150, out)).toBe(2);
    expect(out[1]).toBeCloseTo(80.5, 5);
    expect(out[2]).toBeCloseTo(0, 5);
    expect(out[3]).toBeCloseTo(1.2, 5);
    expect(out[SNAPSHOT_STRIDE + 1]).toBeCloseTo(70, 5);
    expect(out[SNAPSHOT_STRIDE + 2]).toBeCloseTo(70, 5);
    expect(out[SNAPSHOT_STRIDE + 3]).toBeCloseTo(2.0, 5);
  });
});
