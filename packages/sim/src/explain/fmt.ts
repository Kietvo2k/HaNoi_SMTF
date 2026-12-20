// Định dạng số kiểu Việt Nam tất định, không dùng Intl/toLocaleString (tránh phụ thuộc ICU môi trường).
// Nhóm nghìn bằng dấu chấm, thập phân bằng dấu phẩy, số âm bằng '-', không in "-0".
export function fmtVi(x: number, digits: number): string {
  if (!Number.isFinite(x)) throw new Error(`fmtVi: số không hữu hạn: ${x}`);
  if (!Number.isInteger(digits) || digits < 0 || digits > 10) throw new Error(`fmtVi: số chữ số thập phân không hợp lệ: ${digits}`);
  const neg = x < 0 && Number(Math.abs(x).toFixed(digits)) !== 0;
  const fixed = Math.abs(x).toFixed(digits);
  const dot = fixed.indexOf('.');
  const intPart = dot >= 0 ? fixed.slice(0, dot) : fixed;
  const decPart = dot >= 0 ? fixed.slice(dot + 1) : '';
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const body = decPart === '' ? grouped : `${grouped},${decPart}`;
  return neg ? `-${body}` : body;
}
