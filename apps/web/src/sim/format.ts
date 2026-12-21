// Định dạng dùng chung trên giao diện: thời gian mm:ss (số âm/khoảng tràn kẹp về 0).
export function mmss(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const numberFormatCache = new Map<number, Intl.NumberFormat>();

/** Số kiểu Việt Nam (dấu chấm nhóm nghìn, dấu phẩy thập phân) bằng Intl.NumberFormat. */
export function fmtSo(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '—';
  const d = Math.max(0, Math.min(10, Math.trunc(digits)));
  let format = numberFormatCache.get(d);
  if (!format) {
    format = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
    numberFormatCache.set(d, format);
  }
  const rounded = Math.abs(value) < 0.5 * 10 ** -d ? 0 : value;
  return format.format(rounded);
}

/** Cờ ?debug trên URL: chỉ khi đó mới hiện thông tin kỹ thuật cho kiểm thử. */
export function hasDebugFlag(search: string): boolean {
  return new URLSearchParams(search).has('debug');
}
