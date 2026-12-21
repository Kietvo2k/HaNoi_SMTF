import { describe, expect, it } from 'vitest';
import { MeshBuilder } from './mesh-builder.ts';
import { addDisc, addRibbon, densify, miterOffsets } from './ribbon.ts';

const upY = (mb: MeshBuilder, t: number): number => {
  const p = (i: number) => [mb.pos[i * 3]!, mb.pos[i * 3 + 1]!, mb.pos[i * 3 + 2]!] as const;
  const a = p(mb.idx[t * 3]!), b = p(mb.idx[t * 3 + 1]!), c = p(mb.idx[t * 3 + 2]!);
  return (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
};

describe('dải đường', () => {
  it('dải thẳng rộng 6 m dài 10 m: diện tích 60 và mặt quay lên', () => {
    const mb = new MeshBuilder();
    addRibbon(mb, [[0, 0], [10, 0]], 3, () => 0.1);
    let area = 0;
    for (let t = 0; t < mb.triangles; t++) {
      expect(upY(mb, t)).toBeGreaterThan(0);
      area += upY(mb, t) / 2;
    }
    expect(area).toBeCloseTo(60, 3);
  });
  it('chỗ gấp 90° dùng miter nhưng không vọt quá 2 lần nửa bề rộng', () => {
    const off = miterOffsets([[0, 0], [10, 0], [10, 10]], 2);
    expect(Math.hypot(...off[1]!)).toBeLessThanOrEqual(4.0001);
    expect(Math.hypot(...off[1]!)).toBeGreaterThan(2);
  });
  it('chia nhỏ giữ nguyên đầu mút', () => {
    const d = densify([[0, 0], [100, 0]], 15);
    expect(d.length).toBe(8);
    expect(d[0]).toEqual([0, 0]);
    expect(d.at(-1)).toEqual([100, 0]);
  });
  it('nắp tròn quay mặt lên', () => {
    const mb = new MeshBuilder();
    addDisc(mb, [0, 0], 2, 0);
    for (let t = 0; t < mb.triangles; t++) expect(upY(mb, t)).toBeGreaterThan(0);
  });
});
