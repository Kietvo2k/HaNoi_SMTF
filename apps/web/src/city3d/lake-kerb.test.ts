import { describe, expect, it } from 'vitest';
import type { CityPoly } from './city-types.ts';
import { addLakeKerb, KERB_TOP_Y } from './lake-kerb.ts';
import { MeshBuilder } from './mesh-builder.ts';
import { inRing } from './spatial.ts';

const sq = (x0: number, y0: number, x1: number, y1: number, ccw = true): number[] => {
  const r = [x0, y0, x1, y0, x1, y1, x0, y1];
  if (ccw) return r;
  const out: number[] = [];
  for (let i = r.length - 2; i >= 0; i -= 2) out.push(r[i]!, r[i + 1]!);
  return out;
};
const lake = (ccw: boolean): CityPoly => ({ i: 1, p: [sq(0, 0, 100, 100, ccw), sq(40, 40, 60, 60, !ccw)] });

describe('kè đá quanh hồ', () => {
  for (const ccw of [true, false]) {
    it(`dải kè nằm phía nước, rộng ~1,2 m, cao trên mặt nước (vòng ${ccw ? 'ngược' : 'thuận'} kim đồng hồ)`, () => {
      const mb = new MeshBuilder();
      const w = lake(ccw);
      addLakeKerb(mb, [w]);
      expect(mb.triangles).toBeGreaterThan(20);
      for (let i = 0; i < mb.pos.length; i += 3) {
        const x = mb.pos[i]!;
        const n = -mb.pos[i + 2]!;
        const y = mb.pos[i + 1]!;
        // trong nước (hoặc sát mép ≤ 1 cm) và cách mép ≤ 1,6 m
        const dEdge = Math.min(x, 100 - x, n, 100 - n, Math.max(Math.max(0, Math.abs(x - 50) - 10), Math.max(0, Math.abs(n - 50) - 10)));
        expect(dEdge).toBeLessThanOrEqual(1.6);
        expect(inRing(x, n, w.p[0]!) || dEdge < 0.02).toBe(true);
        expect(Math.abs(x - 50) < 9.9 && Math.abs(n - 50) < 9.9).toBe(false);
        expect(x >= -0.001 && x <= 100.001 && n >= -0.001 && n <= 100.001).toBe(true);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(KERB_TOP_Y + 1e-6);
      }
      expect(KERB_TOP_Y).toBeGreaterThan(0.1);
    });
  }
  it('sông (river) không có kè', () => {
    const mb = new MeshBuilder();
    addLakeKerb(mb, [{ ...lake(true), k: 'river' }]);
    expect(mb.triangles).toBe(0);
  });
});
