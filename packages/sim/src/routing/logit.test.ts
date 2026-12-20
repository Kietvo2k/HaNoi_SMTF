import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { logitPick, logitProbabilities } from './logit.ts';

describe('logit chọn đường (ref mục 6)', () => {
  it('khớp ví dụ [11, 13, 13], θ = 0,25', () => {
    const p = logitProbabilities([11, 13, 13], 0.25);
    expect(p[0]).toBeCloseTo(0.45186276, 8);
    expect(p[1]).toBeCloseTo(0.27406862, 8);
    expect(p[2]).toBeCloseTo(0.27406862, 8);
    expect(logitPick(p, 0.3)).toBe(0);
    expect(logitPick(p, 0.6)).toBe(1);
    expect(logitPick(p, 0.8)).toBe(2);
    expect(logitPick(p, p[0]!)).toBe(1); // đúng biên: u < cum₁ sai nên sang đường 2
  });

  it('khớp ví dụ θ = 0,05 mặc định và chi phí quy mô chuyến thật', () => {
    const a = logitProbabilities([11, 13, 13], 0.05);
    expect(a[0]).toBeCloseTo(0.35591307, 8);
    expect(a[1]).toBeCloseTo(0.32204346, 8);
    expect(a[2]).toBeCloseTo(0.32204346, 8);
    const b = logitProbabilities([300, 330, 360], 0.05);
    expect(b[0]).toBeCloseTo(0.78559703, 8);
    expect(b[1]).toBeCloseTo(0.17529039, 8);
    expect(b[2]).toBeCloseTo(0.03911257, 8);
  });

  it('ổn định số với chi phí lớn [10000, 10002, 10005], θ = 1 (không NaN)', () => {
    const p = logitProbabilities([10000, 10002, 10005], 1);
    expect(p[0]).toBeCloseTo(0.8756006, 8);
    expect(p[1]).toBeCloseTo(0.11849965, 8);
    expect(p[2]).toBeCloseTo(0.00589975, 8);
    expect(p.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)).toBe(true);
  });

  it('một đường P = [1]; θ = 0 chia đều; θ → ∞ tiến tới argmin', () => {
    expect(logitProbabilities([42], 0.05)).toEqual([1]);
    expect(logitProbabilities([10, 20, 30], 0)).toEqual([1 / 3, 1 / 3, 1 / 3]);
    const sharp = logitProbabilities([20, 10, 30], 1e6);
    expect(sharp[0]).toBe(0);
    expect(sharp[1]).toBe(1);
    expect(sharp[2]).toBe(0);
  });

  it('loại đường có chi phí vô hạn; không có đường nào trả mảng rỗng; θ âm ném lỗi', () => {
    const p = logitProbabilities([Infinity, 10, 12], 0.05);
    expect(p[0]).toBe(0);
    expect(p[1]! + p[2]!).toBeCloseTo(1, 12);
    expect(logitProbabilities([Infinity, Infinity], 0.05)).toEqual([0, 0]);
    expect(logitPick([0, 0], 0.5)).toBe(-1);
    expect(() => logitProbabilities([1, 2], -0.1)).toThrow('logit');
  });

  it('cộng hằng số rất nhỏ vào chi phí lớn gần ranh giới luỹ thừa 2 vẫn giữ P trong sai số làm tròn', () => {
    // Phản ví dụ tái hiện lỗi cũ (dung sai tuyệt đối 1e-12): hai chi phí nằm hai bên 2^29
    // nên bước ulp khác nhau (2^-23 ở trên, 2^-24 ở dưới); cộng cùng shift làm lệch khác nhau.
    const costs = [536870911.99999, 536870912.0010101];
    const theta = 2;
    const shift = -1e-6;
    const p = logitProbabilities(costs, theta);
    const q = logitProbabilities(costs.map((c) => c + shift), theta);
    let scale = Math.max(1, Math.abs(shift));
    for (const c of costs) scale = Math.max(scale, Math.abs(c), Math.abs(c + shift));
    const tol = 8 * Number.EPSILON * Math.max(1, theta) * scale;
    for (let i = 0; i < p.length; i++) {
      expect(Math.abs(q[i]! - p[i]!)).toBeLessThanOrEqual(tol);
      // Sai số này thực sự lớn hơn 1e-12: cần dung sai theo độ lớn, không phải ghim seed.
      expect(Math.abs(q[i]! - p[i]!)).toBeGreaterThan(1e-12);
    }
  });

  it('tổng P = 1; bất biến khi cộng hằng; đơn điệu theo chi phí (thuộc tính, 200 lần)', async () => {
    await fc.assert(fc.property(
      fc.array(fc.double({ min: 1, max: 1e9, noNaN: true }), { minLength: 1, maxLength: 6 }),
      fc.double({ min: 0, max: 2, noNaN: true }),
      fc.double({ min: -1e6, max: 1e6, noNaN: true }),
      (costs, theta, shift) => {
        const p = logitProbabilities(costs, theta);
        const sum = p.reduce((s, x) => s + x, 0);
        expect(Math.abs(sum - 1)).toBeLessThanOrEqual(1e-12);
        expect(p.every((x) => x >= 0 && x <= 1 && Number.isFinite(x))).toBe(true);
        const q = logitProbabilities(costs.map((c) => c + shift), theta);
        // Toán: fl(c + s) lệch (c + s) tối đa ε·|c + s|, ε = Number.EPSILON = 2⁻⁵².
        // Trừ min làm lệch số mũ logit ≤ 2·θ·ε·S với S = max(|c|, |c + s|, |s|); đạo hàm
        // xác suất logit bị chặn bởi ~2·θ·ε·S, nhân hệ số an toàn 8 (gồm cả làm tròn exp/chia).
        let scale = Math.max(1, Math.abs(shift));
        for (const c of costs) scale = Math.max(scale, Math.abs(c), Math.abs(c + shift));
        const tol = 8 * Number.EPSILON * Math.max(1, theta) * scale;
        for (let i = 0; i < p.length; i++) expect(Math.abs(q[i]! - p[i]!)).toBeLessThanOrEqual(tol);
        for (let i = 0; i < p.length; i++) {
          for (let j = 0; j < p.length; j++) if (costs[i]! < costs[j]!) expect(p[i]!).toBeGreaterThanOrEqual(p[j]! - 1e-15);
        }
        return true;
      },
    ), { numRuns: 200 });
  });

  it('quét u đều trên lưới 10⁴ điểm: tần suất khớp P trong sai số 1e-3', () => {
    const costs = [300, 330, 360];
    const p = logitProbabilities(costs, 0.05);
    const count = [0, 0, 0];
    const N = 10_000;
    for (let k = 0; k < N; k++) count[logitPick(p, (k + 0.5) / N)]!++;
    for (let i = 0; i < 3; i++) expect(Math.abs(count[i]! / N - p[i]!)).toBeLessThanOrEqual(1e-3);
  });
});
