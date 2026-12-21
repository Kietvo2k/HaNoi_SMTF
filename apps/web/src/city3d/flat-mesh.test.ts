import { describe, expect, it } from 'vitest';
import { addFlatPolygon } from './flat-mesh.ts';
import { MeshBuilder } from './mesh-builder.ts';

function faceNormalY(mb: MeshBuilder, t: number): number {
  const p = (i: number) => [mb.pos[i * 3]!, mb.pos[i * 3 + 1]!, mb.pos[i * 3 + 2]!] as const;
  const [a, b, c] = [p(mb.idx[t * 3]!), p(mb.idx[t * 3 + 1]!), p(mb.idx[t * 3 + 2]!)];
  const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
  return uz * vx - ux * vz; // thành phần Y của (u × v)
}

describe('đa giác phẳng', () => {
  it('hình vuông có lỗ: mọi tam giác quay mặt lên (+Y), diện tích đúng', () => {
    const mb = new MeshBuilder();
    addFlatPolygon(mb, [[0, 0, 10, 0, 10, 10, 0, 10], [4, 4, 6, 4, 6, 6, 4, 6]], 0.5);
    expect(mb.triangles).toBeGreaterThan(2);
    let area = 0;
    for (let t = 0; t < mb.triangles; t++) {
      const n = faceNormalY(mb, t);
      expect(n).toBeGreaterThan(0);
      area += n / 2;
    }
    expect(area).toBeCloseTo(96, 3);
    expect(mb.pos[1]).toBe(0.5);
  });
});
