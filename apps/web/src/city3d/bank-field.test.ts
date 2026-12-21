import { describe, expect, it } from 'vitest';
import type { CityPoly } from './city-types.ts';
import { buildBankField, sampleBankField } from './bank-field.ts';

const rect = (x0: number, y0: number, x1: number, y1: number): number[] => [x0, y0, x1, y0, x1, y1, x0, y1];
const lake: CityPoly[] = [{ i: 1, k: 'lake', p: [rect(0, 0, 400, 200)] }];
const box = { x0: -50, y0: -50, x1: 450, y1: 250 };

describe('trường khoảng cách trong nước tới bờ (tô cát mép bờ)', () => {
  const f = buildBankField(lake, box, 8);
  it('giữa hồ xa bờ, sát bờ gần 0 hơn, ngoài hồ bằng 0', () => {
    const center = sampleBankField(f, 200, 100);
    const edge = sampleBankField(f, 6, 100);
    expect(center).toBeGreaterThan(60);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(center * 0.5);
    expect(sampleBankField(f, -20, 100)).toBe(0);
    expect(sampleBankField(f, 500, 100)).toBe(0);
  });
  it('hồ có đảo: vùng đảo (lỗ) không tính là nước và làm bờ cho nước quanh đảo', () => {
    const ring: CityPoly[] = [{ i: 2, k: 'lake', p: [rect(0, 0, 400, 200), rect(180, 80, 220, 120)] }];
    const g = buildBankField(ring, box, 8);
    expect(sampleBankField(g, 200, 100)).toBe(0); // trong đảo
    expect(sampleBankField(g, 170, 100)).toBeGreaterThan(0);
    expect(sampleBankField(g, 170, 100)).toBeLessThan(sampleBankField(g, 20, 100));
  });
  it('tất định và kẹp giá trị vào Uint8', () => {
    const a = buildBankField(lake, box, 8);
    const b = buildBankField(lake, box, 8);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(a.data.every((v) => v >= 0 && v <= 255)).toBe(true);
  });
});
