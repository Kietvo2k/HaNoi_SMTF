import { describe, expect, it } from 'vitest';
import { PCU, toPcu } from './pcu.ts';

describe('PCU', () => {
  it('quy đổi đúng hệ số spec mục 4', () => {
    expect(PCU).toEqual({ motorbike: 0.3, car: 1, bus: 2 });
  });

  it('cộng dồn theo loại xe, thiếu loại thì tính 0', () => {
    expect(toPcu({ motorbike: 10, car: 2 })).toBeCloseTo(5, 10);
    expect(toPcu({ bus: 1 })).toBe(2);
    expect(toPcu({})).toBe(0);
  });

  it('từ chối số âm hoặc không hữu hạn', () => {
    expect(() => toPcu({ car: -1 })).toThrow('Số xe không hợp lệ');
    expect(() => toPcu({ car: Number.NaN })).toThrow('Số xe không hợp lệ');
  });

  it('không cho sửa bảng hệ số', () => {
    expect(Object.isFrozen(PCU)).toBe(true);
  });
});
