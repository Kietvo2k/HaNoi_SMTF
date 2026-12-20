// So sánh KPI hai bên trong chế độ So sánh (spec mục 6): chênh lệch % của phải so với trái.
export function pctDiff(base: number | null | undefined, other: number | null | undefined): number | null {
  if (base === null || base === undefined || other === null || other === undefined) return null;
  if (!Number.isFinite(base) || !Number.isFinite(other) || base === 0) return null;
  return ((other - base) / Math.abs(base)) * 100;
}

const pctFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function formatPct(v: number | null): string {
  if (v === null) return '—';
  const sign = v > 0 ? '+' : '';
  return `${sign}${pctFmt.format(v)}%`;
}
