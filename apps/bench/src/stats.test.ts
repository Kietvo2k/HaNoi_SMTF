import { describe, expect, it } from 'vitest';
import { meanCi95, tCritical95 } from './stats.ts';

describe('tCritical95', () => {
  it('khớp bảng t hai phía 95% cho các bậc tự do thường dùng', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(tCritical95)).toEqual([12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228]);
    expect(tCritical95(30)).toBe(2.042);
    expect(tCritical95(60)).toBe(2);
    expect(tCritical95(200)).toBe(1.96);
    expect(() => tCritical95(0)).toThrow('Bậc tự do');
    expect(() => tCritical95(1.5)).toThrow('Bậc tự do');
  });
});

describe('meanCi95', () => {
  it('tính tay: [10, 12, 14] → trung bình 12, sd 2, nửa rộng 4,303 × 2 / √3', () => {
    const ci = meanCi95([10, 12, 14]);
    const hw = 4.303 * 2 / Math.sqrt(3);
    expect(ci.mean).toBe(12);
    expect(ci.sd).toBeCloseTo(2, 12);
    expect(ci.n).toBe(3);
    expect(ci.halfWidth).toBeCloseTo(hw, 12);
    expect(ci.low).toBeCloseTo(12 - hw, 12);
    expect(ci.high).toBeCloseTo(12 + hw, 12);
  });

  it('dữ liệu giống nhau cho nửa rộng 0; n = 10 dùng t(9) = 2,262', () => {
    expect(meanCi95([5, 5, 5, 5]).halfWidth).toBe(0);
    const xs = [9, 11, 9, 11, 9, 11, 9, 11, 9, 11];
    const ci = meanCi95(xs);
    expect(ci.mean).toBe(10);
    expect(ci.sd).toBeCloseTo(Math.sqrt(10 / 9), 12);
    expect(ci.halfWidth).toBeCloseTo(2.262 * Math.sqrt(10 / 9) / Math.sqrt(10), 12);
  });

  it('từ chối mẫu quá ít hoặc không hữu hạn', () => {
    expect(() => meanCi95([1])).toThrow('ít nhất 2');
    expect(() => meanCi95([1, NaN])).toThrow('không hữu hạn');
  });
});
