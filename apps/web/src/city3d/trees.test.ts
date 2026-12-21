import { describe, expect, it } from 'vitest';
import { treeGeometries } from './trees.ts';

function extent(pos: ArrayLike<number>): { maxR: number; height: number; topR: number; lowR: number } {
  let maxR = 0;
  let height = 0;
  let lowR = 0;
  let topR = 0;
  const n = pos.length / 3;
  for (let i = 0; i < n; i++) {
    height = Math.max(height, pos[i * 3 + 1]!);
    maxR = Math.max(maxR, Math.hypot(pos[i * 3]!, pos[i * 3 + 2]!));
  }
  for (let i = 0; i < n; i++) {
    const y = pos[i * 3 + 1]!;
    const r = Math.hypot(pos[i * 3]!, pos[i * 3 + 2]!);
    if (y < 1.2) lowR = Math.max(lowR, r);
    if (y > height * 0.7) topR = Math.max(topR, r);
  }
  return { maxR, height, topR, lowR };
}

describe('cây lá rộng Hà Nội (thay cây hình nón)', () => {
  it('3 biến thể cây + bụi: tán tròn nhiều khối, rộng 4–7 m, cao 6–12 m khi nhân tỉ lệ 0,8–1,3', () => {
    const g = treeGeometries();
    expect(g.near.length).toBe(4);
    for (let k = 0; k < 3; k++) {
      const e = extent(g.near[k]!.attributes.position!.array as Float32Array);
      expect(e.height).toBeGreaterThanOrEqual(7.2);
      expect(e.height).toBeLessThanOrEqual(9.4);
      expect(e.maxR * 2).toBeGreaterThanOrEqual(4.2);
      expect(e.maxR * 2).toBeLessThanOrEqual(6.5);
      // tán tròn: phần trên vẫn rộng (cây nón sẽ nhọn ở đỉnh), không có đỉnh nhọn
      expect(e.topR / e.maxR).toBeGreaterThan(0.45);
      // thân rõ: gần gốc hẹp hơn hẳn tán
      expect(e.lowR).toBeLessThan(e.maxR * 0.35);
      expect(e.lowR).toBeGreaterThan(0.1);
    }
    // cây sau khi rải (0,8–1,3 lần) nằm trong khung cao 6–12 m, tán 4–7 m
    const e0 = extent(g.near[0]!.attributes.position!.array as Float32Array);
    expect(e0.height * 0.8).toBeGreaterThanOrEqual(6);
    expect(e0.height * 1.3).toBeLessThanOrEqual(12);
    expect(e0.maxR * 2 * 0.8).toBeGreaterThanOrEqual(4);
    expect(e0.maxR * 2 * 1.3).toBeLessThanOrEqual(7.5);
  });
  it('bản xa cũng là tán tròn có thân, không phải hình nón', () => {
    const far = treeGeometries().far;
    const e = extent(far.attributes.position!.array as Float32Array);
    expect(e.topR / e.maxR).toBeGreaterThan(0.45);
    expect(e.lowR).toBeLessThan(e.maxR * 0.35);
    expect(e.maxR * 2).toBeGreaterThanOrEqual(4);
  });
});
