import { VEHICLE_CLASSES } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { allocSlot, createStore, freeSlot } from '../vehicles/store.ts';
import { fnv1a32, hashFloat64 } from './hash.ts';
import { CLASS_PARAMS, CLS_BUS, CLS_CAR, CLS_MOTORBIKE, DT, YELLOW_S, ALL_RED_S } from './params.ts';
import { createRng, rngExp, rngInt, rngNext } from './rng.ts';

describe('rng mulberry32', () => {
  it('khớp giá trị vàng tính trước', () => {
    const r = createRng(1);
    expect([rngNext(r), rngNext(r), rngNext(r)]).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
    expect(r.s).toBe(1199730144);
    expect(rngNext(createRng(42))).toBe(0.6011037519201636);
  });

  it('cùng seed cùng dãy, khác seed khác dãy', () => {
    const a = createRng(7);
    const b = createRng(7);
    const c = createRng(8);
    const xs = Array.from({ length: 100 }, () => rngNext(a));
    expect(Array.from({ length: 100 }, () => rngNext(b))).toEqual(xs);
    expect(Array.from({ length: 100 }, () => rngNext(c))).not.toEqual(xs);
  });

  it('giá trị trong [0, 1), trung bình ≈ 0,5; rngInt trong [0, n)', () => {
    const r = createRng(3);
    let sum = 0;
    for (let i = 0; i < 20_000; i++) {
      const u = rngNext(r);
      expect(u >= 0 && u < 1).toBe(true);
      sum += u;
    }
    expect(sum / 20_000).toBeCloseTo(0.5, 1);
    for (let i = 0; i < 1000; i++) {
      const k = rngInt(r, 3);
      expect([0, 1, 2]).toContain(k);
    }
  });

  it('rngExp có trung bình 1/cường độ', () => {
    const r = createRng(5);
    let sum = 0;
    for (let i = 0; i < 20_000; i++) sum += rngExp(r, 2);
    expect(sum / 20_000).toBeCloseTo(0.5, 1);
  });

  it('từ chối seed và tham số sai', () => {
    expect(() => createRng(-1)).toThrow('Seed không hợp lệ');
    expect(() => createRng(1.5)).toThrow('Seed không hợp lệ');
    expect(() => rngInt(createRng(1), 0)).toThrow('rngInt');
    expect(() => rngExp(createRng(1), 0)).toThrow('rngExp');
  });
});

describe('FNV-1a', () => {
  it('khớp vector chuẩn', () => {
    const enc = new TextEncoder();
    expect(fnv1a32(enc.encode(''))).toBe(0x811c9dc5);
    expect(fnv1a32(enc.encode('a'))).toBe(0xe40c292c);
    expect(fnv1a32(enc.encode('foobar'))).toBe(0xbf9cf968);
  });

  it('băm Float64Array ra 8 ký tự hex, phân biệt -0 và 0', () => {
    expect(hashFloat64(new Float64Array([1.5, -2]))).toBe('1acec100');
    expect(hashFloat64(new Float64Array([0]))).toBe('9be17165');
    expect(hashFloat64(new Float64Array([-0]))).toBe('1be23ae5');
  });
});

describe('tham số', () => {
  it('DT = 0,5 s; mã loại xe khớp hợp đồng ảnh chụp', () => {
    expect(DT).toBe(0.5);
    expect(VEHICLE_CLASSES[CLS_MOTORBIKE]).toBe('motorbike');
    expect(VEHICLE_CLASSES[CLS_CAR]).toBe('car');
    expect(VEHICLE_CLASSES[CLS_BUS]).toBe('bus');
    expect(CLASS_PARAMS).toHaveLength(3);
  });

  it('xe máy ngắn hơn, sát hơn, chỉ chiếm nửa làn; vàng + đỏ toàn phần = 4 s', () => {
    const [mb, car, bus] = CLASS_PARAMS;
    expect(mb!.lengthM + mb!.s0).toBeLessThan((car!.lengthM + car!.s0) / 2);
    expect(mb!.fullWidth).toBe(false);
    expect(car!.fullWidth && bus!.fullWidth).toBe(true);
    expect(YELLOW_S + ALL_RED_S).toBe(4);
  });
});

describe('kho xe', () => {
  it('cấp slot nhỏ nhất trước, dùng lại slot vừa trả', () => {
    const s = createStore(4);
    expect([allocSlot(s), allocSlot(s), allocSlot(s)]).toEqual([0, 1, 2]);
    freeSlot(s, 1);
    expect(s.count).toBe(2);
    expect(allocSlot(s)).toBe(1);
  });

  it('tự nhân đôi khi đầy, giữ nguyên dữ liệu cũ', () => {
    const s = createStore(2);
    const a = allocSlot(s);
    s.pos[a] = 12.5;
    s.sub[a] = -1;
    allocSlot(s);
    expect(allocSlot(s)).toBe(2);
    expect(s.cap).toBe(4);
    expect(s.pos[a]).toBe(12.5);
    expect(s.sub[a]).toBe(-1);
    expect(s.lastLc[3]).toBe(-Infinity);
    expect(allocSlot(s)).toBe(3);
  });

  it('trả slot không có xe thì ném lỗi', () => {
    expect(() => freeSlot(createStore(2), 0)).toThrow('Slot 0 không có xe');
  });
});
