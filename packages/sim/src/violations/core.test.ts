import * as fc from 'fast-check';
import { VEHICLE_CLASSES } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { fakePlate, looksLikeRealPlate } from './plate.ts';
import { hash01, isReckless, RECKLESS_BANNED_LEFT, RECKLESS_RED, RECKLESS_WRONG_WAY, recklessKind } from './reckless.ts';
import { detectRedLightCrossing } from './red-light.ts';

describe('xe liều', () => {
  it('tất định, p1 ≤ p2 ⇒ tập con, p = 0/1, không phụ thuộc thứ tự gọi', () => {
    const a = new Set<number>();
    for (let id = 1; id <= 300; id++) if (isReckless(7, id, 0.02)) a.add(id);
    for (const id of a) expect(isReckless(7, id, 0.1)).toBe(true);
    expect(isReckless(7, 1, 0)).toBe(false);
    expect(isReckless(7, 1, 1)).toBe(true);
    expect(hash01(7, 3, 1)).toBe(hash01(7, 3, 1));
    expect(() => isReckless(7, 1, -0.1)).toThrow();
    expect(() => isReckless(7, 1, 1.1)).toThrow();
    fc.assert(fc.property(fc.integer({ min: 0, max: 100000 }), fc.double({ min: 0, max: 1, noNaN: true }),
      fc.double({ min: 0, max: 1, noNaN: true }), (id, p1, p2) => {
        const lo = Math.min(p1, p2);
        const hi = Math.max(p1, p2);
        if (isReckless(42, id, lo)) expect(isReckless(42, id, hi)).toBe(true);
        const k = recklessKind(42, id);
        expect([RECKLESS_RED, RECKLESS_WRONG_WAY, RECKLESS_BANNED_LEFT]).toContain(k);
        return true;
      }), { numRuns: 200, seed: 31 });
  });

  it('tỉ lệ khớp p trên 20.000 id (băm tất định, nhiều seed)', () => {
    for (const seed of [1, 2, 3]) {
      for (const p of [0.02, 0.1]) {
        let n = 0;
        for (let id = 1; id <= 20000; id++) if (isReckless(seed, id, p)) n++;
        const sd = Math.sqrt((p * (1 - p)) / 20000);
        expect(Math.abs(n / 20000 - p)).toBeLessThanOrEqual(4 * sd);
      }
    }
  });
});

describe('biển số giả', () => {
  it('mẫu GIẢ-<M|O|B>-<6 số>, duy nhất theo xe, không giống biển thật; mẫu thật nhận đúng', () => {
    expect(fakePlate(123, 'motorbike')).toBe('GIẢ-M-000123');
    expect(fakePlate(7, 'car')).toBe('GIẢ-O-000007');
    expect(fakePlate(1, 'bus')).toBe('GIẢ-B-000001');
    expect(looksLikeRealPlate('29A-123.45')).toBe(true);
    expect(looksLikeRealPlate('29-B1 123.45')).toBe(true);
    expect(looksLikeRealPlate('TM 1234')).toBe(true);
    expect(looksLikeRealPlate('GIẢ-M-000123')).toBe(false);
    expect(looksLikeRealPlate('GIẢ-O-000007')).toBe(false);
    expect(() => fakePlate(-1, 'car')).toThrow();
    fc.assert(fc.property(fc.integer({ min: 0, max: 2000000 }), fc.constantFrom(...VEHICLE_CLASSES), (id, cls) => {
      const plate = fakePlate(id, cls);
      expect(looksLikeRealPlate(plate)).toBe(false);
      expect(plate).toMatch(/^GIẢ-[MOB]-\d{6,}$/);
      expect(fakePlate(id, cls)).toBe(plate);
      const other = fakePlate(id + 1, cls);
      expect(other).not.toBe(plate);
      return true;
    }), { numRuns: 200, seed: 32 });
  });
});

describe('phát hiện vượt đỏ (bảng 4.5, chỉ dựa vị trí và đèn)', () => {
  it('bảng tính tay: biên 0,5 s chặt, 0,8333/1,0 vi phạm, không phát lại khi s_prev = L', () => {
    const prev = { s: 99, t: 120 };
    expect(detectRedLightCrossing(prev, { s: 100.5, t: 120.5 }, 100, 119.5)).toMatchObject({ crossed: true, violation: true });
    expect(detectRedLightCrossing(prev, { s: 100.5, t: 120.5 }, 100, 119.5).tCross).toBeCloseTo(120.3333, 4);
    expect(detectRedLightCrossing(prev, { s: 100.5, t: 120.5 }, 100, 120).violation).toBe(false);
    expect(detectRedLightCrossing(prev, { s: 100, t: 120.5 }, 100, 120).violation).toBe(false);
    expect(detectRedLightCrossing(prev, { s: 100, t: 120.5 }, 100, 119.5).violation).toBe(true);
    expect(detectRedLightCrossing({ s: 100, t: 120 }, { s: 100.6, t: 120.5 }, 100, 119.5)).toMatchObject({ crossed: false, violation: false });
  });

  it('thuộc tính P-VI-5: redSince = null không vi phạm; tuổi đỏ ≤ 0,5 không bao giờ vi phạm', () => {
    fc.assert(fc.property(
      fc.double({ min: 0, max: 99.9, noNaN: true }), fc.double({ min: 0.01, max: 5, noNaN: true }),
      fc.double({ min: 0.5, max: 0.6, noNaN: true }), fc.double({ min: 0, max: 0.5, noNaN: true }), fc.double({ min: 0, max: 100, noNaN: true }),
      (sPrev, extra, dt, age, t0) => {
        const L = 100;
        const sNow = L + extra;
        const r = detectRedLightCrossing({ s: sPrev, t: t0 }, { s: sNow, t: t0 + dt }, L, null);
        expect(r.violation).toBe(false);
        const r2 = detectRedLightCrossing({ s: sPrev, t: t0 }, { s: sNow, t: t0 + dt }, L, r.tCross - age);
        expect(r2.crossed).toBe(true);
        expect(r2.violation).toBe(false);
        return true;
      }), { numRuns: 200, seed: 33 });
    expect(() => detectRedLightCrossing({ s: 1, t: 1 }, { s: 2, t: 1 }, 100, 0)).toThrow();
    expect(() => detectRedLightCrossing({ s: 1, t: 1 }, { s: 2, t: 2 }, 0, 0)).toThrow();
  });
});
