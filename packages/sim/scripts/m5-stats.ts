// Thống kê cho bench-m5 (vòng B): phân vị t hai phía 95% đúng cho mọi bậc tự do.
// df 1..30 dùng bảng chuẩn; df > 30 dùng khai triển Cornish–Fisher từ phân phối chuẩn (chính xác ~1e-4).
const T975: readonly number[] = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086,
  2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042,
];
const Z975 = 1.959963984540054;

export function tCrit975(df: number): number {
  if (!Number.isInteger(df) || df < 1) throw new Error(`Bậc tự do phải nguyên ≥ 1, nhận ${df}`);
  if (df <= T975.length) return T975[df - 1]!;
  const v = df;
  const z = Z975;
  const z2 = z * z;
  const z3 = z2 * z;
  const z5 = z3 * z2;
  const z7 = z5 * z2;
  return z + (z3 + z) / (4 * v)
    + (5 * z5 + 16 * z3 + 3 * z) / (96 * v * v)
    + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * v * v * v);
}

export interface CiSummary { n: number; mean: number; sd: number; se: number; tCrit: number; ci95: [number, number] }
export function summarizeCi(values: readonly number[]): CiSummary | null {
  const n = values.length;
  if (n === 0) return null;
  const mean = values.reduce((s, x) => s + x, 0) / n;
  if (n === 1) return { n, mean, sd: 0, se: 0, tCrit: NaN, ci95: [mean, mean] };
  const sd = Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1));
  const se = sd / Math.sqrt(n);
  const tc = tCrit975(n - 1);
  const half = tc * se;
  return { n, mean, sd, se, tCrit: tc, ci95: [mean - half, mean + half] };
}
