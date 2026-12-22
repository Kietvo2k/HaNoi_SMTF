import { describe, expect, it } from 'vitest';
import {
  GLASS_NIGHT, glassFarAverage, glassFarBand, glassFloorOn, glassPaneLit, hash21, litFraction, LIT_MIN, quantizeSeed, WINDOW_DIST, WINDOW_FOOTPRINT, windowFilter, windowLit, windowTone,
} from './windows.ts';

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

describe('toà kính ban đêm: kính tối, chỉ một phần tầng và ô sáng', () => {
  it('nền kính xanh đen rất tối', () => {
    const [r, g, b] = GLASS_NIGHT.dark;
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThanOrEqual(g);
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeLessThan(0.06);
    expect(GLASS_NIGHT.darkMix).toBeGreaterThanOrEqual(0.7);
  });
  it('chỉ 15–35% ô sáng (ít hơn nhà thường), có tầng tối hẳn và tầng sáng nhiều', () => {
    for (const seed of [0.1, 0.4, 0.8]) {
      let lit = 0;
      let dark = 0;
      let bright = 0;
      const F = 60;
      const C = 40;
      for (let y = 0; y < F; y++) {
        let row = 0;
        for (let x = 0; x < C; x++) if (glassPaneLit(x, y, seed)) row++;
        lit += row;
        if (row === 0) dark++;
        if (row > C * 0.4) bright++;
      }
      const ratio = lit / (F * C);
      expect(ratio).toBeGreaterThan(0.15);
      expect(ratio).toBeLessThan(0.35);
      expect(ratio).toBeLessThan(LIT_MIN);
      expect(dark / F).toBeGreaterThan(0.3);
      expect(bright / F).toBeGreaterThan(0.25);
    }
  });
  it('tất định và cô lập: ô sáng chỉ ở tầng bật; trung bình ở xa thấp (không sáng trơn)', () => {
    expect(glassFloorOn(5, 0.3)).toBe(glassFloorOn(5, 0.3));
    for (let x = 0; x < 30; x++) if (!glassFloorOn(7, 0.3)) expect(glassPaneLit(x, 7, 0.3)).toBe(false);
    expect(glassFarAverage()).toBeLessThan(0.2);
    expect(glassFarAverage()).toBeGreaterThan(0.05);
  });
  it('ở xa: dải tầng sáng/tối thay đổi 0,35–1 (không phẳng một màu)', () => {
    const bands = new Set<number>();
    for (let row = 0; row < 120; row += 6) {
      const v = glassFarBand(row, 0.4);
      expect(v).toBeGreaterThanOrEqual(0.35);
      expect(v).toBeLessThanOrEqual(1);
      bands.add(Math.round(v * 100));
    }
    expect(bands.size).toBeGreaterThan(8);
    expect(glassFarBand(2, 0.4)).toBe(glassFarBand(5, 0.4));
  });
});

describe('hạt giống toà được lượng tử trước khi băm (chống nhiễu hạt trong ô cửa)', () => {
  it('lệch 1e-6 do nội suy không đổi kết quả sáng/tối', () => {
    let flips = 0;
    let total = 0;
    for (const seed of [0.123, 0.377, 0.64, 0.811]) {
      for (let y = 0; y < 30; y++) {
        for (let x = 0; x < 30; x++) {
          total++;
          const a = windowLit(x, y, quantizeSeed(seed));
          const b = windowLit(x, y, quantizeSeed(seed + 1e-6));
          if (a !== b) flips++;
        }
      }
    }
    expect(flips).toBe(0);
    expect(total).toBe(3600);
  });
  it('không lượng tử thì cùng độ lệch làm đổi nhiều ô (lý do phải lượng tử)', () => {
    let flips = 0;
    for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) if (windowLit(x, y, 0.377) !== windowLit(x, y, 0.377 + 1e-6)) flips++;
    expect(flips).toBeGreaterThan(100);
  });
});
