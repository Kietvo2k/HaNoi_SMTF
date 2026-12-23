// So sánh KPI hai bên trong chế độ So sánh (spec mục 6): chênh lệch % của phải so với trái.
export const SYNC_TOLERANCE_S = 2; // |simTimeS trái − phải| tối đa để coi hai bên cùng thời điểm
export const SYNCING_TEXT = 'đang đồng bộ…';

export function pctDiff(base: number | null | undefined, other: number | null | undefined): number | null {
  if (base === null || base === undefined || other === null || other === undefined) return null;
  if (!Number.isFinite(base) || !Number.isFinite(other) || base === 0) return null;
  return ((other - base) / Math.abs(base)) * 100;
}

export function isSynced(
  leftTimeS: number | null | undefined,
  rightTimeS: number | null | undefined,
  toleranceS = SYNC_TOLERANCE_S,
): boolean {
  if (typeof leftTimeS !== 'number' || typeof rightTimeS !== 'number') return false;
  if (!Number.isFinite(leftTimeS) || !Number.isFinite(rightTimeS)) return false;
  return Math.abs(leftTimeS - rightTimeS) <= toleranceS + 1e-9;
}

/** Chênh lệch % chỉ có nghĩa khi hai bên đang ở cùng thời điểm mô phỏng. */
export function syncedDiff(
  left: number | null | undefined, right: number | null | undefined,
  leftTimeS: number | null | undefined, rightTimeS: number | null | undefined,
): number | null {
  return isSynced(leftTimeS, rightTimeS) ? pctDiff(left, right) : null;
}

const pctFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function formatPct(v: number | null): string {
  if (v === null) return '—';
  if (Math.abs(v) < 0.05) return '0%';
  return `${v > 0 ? '+' : ''}${pctFmt.format(v)}%`;
}
