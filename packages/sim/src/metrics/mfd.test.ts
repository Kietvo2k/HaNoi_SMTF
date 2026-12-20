import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import mfdJson from '../../../../data/hoan-kiem/mfd.json' with { type: 'json' };
import {
  bootstrapKcBySeed, estimateKc, estimateKcByBinMean, regionCapacity, regionDensity, regionFlow,
  type MfdSample, type RegionEdge,
} from './mfd.ts';

const edge = (id: string, lengthKm: number, lanes: number, open = true): RegionEdge => ({ id, lengthKm, lanes, open });
const near = (a: number, b: number, rel = 1e-9): boolean => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b));

describe('MFD vùng: dung tích, mật độ, lưu lượng', () => {
  const edges = [edge('A', 0.2, 2), edge('B', 0.3, 1), edge('C', 0.5, 3)];

  it('ví dụ 1.A tính tay: A = 2,2; k = 23/2,2; q = 520/2,2', () => {
    expect(regionCapacity(edges)).toBeCloseTo(2.2, 12);
    const pcu = new Map([['A', 5], ['B', 6], ['C', 12]]);
    const v = new Map([['A', 20], ['B', 10], ['C', 30]]);
    expect(regionDensity(pcu, edges)).toBeCloseTo(23 / 2.2, 12);
    const q = regionFlow(pcu, v, edges);
    expect(q).toBeCloseTo(520 / 2.2, 12);
    const k = regionDensity(pcu, edges);
    const vBar = 520 / 23;
    expect(k * vBar).toBeCloseTo(q, 10);
  });

  it('biên: vùng rỗng hoặc dung tích ≤ 0 ném lỗi cấu hình; cạnh làn/chiều dài ≤ 0 ném lỗi', () => {
    expect(() => regionCapacity([])).toThrow();
    expect(() => regionCapacity([edge('A', 0, 2)])).toThrow();
    expect(() => regionCapacity([edge('A', 0.2, 0)])).toThrow();
    expect(() => regionCapacity([edge('A', 0.2, 2, false)])).toThrow();
    expect(() => regionDensity(new Map(), [edge('A', -1, 1)])).toThrow();
  });

  it('không xe ⇒ k = 0, q = 0; cạnh đóng bị loại khỏi cả tử và mẫu', () => {
    expect(regionDensity(new Map(), edges)).toBe(0);
    expect(regionFlow(new Map(), new Map(), edges)).toBe(0);
    const withClosed = [...edges, edge('D', 1, 2, false)];
    const pcu = new Map([['A', 5], ['B', 6], ['C', 12], ['D', 100]]);
    const v = new Map([['A', 20], ['B', 10], ['C', 30], ['D', 99]]);
    expect(regionCapacity(withClosed)).toBeCloseTo(2.2, 12);
    expect(regionDensity(pcu, withClosed)).toBeCloseTo(23 / 2.2, 12);
    expect(regionFlow(pcu, v, withClosed)).toBeCloseTo(520 / 2.2, 12);
  });

  it('PCU hoặc tốc độ âm/không hữu hạn bị từ chối', () => {
    expect(() => regionDensity(new Map([['A', -1]]), edges)).toThrow();
    expect(() => regionDensity(new Map([['A', Number.NaN]]), edges)).toThrow();
    expect(() => regionFlow(new Map(), new Map([['A', -2]]), edges)).toThrow();
  });

  it('thuộc tính: bằng tính vét cạn; hoán vị không đổi; tuyến tính; vật lý; cạnh đóng', () => {
    const arb = fc.array(fc.record({
      L: fc.double({ min: 0.01, max: 2, noNaN: true }),
      n: fc.integer({ min: 1, max: 4 }),
      P: fc.double({ min: 0, max: 60, noNaN: true }),
      v: fc.double({ min: 0, max: 80, noNaN: true }),
    }), { minLength: 1, maxLength: 8 });
    fc.assert(fc.property(arb, (rows) => {
      const es = rows.map((r, i) => edge(`e${i}`, r.L, r.n));
      const A = rows.reduce((s, r) => s + r.L * r.n, 0);
      const S = rows.reduce((s, r) => s + r.P, 0);
      const pcu = new Map(rows.map((r, i) => [`e${i}`, r.P]));
      const vel = new Map(rows.map((r, i) => [`e${i}`, r.v]));
      const k = regionDensity(pcu, es);
      const q = regionFlow(pcu, vel, es);
      expect(near(k, S / A)).toBe(true);
      expect(near(q, rows.reduce((s, r) => s + r.P * r.v, 0) / A)).toBe(true);
      expect(near(regionDensity(pcu, [...es].reverse()), k)).toBe(true);
      const closed = [...es, edge('x', 1, 2, false)];
      expect(near(regionDensity(new Map([...pcu, ['x', 40]]), closed), k)).toBe(true);
      const c = 2.5;
      expect(near(regionDensity(new Map([...pcu].map(([id, p]) => [id, p * c])), es), k * c)).toBe(true);
      expect(near(regionDensity(pcu, es.map((e) => ({ ...e, lengthKm: e.lengthKm * c }))), k / c)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(regionFlow(new Map(), vel, es)).toBe(0);
      return true;
    }), { numRuns: 200, seed: 20261221 });
  });
});

describe('ước lượng k_c từ dữ liệu benchmark', () => {
  it('ví dụ 1.B: làm mượt đổi đỉnh nhiễu k=8 thành k_c=10', () => {
    const qs = [90, 170, 240, 330, 260, 285, 280, 220, 150, 90];
    const samples: MfdSample[] = [];
    qs.forEach((q, j) => {
      const k = 2 * j + 1; // tâm ô (j+0,5)·2 = 2j+1
      for (let r = 0; r < 20; r++) samples.push({ k, q });
    });
    const res = estimateKc(samples);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Ref ví dụ 1.B ghi tâm ô 2,4,…,20 (lệch một ô so với công thức (j+0,5)b của chính ref);
    // ở đây dùng đúng công thức (j+0,5)b nên tâm ô là 1,3,…,19 và k_c = 9 (cùng ô thứ 5).
    expect(res.kc).toBeCloseTo(9, 9);
    expect(res.qMax).toBeCloseTo(291.667, 3);
    expect(res.bins).toHaveLength(10);
    expect(res.bins[4]!.q).toBeCloseTo(291.667, 3);
  });

  it('ví dụ 1.C: đỉnh ở ô cuối ⇒ NO_PEAK; chỉ 4 ô hợp lệ ⇒ INSUFFICIENT_DATA', () => {
    const mk = (qs: number[]): MfdSample[] => qs.flatMap((q, j) => Array.from({ length: 20 }, () => ({ k: 2 * j + 1, q })));
    expect(estimateKc(mk([90, 170, 240, 290, 330]))).toEqual({ ok: false, error: 'NO_PEAK' });
    expect(estimateKc(mk([90, 170, 240, 290]))).toEqual({ ok: false, error: 'INSUFFICIENT_DATA' });
    expect(estimateKc([])).toEqual({ ok: false, error: 'INSUFFICIENT_DATA' });
  });

  it('bỏ ô dưới minPerBin mẫu; đỉnh hoà chọn k nhỏ hơn; mẫu sai bị từ chối', () => {
    const qs = [100, 300, 300, 100, 100, 100, 100]; // hai ô đỉnh hoà sau làm mượt ⇒ chọn tâm nhỏ hơn
    const s: MfdSample[] = qs.flatMap((q, j) => Array.from({ length: 20 }, () => ({ k: 2 * j + 1, q })));
    s.push({ k: 0.1, q: 9999 });
    const res = estimateKc(s);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.kc).toBeCloseTo(2 * 1 + 1, 9);
    expect(() => estimateKc([{ k: -1, q: 1 }])).toThrow();
    expect(() => estimateKc([{ k: 1, q: Number.NaN }])).toThrow();
  });

  it('thuộc tính P-KC: khôi phục đỉnh; hoán vị; từ chối; vị trí đỉnh trong lòng dải', () => {
    const arbKc = fc.double({ min: 12, max: 40, noNaN: true });
    fc.assert(fc.property(arbKc, fc.integer({ min: 1, max: 50 }), fc.integer({ min: 0, max: 1000 }), (kc, salt, seed0) => {
      let x = seed0 + salt * 7919;
      const noise = (): number => { x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return ((x / 4294967296) * 2 - 1) * 0.03; };
      const samples: MfdSample[] = [];
      const b = 2;
      const bins = Math.ceil((2.4 * kc) / b) + 2;
      for (let j = 0; j < bins; j++) {
        const k = (j + 0.5) * b;
        const q = 12 * k * (1 - k / (2 * kc));
        for (let r = 0; r < 20; r++) samples.push({ k, q: Math.max(0, q) * (1 + noise()) });
      }
      const res = estimateKc(samples, { binWidth: b });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(Math.abs(res.kc - kc)).toBeLessThanOrEqual(2 * b);
      const rev = estimateKc([...samples].reverse(), { binWidth: b });
      expect(rev).toEqual(res);
      expect(res.kc).toBeGreaterThanOrEqual(res.bins[0]!.center + b - 1e-9);
      expect(res.kc).toBeLessThanOrEqual(res.bins[res.bins.length - 1]!.center - b + 1e-9);
      return true;
    }), { numRuns: 200, seed: 11 });
    const lowPeak: MfdSample[] = [];
    for (let j = 0; j < 8; j++) for (let r = 0; r < 20; r++) lowPeak.push({ k: 2 * j + 1, q: 100 + 10 * j });
    expect(estimateKc(lowPeak)).toEqual({ ok: false, error: 'NO_PEAK' });
    const sparse: MfdSample[] = Array.from({ length: 19 }, (_, i) => ({ k: 1 + (i % 5) * 2, q: 100 }));
    expect(estimateKc(sparse)).toEqual({ ok: false, error: 'INSUFFICIENT_DATA' });
  });
});

describe('ước lượng k_c theo ô q trung bình (vòng B)', () => {
  it('ô rộng 1: tâm ô, q trung bình, số mẫu; lọc dưới minPerBin; hoà chọn tâm nhỏ hơn', () => {
    const samples: MfdSample[] = [];
    // Ba ô hợp lệ tâm 5,5 / 6,5 / 7,5; ô 4,5 chỉ có 2 mẫu bị loại.
    for (let r = 0; r < 5; r++) samples.push({ k: 5, q: 10 + r }); // mean 12
    for (let r = 0; r < 5; r++) samples.push({ k: 6, q: 20 + r }); // mean 22 (đỉnh)
    for (let r = 0; r < 5; r++) samples.push({ k: 7, q: 14 + r }); // mean 16
    samples.push({ k: 4, q: 999 }, { k: 4.2, q: 999 });
    const res = estimateKcByBinMean(samples, { binWidth: 1, minPerBin: 5 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.bins).toEqual([
      { center: 5.5, qMean: 12, samples: 5 }, { center: 6.5, qMean: 22, samples: 5 }, { center: 7.5, qMean: 16, samples: 5 },
    ]);
    expect(res.kc).toBe(6.5);
    expect(res.qMax).toBe(22);
    const tie: MfdSample[] = [];
    for (let r = 0; r < 5; r++) tie.push({ k: 5, q: 20 }, { k: 6, q: 20 });
    expect(estimateKcByBinMean(tie)).toMatchObject({ ok: true, kc: 5.5, qMax: 20 });
    expect(estimateKcByBinMean([{ k: 1, q: 1 }], { minPerBin: 5 })).toEqual({ ok: false, error: 'INSUFFICIENT_DATA' });
    expect(estimateKcByBinMean([])).toEqual({ ok: false, error: 'INSUFFICIENT_DATA' });
    expect(() => estimateKcByBinMean([{ k: -1, q: 1 }])).toThrow();
    expect(() => estimateKcByBinMean([{ k: 1, q: Number.NaN }])).toThrow();
    expect(() => estimateKcByBinMean([], { binWidth: 0 })).toThrow();
    expect(() => estimateKcByBinMean([], { minPerBin: 0 })).toThrow();
  });

  it('bootstrap theo seed: tất định, ≥ 200 lần lấy lại, KTC 95% có thứ tự', () => {
    const groups = [1, 2, 3, 4, 5].map((seed) => {
      const samples: MfdSample[] = [];
      for (let j = 0; j < 12; j++) {
        // Đỉnh lệch nhẹ theo seed quanh k ~ 10
        const c = 9.5 + (seed % 3) * 0.5 + j * 1;
        const q = Math.max(0, 100 - Math.abs(c - (10.5 + (seed % 2) * 0.5)) ** 2 * 3);
        for (let r = 0; r < 5; r++) samples.push({ k: c - 0.5, q });
      }
      return { seed, samples };
    });
    const a = bootstrapKcBySeed(groups, { binWidth: 1, minPerBin: 5, resamples: 200, seed: 20261221 });
    const b = bootstrapKcBySeed(groups, { binWidth: 1, minPerBin: 5, resamples: 200, seed: 20261221 });
    expect(a).toEqual(b);
    expect(a.resamples).toBe(200);
    expect(a.used).toBeGreaterThan(0);
    expect(a.used).toBeLessThanOrEqual(200);
    expect(a.ci95).not.toBeNull();
    expect(a.ci95![0]).toBeLessThanOrEqual(a.ci95![1]);
    expect(() => bootstrapKcBySeed(groups, { resamples: 199 })).toThrow();
    expect(() => bootstrapKcBySeed([], {})).toThrow();
  });
});

describe('mfd.json sau hiệu chuẩn vòng B', () => {
  interface Bin { k: number; q: number; samples: number }
  const mfd = mfdJson as unknown as {
    kc: number; qMax: number; bins: Bin[]; kcCi95: [number, number]; method: string;
    fallingBranchObserved: boolean; fallingBranchNote: string; binWidth: number; minPerBin: number;
    bootstrap: { resamples: number; used: number; seed: number; method: string };
  };

  it('có đủ phương pháp, bins (k, q TB, số mẫu), k_c, KTC bootstrap, qMax; đỉnh là cực đại thật', () => {
    expect(mfd.method.length).toBeGreaterThan(20);
    expect(mfd.method).toContain('30 s');
    expect(mfd.binWidth).toBe(1);
    expect(mfd.minPerBin).toBe(5);
    expect(mfd.bins.length).toBeGreaterThanOrEqual(3);
    expect(mfd.bootstrap.resamples).toBeGreaterThanOrEqual(200);
    expect(mfd.bootstrap.used).toBeGreaterThan(0);
    expect(mfd.bootstrap.method).toBe('seed');
    expect(mfd.kcCi95[0]).toBeLessThanOrEqual(mfd.kcCi95[1]);
    for (const b of mfd.bins) {
      expect(b.samples).toBeGreaterThanOrEqual(mfd.minPerBin);
      expect(Number.isFinite(b.k)).toBe(true);
      expect(Number.isFinite(b.q)).toBe(true);
      expect(b.q).toBeGreaterThanOrEqual(0);
    }
    const sorted = [...mfd.bins].sort((a, b) => a.k - b.k);
    expect(mfd.bins.map((b) => b.k)).toEqual(sorted.map((b) => b.k));
    const peak = mfd.bins.find((b) => Math.abs(b.k - mfd.kc) < 1e-9);
    expect(peak, `không có ô k_c=${mfd.kc}`).toBeDefined();
    const maxQ = Math.max(...mfd.bins.map((b) => b.q));
    expect(peak!.q).toBeCloseTo(mfd.qMax, 9);
    expect(peak!.q).toBeGreaterThanOrEqual(maxQ - 1e-9);
    for (const b of mfd.bins) {
      if (Math.abs(b.k - mfd.kc) < 1e-9) continue;
      expect(b.q).toBeLessThanOrEqual(mfd.qMax + 1e-9);
    }
    const neighbors = mfd.bins.filter((b) => Math.abs(Math.abs(b.k - mfd.kc) - mfd.binWidth) < 1e-9);
    expect(neighbors.length).toBeGreaterThan(0);
    for (const n of neighbors) expect(peak!.q).toBeGreaterThanOrEqual(n.q - 1e-9);
    const higherLower = mfd.bins.filter((b) => b.k > mfd.kc && b.q < mfd.qMax - 1e-9);
    if (higherLower.length > 0) {
      expect(mfd.fallingBranchObserved).toBe(true);
      expect(mfd.fallingBranchNote).not.toContain('chưa quan sát được nhánh giảm');
    } else {
      expect(mfd.fallingBranchObserved).toBe(false);
      expect(mfd.fallingBranchNote).toBe('chưa quan sát được nhánh giảm');
    }
  });
});
