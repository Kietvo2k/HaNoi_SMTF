import { describe, expect, it } from 'vitest';
import { formatPct, isSynced, pctDiff, syncedDiff } from './compare-kpi.ts';

describe('pctDiff', () => {
  it('chênh lệch % của phải so với trái: 10 → 12 là +20%, 10 → 8 là −20%', () => {
    expect(pctDiff(10, 12)).toBeCloseTo(20, 12);
    expect(pctDiff(10, 8)).toBeCloseTo(-20, 12);
    expect(pctDiff(25.87, 20.18)).toBeCloseTo(-21.9946, 3);
  });

  it('thiếu số liệu, mẫu bằng 0 hoặc NaN trả null', () => {
    expect(pctDiff(null, 5)).toBeNull();
    expect(pctDiff(5, null)).toBeNull();
    expect(pctDiff(0, 5)).toBeNull();
    expect(pctDiff(undefined, 5)).toBeNull();
    expect(pctDiff(Number.NaN, 5)).toBeNull();
  });
});

describe('formatPct', () => {
  it('định dạng số Việt Nam có dấu +, số âm giữ dấu −, null thành gạch', () => {
    expect(formatPct(20)).toBe('+20%');
    expect(formatPct(-5.25)).toBe('-5,3%');
    expect(formatPct(0)).toBe('0%');
    expect(formatPct(null)).toBe('—');
  });
});

describe('đồng bộ thời gian hai bên', () => {
  it('chỉ coi là đồng bộ khi |simTimeS trái − phải| ≤ 2 s; thiếu số hoặc NaN thì không', () => {
    expect(isSynced(10, 10)).toBe(true);
    expect(isSynced(10, 12)).toBe(true);
    expect(isSynced(12, 10)).toBe(true);
    expect(isSynced(10, 12.01)).toBe(false);
    expect(isSynced(10, 0)).toBe(false);
    expect(isSynced(null, 5)).toBe(false);
    expect(isSynced(5, null)).toBe(false);
    expect(isSynced(undefined, 5)).toBe(false);
    expect(isSynced(Number.NaN, 5)).toBe(false);
  });

  it('chênh lệch % chỉ được tính khi hai bên đồng bộ, ngoài ra trả null', () => {
    expect(syncedDiff(10, 12, 10, 11)).toBeCloseTo(20, 12);
    expect(syncedDiff(10, 12, 10, 12.5)).toBeNull();
    expect(syncedDiff(10, 12.5, 10, 12.5)).toBeNull(); // ngoài lệch thời gian mặc dù số KPI hợp lệ
    expect(syncedDiff(10, 12, null, 0)).toBeNull();
  });
});
