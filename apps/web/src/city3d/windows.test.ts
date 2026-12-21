import { describe, expect, it } from 'vitest';
import { hash21, litFraction, WINDOW_DIST, WINDOW_FOOTPRINT, windowFilter, windowLit, windowTone } from './windows.ts';

// Cùng công thức hash với shader (hash21 GLSL) để kiểm phân bố tất định.
describe('cửa sổ sáng ban đêm', () => {
  it('tỉ lệ sáng mỗi toà nằm trong 35–55%, tất định theo hạt giống toà', () => {
    for (const seed of [0.05, 0.2, 0.4, 0.55, 0.7, 0.9]) {
      const frac = litFraction(seed);
      expect(frac).toBeGreaterThanOrEqual(0.35);
      expect(frac).toBeLessThanOrEqual(0.55);
      let lit = 0;
      const N = 160;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (windowLit(x, y, seed)) lit++;
      const ratio = lit / (N * N);
      expect(ratio).toBeGreaterThanOrEqual(0.335);
      expect(ratio).toBeLessThanOrEqual(0.565);
      // gọi lại cùng toạ độ cho cùng kết quả
      expect(windowLit(3, 7, seed)).toBe(windowLit(3, 7, seed));
    }
  });
  it('có cả cửa ấm và lạnh khác nhau, tất định theo ô', () => {
    const counts = { warm: 0, neutral: 0, cool: 0 };
    const N = 80;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) counts[windowTone(x, y)]++;
    const total = N * N;
    expect(counts.warm / total).toBeGreaterThan(0.35);
    expect(counts.cool / total).toBeGreaterThan(0.05);
    expect(counts.neutral).toBeGreaterThan(0);
    expect(windowTone(4, 9)).toBe(windowTone(4, 9));
    expect(hash21(3, 7)).toBe(hash21(3, 7));
  });
  it('giảm tần số ở xa: gần giữ tần số từng ô, xa trộn về trung bình (hết moiré)', () => {
    expect(WINDOW_DIST.coarseStart).toBeLessThan(WINDOW_DIST.coarseEnd);
    expect(WINDOW_DIST.flatStart).toBeLessThan(WINDOW_DIST.flatEnd);
    expect(WINDOW_DIST.coarseEnd).toBeLessThanOrEqual(WINDOW_DIST.flatEnd);
  });
  it('lọc theo bề rộng ô/px: gần và vuông góc giữ từng ô, ở xa hoặc góc nghiêng trộn về trung bình', () => {
    // Gần, vuông góc: chưa lọc.
    expect(windowFilter(0.01, 60)).toEqual([0, 0]);
    // Góc nghiêng làm một điểm ảnh phủ > 1 ô: trộn hẳn về tỉ lệ trung bình dù khoảng cách gần.
    expect(windowFilter(1.6, 180)[1]).toBe(1);
    expect(windowFilter(1.6, 180)[0]).toBe(1);
    // Ô chỉ còn ~4 px ngang (0,25 ô/px) ở tòa kính xa: đã mờ gần hết về trung bình, không còn hạt nhiễu.
    expect(windowFilter(0.25, 350)[1]).toBeGreaterThan(0.7);
    // Xa dù nhìn vuông góc (p nhỏ) vẫn lọc theo khoảng cách.
    expect(windowFilter(0.05, 1500)[1]).toBeGreaterThan(0.9);
    // Đơn điệu theo p và far2 ≥ far1, kẹp trong [0,1].
    let prev1 = 0;
    let prev2 = 0;
    for (let p = 0; p <= 2; p += 0.05) {
      const [f1, f2] = windowFilter(p, 100);
      expect(f1).toBeGreaterThanOrEqual(prev1 - 1e-9);
      expect(f2).toBeGreaterThanOrEqual(prev2 - 1e-9);
      expect(f2).toBeGreaterThanOrEqual(f1);
      expect(f1).toBeGreaterThanOrEqual(0);
      expect(f2).toBeLessThanOrEqual(1);
      prev1 = f1;
      prev2 = f2;
    }
    expect(WINDOW_FOOTPRINT.coarseStart).toBeLessThan(WINDOW_FOOTPRINT.coarseEnd);
    expect(WINDOW_FOOTPRINT.flatStart).toBeLessThan(WINDOW_FOOTPRINT.flatEnd);
  });
});
