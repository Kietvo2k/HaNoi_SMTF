import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { writeMatrix } from './vehicles3d.ts';

describe('ma trận instance của xe', () => {
  const apply = (rot: number, s: number, p: [number, number, number], v: [number, number, number]): Vector3 => {
    const a = new Float32Array(32);
    writeMatrix(a, 1, ...p, rot, s);
    return new Vector3(...v).applyMatrix4(new Matrix4().fromArray(a, 16));
  };
  it('hướng Đông (góc 0): +x giữ nguyên, tịnh tiến đúng', () => {
    const r = apply(0, 1, [5, 0.14, -7], [1, 0, 0]);
    expect(r.x).toBeCloseTo(6, 5);
    expect(r.y).toBeCloseTo(0.14, 5);
    expect(r.z).toBeCloseTo(-7, 5);
  });
  it('hướng Bắc (góc π/2): mũi xe +x quay về −z (Bắc trong cảnh)', () => {
    const r = apply(Math.PI / 2, 1, [0, 0, 0], [1, 0, 0]);
    expect(r.x).toBeCloseTo(0, 6);
    expect(r.z).toBeCloseTo(-1, 6);
  });
  it('phóng đại đều theo mọi trục, giữ đáy tại y tịnh tiến', () => {
    const r = apply(0.3, 2, [0, 1, 0], [0, 1.5, 0]);
    expect(r.y).toBeCloseTo(4, 6);
    expect(apply(0.3, 2, [0, 1, 0], [0, 0, 0]).y).toBeCloseTo(1, 6);
  });
});
