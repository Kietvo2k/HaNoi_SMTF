// Cửa sổ sáng ban đêm: tỉ lệ sáng 35–55% tất định theo toà, màu ấm/trung tính/lạnh; cùng hash và ngưỡng với shader.
export const LIT_MIN = 0.35;
export const LIT_MAX = 0.55;
export const TONE_WARM_MAX = 0.62;
export const TONE_NEUTRAL_MAX = 0.86;
/** Khoảng cách camera (m) bắt đầu gộp ô thô rồi trộn về tỉ lệ trung bình để giảm tần số/moiré. */
export const WINDOW_DIST = { coarseStart: 260, coarseEnd: 900, flatStart: 800, flatEnd: 1600 } as const;

/** Bề rộng ô cửa trên một điểm ảnh (ô/px): gộp 3×3 rồi trộn về tỉ lệ trung bình, chống moiré ở góc nghiêng/xa.
 *  Ô nhỏ hơn ~10 px (p > 0,1) đã trộn dần; tường kính (hệ số phóng trong shader) trộn sớm hơn vì kính phủ gần kín ô. */
export const WINDOW_FOOTPRINT = { coarseStart: 0.04, coarseEnd: 0.14, flatStart: 0.12, flatEnd: 0.32 } as const;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Trọng số lọc cửa sổ theo số ô/px (`p`, đo bằng fwidth của UV cửa sổ) và khoảng cách camera (m).
 * Trả `[coarse, flat]`: 0 = từng ô hiển thị sắc nét; coarse → gộp lưới 3×3; flat → trộn về tỉ lệ sáng trung bình.
 */
export function windowFilter(p: number, dist: number): [number, number] {
  const far1 = Math.max(
    smooth(WINDOW_FOOTPRINT.coarseStart, WINDOW_FOOTPRINT.coarseEnd, p),
    smooth(WINDOW_DIST.coarseStart, WINDOW_DIST.coarseEnd, dist),
  );
  const far2 = Math.max(
    smooth(WINDOW_FOOTPRINT.flatStart, WINDOW_FOOTPRINT.flatEnd, p),
    smooth(WINDOW_DIST.flatStart, WINDOW_DIST.flatEnd, dist),
  );
  return [Math.min(1, far1), Math.min(1, Math.max(far1, far2))];
}

const fract = (v: number): number => v - Math.floor(v);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Giống hash21 của shader: p = fract(p * (123.34, 456.21)); p += dot(p, p + 45.32); fract(p.x * p.y). */
export function hash21(x: number, y: number): number {
  let px = fract(x * 123.34);
  let py = fract(y * 456.21);
  const d = px * (px + 45.32) + py * (py + 45.32);
  px += d;
  py += d;
  return fract(px * py);
}

/** Tỉ lệ cửa sáng của toà có hạt giống `seed` = phần lẻ mã cửa sổ (0,05…0,9). */
export function litFraction(seed: number): number {
  const norm = clamp01((seed - 0.05) / 0.85);
  return LIT_MIN + (LIT_MAX - LIT_MIN) * norm;
}

export function windowLit(cellX: number, cellY: number, seed: number): boolean {
  return hash21(cellX + seed * 91.7, cellY + seed * 91.7) < litFraction(seed);
}

export type WindowTone = 'warm' | 'neutral' | 'cool';

export function windowTone(cellX: number, cellY: number): WindowTone {
  const h2 = hash21(cellX * 1.37 + 5.1, cellY * 1.37 + 5.1);
  return h2 < TONE_WARM_MAX ? 'warm' : h2 < TONE_NEUTRAL_MAX ? 'neutral' : 'cool';
}

/**
 * Toà kính ban đêm: mặt kính xanh đen (phản chiếu trời tối), chỉ một phần tầng bật đèn và trong tầng đó phần lớn ô sáng.
 * `dark`/`darkMix`: màu nền kính tuyến tính trộn vào theo độ đêm; `floorOn`: tỉ lệ tầng sáng; `pane`: tỉ lệ ô sáng trong tầng sáng.
 * Cùng hằng số được nhúng vào shader (shaders.ts).
 */
export const GLASS_NIGHT = {
  dark: [0.02, 0.032, 0.07] as readonly [number, number, number], darkMix: 0.85, floorOn: 0.45, pane: 0.62,
  /** Độ sáng trung bình khi lọc ở xa (thay cho từng ô): thấp để toà kính vẫn tối, chỉ ánh nhẹ theo dải tầng. */
  farAvg: 0.1,
} as const;

/** Tầng `row` của toà (hạt giống `seed`) có bật đèn không. */
export const glassFloorOn = (row: number, seed: number): boolean => hash21(row * 0.73, seed * 53.7) < GLASS_NIGHT.floorOn;

export const glassPaneLit = (cellX: number, cellY: number, seed: number): boolean =>
  glassFloorOn(cellY, seed) && hash21(cellX + seed * 91.7, cellY + seed * 91.7) < GLASS_NIGHT.pane;

/** Tỉ lệ sáng trung bình (dùng khi lọc ở xa, thay cho từng ô). */
export const glassFarAverage = (): number => GLASS_NIGHT.farAvg;

/** Hệ số 0,35–1 theo dải 6 tầng khi lọc ở xa: toà không sáng đều một màu mà có dải tối/sáng thấp tần. */
export const glassFarBand = (row: number, seed: number): number => 0.35 + 0.65 * hash21(Math.floor(row / 6) * 0.73, seed * 53.7 + 3.3);

/**
 * Hạt giống toà sau khi lượng tử 1/256. Biến `win` nội suy qua tam giác lệch ~1e-7 từng điểm ảnh, mà hash21 khuếch đại
 * độ lệch đó thành nhiễu hạt trong từng ô cửa; làm tròn trước khi băm thì mọi điểm ảnh của một ô cho cùng kết quả.
 */
export const quantizeSeed = (seed: number): number => Math.floor(seed * 256 + 0.5) / 256;
