// Thống kê cho benchmark (spec mục 5.6): trung bình + khoảng tin cậy 95% theo phân phối t-Student.
export interface Ci95 {
  mean: number;
  halfWidth: number;
  low: number;
  high: number;
  n: number;
  sd: number; // độ lệch chuẩn mẫu
}

// Giá trị t hai phía, mức 95%, theo bậc tự do 1..30.
const T95: readonly number[] = Object.freeze([
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086,
  2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
]);

export function tCritical95(df: number): number {
  if (!Number.isInteger(df) || df < 1) throw new Error(`Bậc tự do phải nguyên ≥ 1, nhận ${df}`);
  if (df <= 30) return T95[df - 1]!;
  if (df <= 40) return 2.021;
  if (df <= 60) return 2.0;
  if (df <= 120) return 1.98;
  return 1.96;
}

/** Trung bình mẫu và khoảng tin cậy 95% t-Student: mean ± t(df = n − 1) · sd / √n. */
export function meanCi95(values: readonly number[]): Ci95 {
  const n = values.length;
  if (n < 2) throw new Error(`Cần ít nhất 2 mẫu để tính khoảng tin cậy, nhận ${n}`);
  for (const v of values) if (!Number.isFinite(v)) throw new Error(`Mẫu không hữu hạn: ${v}`);
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const halfWidth = tCritical95(n - 1) * sd / Math.sqrt(n);
  return { mean, halfWidth, low: mean - halfWidth, high: mean + halfWidth, n, sd };
}
