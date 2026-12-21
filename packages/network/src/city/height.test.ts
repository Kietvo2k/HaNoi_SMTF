import { describe, expect, it } from 'vitest';
import { buildingHeight } from './height.ts';

describe('chiều cao nhà', () => {
  it('ưu tiên height, rồi building:levels × 3,2, rồi ước theo diện tích', () => {
    expect(buildingHeight({ height: '12.5 m' }, 100, 1)).toEqual({ h: 12.5, q: 'height' });
    expect(buildingHeight({ 'building:levels': '5' }, 100, 1)).toEqual({ h: 16, q: 'levels' });
    const e = buildingHeight({}, 30, 7);
    expect(e.q).toBe('estimated');
    expect(e.h).toBeGreaterThan(5);
    expect(e.h).toBeLessThan(11);
  });
  it('ước lượng tăng theo diện tích và tất định', () => {
    const small = buildingHeight({}, 30, 3).h;
    const big = buildingHeight({}, 3000, 3).h;
    expect(big).toBeGreaterThan(small + 8);
    expect(buildingHeight({}, 300, 99)).toEqual(buildingHeight({}, 300, 99));
  });
  it('bỏ giá trị height rác', () => {
    expect(buildingHeight({ height: 'abc' }, 100, 1).q).toBe('estimated');
    expect(buildingHeight({ height: '0' }, 100, 1).q).toBe('estimated');
  });
});
