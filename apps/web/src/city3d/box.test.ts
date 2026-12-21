import { describe, expect, it } from 'vitest';
import { addBeam, addBox } from './box.ts';
import { MeshBuilder } from './mesh-builder.ts';

const bounds = (mb: MeshBuilder): { min: number[]; max: number[] } => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mb.pos.length; i++) {
    min[i % 3] = Math.min(min[i % 3]!, mb.pos[i]!);
    max[i % 3] = Math.max(max[i % 3]!, mb.pos[i]!);
  }
  return { min, max };
};

describe('hộp có hướng', () => {
  it('hộp trục chuẩn: 24 đỉnh, 12 tam giác, đúng kích thước', () => {
    const mb = new MeshBuilder();
    addBox(mb, [1, 2, 3], [1, 0, 0], [0, 1, 0], [0, 0, 1], [2, 0.5, 1]);
    expect(mb.vertexCount).toBe(24);
    expect(mb.triangles).toBe(12);
    const b = bounds(mb);
    expect(b.min).toEqual([-1, 1.5, 2]);
    expect(b.max).toEqual([3, 2.5, 4]);
  });

  it('pháp tuyến đơn vị và hướng ra ngoài; thứ tự tam giác khớp pháp tuyến', () => {
    const mb = new MeshBuilder();
    addBox(mb, [0, 5, 0], [0.6, 0, 0.8], [0, 1, 0], [-0.8, 0, 0.6], [1, 1, 1]);
    for (let i = 0; i < mb.vertexCount; i++) {
      const n = [mb.nrm[i * 3]!, mb.nrm[i * 3 + 1]!, mb.nrm[i * 3 + 2]!];
      expect(Math.hypot(...(n as [number, number, number]))).toBeCloseTo(1, 5);
      const out = (mb.pos[i * 3]! * n[0]!) + ((mb.pos[i * 3 + 1]! - 5) * n[1]!) + (mb.pos[i * 3 + 2]! * n[2]!);
      expect(out).toBeGreaterThan(0.9);
    }
    for (let t = 0; t < mb.idx.length; t += 3) {
      const [a, b, c] = [mb.idx[t]!, mb.idx[t + 1]!, mb.idx[t + 2]!];
      const p = (k: number): number[] => [mb.pos[k * 3]!, mb.pos[k * 3 + 1]!, mb.pos[k * 3 + 2]!];
      const [pa, pb, pc] = [p(a), p(b), p(c)];
      const u = [pb[0]! - pa[0]!, pb[1]! - pa[1]!, pb[2]! - pa[2]!];
      const v = [pc[0]! - pa[0]!, pc[1]! - pa[1]!, pc[2]! - pa[2]!];
      const cr = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const dot = cr[0]! * mb.nrm[a * 3]! + cr[1]! * mb.nrm[a * 3 + 1]! + cr[2]! * mb.nrm[a * 3 + 2]!;
      expect(dot).toBeGreaterThan(0);
    }
  });

  it('thanh nối hai điểm: dài đúng, mặt cắt w×h, đầu mút ở hai điểm', () => {
    const mb = new MeshBuilder();
    addBeam(mb, [0, 0, 0], [3, 4, 0], 0.2, 0.4);
    const b = bounds(mb);
    expect(mb.vertexCount).toBe(24);
    // dài 5 m theo hướng (0.6, 0.8): phạm vi x/y gồm cả bề dày mặt cắt
    expect(b.max[0]! - b.min[0]!).toBeGreaterThan(3);
    expect(b.max[1]! - b.min[1]!).toBeGreaterThan(4);
    expect(b.max[2]! - b.min[2]!).toBeCloseTo(0.2, 5);
  });

  it('thanh thẳng đứng không suy biến', () => {
    const mb = new MeshBuilder();
    addBeam(mb, [1, 0, 1], [1, 6, 1], 0.5, 0.5);
    const b = bounds(mb);
    expect(b.min[1]).toBeCloseTo(0, 5);
    expect(b.max[1]).toBeCloseTo(6, 5);
    expect(b.max[0]! - b.min[0]!).toBeCloseTo(0.5, 5);
    for (const v of mb.nrm) expect(Number.isFinite(v)).toBe(true);
  });
});
