import { describe, expect, it } from 'vitest';
import type { CityRoad } from './city-types.ts';
import { CANOPY_R_M, maxScaleAt, RoadEdgeIndex, treeClearanceM } from './road-edge.ts';

const road = (p: number[], w = 12, k = 'primary', b: 0 | 1 = 0): CityRoad => ({ i: 1, k, w, p, b, l: 0 });

describe('khoảng cách tán cây tới mép lòng đường', () => {
  it('tâm cách mép ≥ 0,6 × bán kính tán và tán phủ vào lòng đường ≤ 1 m', () => {
    for (let s = 0.6; s <= 1.31; s += 0.05) {
      const r = CANOPY_R_M * s;
      const c = treeClearanceM(s);
      expect(c).toBeGreaterThanOrEqual(0.6 * r - 1e-9);
      expect(r - c).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(treeClearanceM(1.3)).toBeGreaterThan(treeClearanceM(0.8));
  });
  it('maxScaleAt: đủ chỗ thì giữ nguyên, sát đường thì thu nhỏ vừa đủ, quá sát thì không đặt được', () => {
    expect(maxScaleAt(5)).toBeGreaterThanOrEqual(1.3);
    const s = maxScaleAt(2);
    expect(s).toBeLessThan(1.2);
    expect(maxScaleAt(1.2)).toBeLessThan(0.8);
    expect(treeClearanceM(s)).toBeLessThanOrEqual(2 + 1e-9);
    expect(maxScaleAt(0.3)).toBeLessThan(0.6);
  });
  it('chỉ mục: khoảng cách tới mép lòng đường = khoảng cách tới tim − w/2', () => {
    const idx = new RoadEdgeIndex([road([0, 0, 100, 0], 12), road([0, 50, 100, 50], 8)]);
    expect(idx.edgeDistance(50, 10)).toBeCloseTo(4, 6);
    expect(idx.edgeDistance(50, 30)).toBeCloseTo(20 - 4, 6);
    expect(idx.edgeDistance(50, 0)).toBeLessThanOrEqual(0);
    expect(idx.edgeDistance(300, 300)).toBe(Infinity);
  });
  it('bỏ qua cầu, đường ray, lối đi bộ', () => {
    const idx = new RoadEdgeIndex([road([0, 0, 100, 0], 12, 'primary', 1), road([0, 20, 100, 20], 4, 'rail'), road([0, 40, 100, 40], 2, 'footway')]);
    expect(idx.edgeDistance(50, 1)).toBe(Infinity);
  });
});
