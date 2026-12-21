import { describe, expect, it } from 'vitest';
import { CAMERA_PRESETS } from './camera-presets.ts';

describe('góc nhìn tham quan nhanh 3D', () => {
  it('có đủ 4 góc nhìn trong khu Hoàn Kiếm với tham số hợp lệ', () => {
    expect(CAMERA_PRESETS).toHaveLength(4);
    for (const p of CAMERA_PRESETS) {
      expect(p.label.length).toBeGreaterThan(3);
      expect(p.center[0]).toBeGreaterThan(105.84);
      expect(p.center[0]).toBeLessThan(105.865);
      expect(p.center[1]).toBeGreaterThan(21.02);
      expect(p.center[1]).toBeLessThan(21.04);
      expect(p.zoom).toBeGreaterThanOrEqual(15);
      expect(p.zoom).toBeLessThanOrEqual(19);
      expect(p.pitch).toBeGreaterThanOrEqual(50);
      expect(p.pitch).toBeLessThanOrEqual(65);
    }
  });
});
