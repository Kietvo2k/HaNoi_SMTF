import { describe, expect, it } from 'vitest';
import { buildVehicleGeometry, vehicleColorRgb } from './vehicle-models.ts';

describe('tạo hình xe 3D đa khối gọn nhẹ', () => {
  it('mỗi loại xe nằm gọn trong hộp chuẩn hoá [-0.5..0.5] và giữ ngân sách tam giác thấp', () => {
    for (const cls of [0, 1, 2]) {
      const g = buildVehicleGeometry(cls);
      const pos = g.getAttribute('position');
      const col = g.getAttribute('color');
      expect(pos).toBeDefined();
      expect(col).toBeDefined();
      const tris = pos.count / 3;
      expect(tris).toBeGreaterThanOrEqual(10);
      expect(tris).toBeLessThanOrEqual(120);
      for (let i = 0; i < pos.count; i++) {
        expect(pos.getX(i)).toBeGreaterThanOrEqual(-0.501);
        expect(pos.getX(i)).toBeLessThanOrEqual(0.501);
        expect(pos.getY(i)).toBeGreaterThanOrEqual(-0.501);
        expect(pos.getY(i)).toBeLessThanOrEqual(0.501);
        expect(pos.getZ(i)).toBeGreaterThanOrEqual(-0.501);
        expect(pos.getZ(i)).toBeLessThanOrEqual(0.501);
      }
    }
  });

  it('trả màu sơn xe xác định trong khoảng [0, 1]', () => {
    for (const cls of [0, 1, 2]) {
      const a = vehicleColorRgb(42, cls);
      const b = vehicleColorRgb(42, cls);
      expect(a).toEqual(b);
      for (const c of a) {
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
      }
    }
  });
});
