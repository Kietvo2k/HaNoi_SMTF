import { describe, expect, it } from 'vitest';
import { bearingDeg, haversineM, turnOf } from './geo.ts';

describe('haversineM', () => {
  it('1 độ vĩ ≈ 111,2 km', () => {
    expect(haversineM([105.85, 21], [105.85, 22])).toBeCloseTo(111_195, -1);
  });
  it('hai điểm trùng nhau thì 0', () => {
    expect(haversineM([105.85, 21.03], [105.85, 21.03])).toBe(0);
  });
});

describe('bearingDeg', () => {
  it('Bắc 0, Đông 90, Nam 180, Tây 270', () => {
    expect(bearingDeg([105.85, 21.03], [105.85, 21.04])).toBeCloseTo(0, 5);
    expect(bearingDeg([105.85, 21.03], [105.86, 21.03])).toBeCloseTo(90, 1);
    expect(bearingDeg([105.85, 21.03], [105.85, 21.02])).toBeCloseTo(180, 5);
    expect(bearingDeg([105.85, 21.03], [105.84, 21.03])).toBeCloseTo(270, 1);
  });
});

describe('turnOf', () => {
  it('phân loại theo góc lệch, dương là rẽ phải', () => {
    expect(turnOf(0, 0)).toBe('straight');
    expect(turnOf(0, 30)).toBe('straight');
    expect(turnOf(0, 90)).toBe('right');
    expect(turnOf(0, 270)).toBe('left');
    expect(turnOf(90, 0)).toBe('left');
    expect(turnOf(350, 10)).toBe('straight');
    expect(turnOf(0, 180)).toBe('uturn');
    expect(turnOf(0, 160)).toBe('uturn');
  });
});
