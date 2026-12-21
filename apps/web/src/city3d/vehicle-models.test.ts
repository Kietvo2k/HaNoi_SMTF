import { describe, expect, it } from 'vitest';
import { VARIANTS, buildVehicleModel } from './vehicle-models.ts';
import { MODEL_LENGTH_M, type VehicleKind } from './vehicle-pose.ts';

const KINDS: VehicleKind[] = ['moto', 'car', 'bus', 'truck', 'ambulance'];
const extent = (m: ReturnType<typeof buildVehicleModel>): { min: number[]; max: number[] } => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i++) {
    min[i % 3] = Math.min(min[i % 3]!, m.pos[i]!);
    max[i % 3] = Math.max(max[i % 3]!, m.pos[i]!);
  }
  return { min, max };
};

describe('mô hình xe', () => {
  for (const kind of KINDS) {
    for (let v = 0; v < VARIANTS[kind]; v++) {
      it(`${kind} #${v}: dài đúng, đáy chạm mặt đường, hướng +x, cao vừa phải`, () => {
        const m = buildVehicleModel(kind, v, 2);
        const e = extent(m);
        expect(e.max[0]! - e.min[0]!).toBeGreaterThan(MODEL_LENGTH_M[kind] - 0.3);
        expect(e.max[0]! - e.min[0]!).toBeLessThan(MODEL_LENGTH_M[kind] + 0.3);
        expect(e.min[1]).toBeGreaterThanOrEqual(-0.001);
        expect(e.min[1]).toBeLessThan(0.1);
        expect(e.max[1]! - e.min[1]!).toBeGreaterThan(kind === 'moto' ? 1.4 : 1.2);
        expect(e.max[1]! - e.min[1]!).toBeLessThan(kind === 'bus' ? 3.6 : 2.8);
        expect(Math.abs(e.max[0]! + e.min[0]!)).toBeLessThan(0.2);
      });
    }
  }
  it('xe máy có người lái: có đỉnh cao hơn 1,5 m (đầu người)', () => {
    expect(extent(buildVehicleModel('moto', 0, 2)).max[1]).toBeGreaterThan(1.5);
  });
  it('đèn pha/đèn hậu được đánh dấu phát sáng (thuộc tính glow > 0 ở một số đỉnh)', () => {
    for (const k of KINDS) {
      const g = buildVehicleModel(k, 0, 2).glow;
      expect(g.some((x) => x > 0)).toBe(true);
      expect(g.some((x) => x === 0)).toBe(true);
    }
  });
  it('mức chi tiết thấp ít tam giác hơn mức cao, và tổng nằm trong ngân sách', () => {
    for (const k of KINDS) {
      const hi = buildVehicleModel(k, 0, 2).idx.length / 3;
      const lo = buildVehicleModel(k, 0, 0).idx.length / 3;
      expect(lo).toBeLessThan(hi);
      expect(hi).toBeLessThanOrEqual(220);
      expect(lo).toBeLessThanOrEqual(80);
    }
  });
  it('mọi giá trị hữu hạn; số màu = số đỉnh', () => {
    for (const k of KINDS) {
      const m = buildVehicleModel(k, 0, 1);
      expect(m.pos.every(Number.isFinite) && m.nrm.every(Number.isFinite) && m.col.every(Number.isFinite)).toBe(true);
      expect(m.col.length).toBe(m.pos.length);
      expect(m.glow.length).toBe(m.pos.length / 3);
    }
  });
});
