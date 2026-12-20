import { describe, expect, it } from 'vitest';
import { mmss } from './format.ts';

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
