import { describe, expect, it } from 'vitest';
import { bankStyle, waterEnvFactor, waterSunFactor } from './water-look.ts';

describe('mép bờ theo loại nước', () => {
  it('hồ: kè đá hẹp 1–1,5 m, không cát', () => {
    const s = bankStyle('lake');
    expect(s.sand).toBe(0);
    expect(s.kerbWidthM).toBeGreaterThanOrEqual(1);
    expect(s.kerbWidthM).toBeLessThanOrEqual(1.5);
    expect(s.darken).toBeGreaterThan(0.1);
  });
  it('sông giữ chuyển cát phù sa', () => {
    const s = bankStyle('river');
    expect(s.sand).toBeGreaterThanOrEqual(0.8);
    expect(s.widthM).toBeGreaterThan(8);
    expect(s.kerbWidthM).toBe(0);
  });
});

describe('ánh nắng/trăng lên mặt nước theo thời điểm', () => {
  it('ngày > giờ vàng > đêm ≈ 0', () => {
    const d = waterSunFactor('ngay');
    const g = waterSunFactor('gio-vang');
    const n = waterSunFactor('dem');
    expect(d).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(n * 5);
    expect(n).toBeLessThan(0.05);
    expect(n).toBeGreaterThanOrEqual(0);
  });
  it('phản xạ môi trường (có đĩa trăng) trên nước giảm mạnh về đêm', () => {
    expect(waterEnvFactor('ngay')).toBe(1);
    expect(waterEnvFactor('gio-vang')).toBe(1);
    expect(waterEnvFactor('dem')).toBeLessThan(0.2);
    expect(waterEnvFactor('dem')).toBeGreaterThan(0);
  });
});
