// Phát hiện vượt vạch dừng khi đèn đã đỏ quá ân hạn (mặc định 0,5 s). Thuần vị trí/đèn, không đọc cờ liều.
export interface RedLightCrossing { crossed: boolean; violation: boolean; tCross: number }

export function detectRedLightCrossing(
  prev: { s: number; t: number }, now: { s: number; t: number }, edgeLen: number, redSince: number | null, graceS = 0.5,
): RedLightCrossing {
  if (!Number.isFinite(edgeLen) || !(edgeLen > 0)) throw new Error(`Chiều dài cạnh không hợp lệ: ${edgeLen}`);
  if (!Number.isFinite(prev.s) || !Number.isFinite(now.s) || !Number.isFinite(prev.t) || !Number.isFinite(now.t)) {
    throw new Error('Vị trí/thời điểm không hữu hạn');
  }
  if (!(now.t > prev.t)) throw new Error(`Thời điểm phải tăng: ${prev.t} → ${now.t}`);
  if (!(graceS >= 0) || !Number.isFinite(graceS)) throw new Error(`Ân hạn không hợp lệ: ${graceS}`);
  if (!(prev.s < edgeLen && now.s >= edgeLen)) return { crossed: false, violation: false, tCross: prev.t };
  const ds = now.s - prev.s;
  const tCross = ds > 0 ? prev.t + ((now.t - prev.t) * (edgeLen - prev.s)) / ds : now.t;
  const violation = redSince !== null && tCross - redSince > graceS;
  return { crossed: true, violation, tCross };
}
