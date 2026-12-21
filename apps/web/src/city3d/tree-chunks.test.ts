import { describe, expect, it } from 'vitest';
import { chunkTrees, lodFor } from './tree-chunks.ts';

describe('chia ô cây và chọn mức chi tiết', () => {
  const pts = Float32Array.from([10, -10, 1, 0, 900, -10, 1, 1, 10, -1100, 1, 2, 1010, -1090, 1, 3, 20, -5, 1, 0]);
  it('mỗi cây vào đúng một ô, giữ nguyên dữ liệu, ô theo lưới size', () => {
    const c = chunkTrees(pts, 800);
    let total = 0;
    for (const ch of c) total += ch.pts.length / 4;
    expect(total).toBe(5);
    expect(c.length).toBe(4);
    const first = c.find((ch) => ch.pts.length === 8)!;
    expect(Array.from(first.pts)).toEqual([10, -10, 1, 0, 20, -5, 1, 0]);
    expect(first.cx).toBeCloseTo(15, 5);
    expect(first.cz).toBeCloseTo(-7.5, 5);
  });
  it('bán kính ô bao trọn các cây của ô', () => {
    for (const ch of chunkTrees(pts, 800)) {
      for (let i = 0; i < ch.pts.length; i += 4) expect(Math.hypot(ch.pts[i]! - ch.cx, ch.pts[i + 1]! - ch.cz)).toBeLessThanOrEqual(ch.radius + 1e-6);
    }
  });
  it('mức chi tiết: gần → tán đầy đủ, xa → gộp; ngưỡng tính từ mép ô', () => {
    expect(lodFor(300, 100, 900)).toBe('near');
    expect(lodFor(1500, 100, 900)).toBe('far');
    expect(lodFor(950, 100, 900)).toBe('near');
  });
});
