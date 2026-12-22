import { describe, expect, it } from 'vitest';
import { fmtSo, hasDebugFlag, mmss } from './format.ts';

describe('định dạng thời gian mm:ss', () => {
  it('phút:giây có số 0 đầu', () => {
    expect(mmss(0)).toBe('00:00');
    expect(mmss(5.9)).toBe('00:05');
    expect(mmss(65)).toBe('01:05');
    expect(mmss(3600)).toBe('60:00');
  });

  it('giá trị âm hoặc không hữu hạn kẹp về 00:00', () => {
    expect(mmss(-3)).toBe('00:00');
    expect(mmss(Number.NaN)).toBe('00:00');
  });
});

describe('định dạng số theo vi-VN bằng Intl.NumberFormat', () => {
  it('nhóm nghìn bằng dấu chấm và thập phân bằng dấu phẩy', () => {
    expect(fmtSo(1234)).toBe('1.234');
    expect(fmtSo(1234.5, 1)).toBe('1.234,5');
    expect(fmtSo(0.3, 1)).toBe('0,3');
    expect(fmtSo(12345.678, 2)).toBe('12.345,68');
  });

  it('số không hữu hạn trả dấu gạch ngang, âm nhỏ làm tròn về 0', () => {
    expect(fmtSo(Number.NaN, 1)).toBe('—');
    expect(fmtSo(Number.POSITIVE_INFINITY)).toBe('—');
    expect(fmtSo(-0.01, 1)).toBe('0,0');
  });
});

describe('cờ ?debug trên URL', () => {
  it('chỉ bật khi URL có tham số debug', () => {
    expect(hasDebugFlag('?debug')).toBe(true);
    expect(hasDebugFlag('?debug=1')).toBe(true);
    expect(hasDebugFlag('?foo=bar&debug=')).toBe(true);
    expect(hasDebugFlag('')).toBe(false);
    expect(hasDebugFlag('?debugx=1')).toBe(false);
  });
});
