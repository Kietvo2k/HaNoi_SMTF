import { describe, expect, it } from 'vitest';
import { MeshBuilder } from './mesh-builder.ts';
import { addRoofDetails, roofEquipmentSpots } from './roof-details.ts';
import { inRing } from './spatial.ts';

type P = [number, number];
const rect = (w: number, d: number): P[] => [[0, 0], [w, 0], [w, d], [0, d]];
const flat = (r: P[]): number[] => r.flatMap((p) => [p[0], p[1]]);

describe('chi tiết mái phẳng', () => {
  it('thiết bị mái luôn nằm trong mặt bằng, tất định, không quá 3 vật', () => {
    const ring = rect(30, 18);
    for (let id = 1; id < 120; id++) {
      const a = roofEquipmentSpots(id, ring, 540, 2);
      expect(a.length).toBeLessThanOrEqual(3);
      expect(roofEquipmentSpots(id, ring, 540, 2)).toEqual(a);
      for (const s of a) expect(inRing(s.x, s.z, flat(ring))).toBe(true);
    }
  });
  it('mức 0 hoặc mặt bằng nhỏ thì không thêm gì; mức 2 nhiều hơn mức 1', () => {
    expect(roofEquipmentSpots(3, rect(30, 18), 540, 0)).toEqual([]);
    expect(roofEquipmentSpots(3, rect(4, 5), 20, 2)).toEqual([]);
    let n1 = 0;
    let n2 = 0;
    for (let id = 1; id < 200; id++) {
      n1 += roofEquipmentSpots(id, rect(30, 18), 540, 1).length;
      n2 += roofEquipmentSpots(id, rect(30, 18), 540, 2).length;
    }
    expect(n2).toBeGreaterThan(n1);
  });
  it('gờ mái nâng cao thêm 0,6 m quanh mép, hai mặt (trong và ngoài)', () => {
    const mb = new MeshBuilder(true);
    addRoofDetails(mb, rect(30, 18), 12, [0.5, 0.5, 0.5], 9, 540, 2);
    let top = -Infinity;
    for (let i = 1; i < mb.pos.length; i += 3) top = Math.max(top, mb.pos[i]!);
    expect(top).toBeGreaterThanOrEqual(12.55);
    expect(mb.triangles).toBeGreaterThanOrEqual(16);
  });
});
