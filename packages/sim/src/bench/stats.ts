// Thống kê mô tả cho benchmark: trung bình mẫu và khoảng tin cậy 95% (phân phối t, hai phía).
const T95: readonly number[] = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086,
  2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042,
];

export function tCritical95(df: number): number {
  if (!Number.isInteger(df) || df < 1) throw new Error(`Bậc tự do phải nguyên ≥ 1, nhận ${df}`);
  return df <= T95.length ? T95[df - 1]! : 1.96;
}

export interface Summary { n: number; mean: number; sd: number; se: number; ci95: [number, number] }

export function summarize(values: readonly number[]): Summary {
  const n = values.length;
  if (n === 0) throw new Error('summarize cần ít nhất một giá trị');
  for (const v of values) if (!Number.isFinite(v)) throw new Error(`Giá trị không hữu hạn: ${v}`);
  const mean = values.reduce((s, v) => s + v, 0) / n;
  if (n === 1) return { n, mean, sd: 0, se: 0, ci95: [mean, mean] };
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const se = sd / Math.sqrt(n);
  const half = tCritical95(n - 1) * se;
  return { n, mean, sd, se, ci95: [mean - half, mean + half] };
}
