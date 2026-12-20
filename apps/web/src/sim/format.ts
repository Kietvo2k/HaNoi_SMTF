// Định dạng dùng chung trên giao diện: thời gian mm:ss (số âm/khoảng tràn kẹp về 0).
export function mmss(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
