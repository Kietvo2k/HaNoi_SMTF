import { describe, expect, it } from 'vitest';
import { buildDistanceField, sampleDistanceField } from './distance-field.ts';
import { PolyIndex } from './spatial.ts';

describe('trường khoảng cách tới nước', () => {
  const river = new PolyIndex([[[100, 0, 300, 0, 300, 400, 100, 400]]]);
  const f = buildDistanceField(river, { x0: 0, y0: 0, x1: 600, y1: 400, cell: 10, unit: 4 });

  it('trong nước bằng 0; xa dần theo mét (sai số ≤ 1 ô)', () => {
    expect(sampleDistanceField(f, 200, 200)).toBe(0);
    expect(Math.abs(sampleDistanceField(f, 350, 200) - 50)).toBeLessThanOrEqual(14);
    expect(Math.abs(sampleDistanceField(f, 50, 200) - 50)).toBeLessThanOrEqual(14);
    expect(sampleDistanceField(f, 590, 200)).toBeGreaterThan(250);
  });
  it('đơn điệu theo khoảng cách và nằm trong Uint8', () => {
    let prev = -1;
    for (let x = 300; x <= 590; x += 10) {
      const d = sampleDistanceField(f, x, 200);
      expect(d).toBeGreaterThanOrEqual(prev);
      prev = d;
    }
    expect(f.data).toBeInstanceOf(Uint8Array);
  });
  it('ngoài vùng lấy kẹp vào biên', () => {
    expect(sampleDistanceField(f, -500, 200)).toBe(sampleDistanceField(f, 0, 200));
  });
});
