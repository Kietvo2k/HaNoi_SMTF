import { describe, expect, it } from 'vitest';
import { hash32, rand01 } from './rand.ts';

describe('số ngẫu nhiên tất định', () => {
  it('cùng đầu vào cùng kết quả, trong [0,1)', () => {
    expect(rand01(5, 7)).toBe(rand01(5, 7));
    expect(hash32(1)).not.toBe(hash32(2));
    for (let i = 0; i < 200; i++) {
      const v = rand01(i, 3);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
