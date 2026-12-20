import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CLASS_PARAMS, CLS_CAR, CLS_MOTORBIKE, DT } from '../engine/params.ts';
import { ballisticSpeed, ballisticTravel, idmAccel } from './idm.ts';
import { chooseSlot, nearestAhead, nearestBehind, overlaps, slotGaps, type LaneArrays } from './motorbike.ts';

const car = CLASS_PARAMS[CLS_CAR]!;
const mb = CLASS_PARAMS[CLS_MOTORBIKE]!;

describe('IDM', () => {
  it('đường trống: xuất phát với gia tốc a, đạt v0 thì gia tốc 0', () => {
    expect(idmAccel(car, 0, 10, Infinity, 0)).toBe(car.accel);
    expect(idmAccel(car, 10, 10, Infinity, 0)).toBeCloseTo(0, 12);
  });

  it('đứng yên, khoảng cách đúng s0 thì cân bằng; gần hơn thì lùi lực (âm)', () => {
    expect(idmAccel(car, 0, 10, car.s0, 0)).toBeCloseTo(0, 12);
    expect(idmAccel(car, 0, 10, car.s0 / 2, 0)).toBeLessThan(0);
  });

  it('khớp tính tay: v = 10, v0 = 15, gap = 30, dv = 5', () => {
    // sSao = 2 + 10·1,4 + 10·5/(2·√(1,2·2)) = 16 + 16,1374…; a = 1,2·(1 − (10/15)⁴ − (sSao/30)²)
    const sStar = 2 + 14 + 50 / (2 * Math.sqrt(2.4));
    const expected = 1.2 * (1 - (10 / 15) ** 4 - (sStar / 30) ** 2);
    expect(idmAccel(car, 10, 15, 30, 5)).toBeCloseTo(expected, 12);
  });

  it('gia tốc không nhỏ hơn -9 m/s²', () => {
    expect(idmAccel(car, 20, 20, 0.01, 20)).toBe(-9);
  });

  it('cập nhật đạn đạo: không lùi, dừng giữa bước thì chỉ đi tới chỗ dừng', () => {
    expect(ballisticSpeed(1, -4, DT)).toBe(0);
    expect(ballisticTravel(1, -4, DT)).toBeCloseTo(0.125, 12);
    expect(ballisticTravel(10, 1, DT)).toBeCloseTo(5.125, 12);
  });

  it('ô tô 15 m/s tiến tới vật cản đứng yên cách 120 m: dừng trước vật cản, không bao giờ chạm', () => {
    let x = 0;
    let v = 15;
    let minGap = Infinity;
    for (let k = 0; k < 400; k++) {
      const gap = 120 - x;
      const a = idmAccel(car, v, 15, gap, v);
      x += ballisticTravel(v, a, DT);
      v = ballisticSpeed(v, a, DT);
      minGap = Math.min(minGap, 120 - x);
    }
    expect(v).toBeLessThan(0.01);
    expect(minGap).toBeGreaterThan(0.5);
    expect(120 - x).toBeLessThan(car.s0 + 1);
  });
});

function lane(rows: Array<[pos: number, cls: number, sub: number]>): { a: LaneArrays; members: number[] } {
  return {
    a: {
      pos: Float64Array.from(rows, (r) => r[0]),
      cls: Uint8Array.from(rows, (r) => r[1]),
      sub: Int8Array.from(rows, (r) => r[2]),
    },
    members: rows.map((_, i) => i),
  };
}

describe('chiếm chỗ ngang và khoảng trống', () => {
  it('ô tô chồng ngang mọi xe; hai xe máy chỉ chồng khi cùng nửa làn', () => {
    expect(overlaps(-1, 0)).toBe(true);
    expect(overlaps(1, -1)).toBe(true);
    expect(overlaps(0, 0)).toBe(true);
    expect(overlaps(0, 1)).toBe(false);
  });

  // slot 0: ô tô ở 30 m; slot 1: xe máy nửa 0 ở 20 m; slot 2: xe máy nửa 1 ở 12 m.
  const { a, members } = lane([[30, CLS_CAR, -1], [20, CLS_MOTORBIKE, 0], [12, CLS_MOTORBIKE, 1]]);

  it('xe trước gần nhất theo nửa làn', () => {
    expect(nearestAhead(a, members, -1, 10, 0)).toBe(1);
    expect(nearestAhead(a, members, -1, 10, 1)).toBe(2);
    expect(nearestAhead(a, members, -1, 10, -1)).toBe(2);
    expect(nearestAhead(a, members, -1, 25, 1)).toBe(0);
    expect(nearestAhead(a, members, -1, 31, 0)).toBe(-1);
  });

  it('xe sau gần nhất theo nửa làn', () => {
    expect(nearestBehind(a, members, -1, 25, 1)).toBe(2);
    expect(nearestBehind(a, members, -1, 25, -1)).toBe(1);
    expect(nearestBehind(a, members, -1, 5, 0)).toBe(-1);
  });

  it('slotGaps tính theo đuôi xe trước và đầu xe sau', () => {
    const g = slotGaps(a, members, -1, 16, mb.lengthM, 0);
    expect(g.ahead).toBeCloseTo(20 - 1.9 - 16, 12);
    expect(g.behind).toBe(Infinity);
    const h = slotGaps(a, members, -1, 16, mb.lengthM, 1);
    expect(h.ahead).toBeCloseTo(30 - 4.5 - 16, 12);
    expect(h.behind).toBeCloseTo(16 - 1.9 - 12, 12);
  });
});

describe('khe chen (chooseSlot)', () => {
  const cur = { lane: 0, sub: 0, gapAhead: 1, gapBehind: 5 };

  it('chọn chỗ trống phía trước lớn nhất khi lợi đủ minGain và đủ an toàn', () => {
    const opts = [
      { lane: 0, sub: 1, gapAhead: 6, gapBehind: 3 },
      { lane: 1, sub: 0, gapAhead: 9, gapBehind: 0.5 },
      { lane: 1, sub: 1, gapAhead: 8, gapBehind: 2 },
    ];
    expect(chooseSlot(cur, opts, mb.s0, 2)).toBe(opts[2]);
  });

  it('không đổi khi lợi chưa đủ hoặc phía sau quá sát', () => {
    expect(chooseSlot(cur, [{ lane: 0, sub: 1, gapAhead: 2.5, gapBehind: 9 }], mb.s0, 2)).toBe(cur);
    expect(chooseSlot(cur, [{ lane: 0, sub: 1, gapAhead: 50, gapBehind: 0.2 }], mb.s0, 2)).toBe(cur);
  });

  it('hoà thì giữ lựa chọn đứng trước (xác định)', () => {
    const opts = [{ lane: 0, sub: 1, gapAhead: 7, gapBehind: 3 }, { lane: 1, sub: 0, gapAhead: 7, gapBehind: 3 }];
    expect(chooseSlot(cur, opts, mb.s0, 2)).toBe(opts[0]);
  });

  it('kết quả luôn là chỗ hiện tại hoặc một chỗ an toàn tốt hơn (kiểm theo thuộc tính)', () => {
    const opt = fc.record({
      lane: fc.integer({ min: 0, max: 2 }), sub: fc.integer({ min: 0, max: 1 }),
      gapAhead: fc.double({ min: -5, max: 60, noNaN: true }), gapBehind: fc.double({ min: -5, max: 60, noNaN: true }),
    });
    fc.assert(fc.property(opt, fc.array(opt, { maxLength: 6 }), (c, opts) => {
      const r = chooseSlot(c, opts, mb.s0, 2);
      return r === c || (r.gapAhead >= c.gapAhead + 2 && r.gapAhead >= mb.s0 && r.gapBehind >= mb.s0);
    }));
  });
});
