// Ưu tiên xe cứu thương (spec mục 5.4, ref mục 3): chi phí cạnh BPR giảm trọng số kẹt,
// ngưỡng yêu cầu chuyển xanh trước (gồm xả hàng chờ phía trước).
export const EMERGENCY_OMEGA = 0.25;
export const EMERGENCY_MAX_RATIO = 2;
export const EMERGENCY_MIN_SPEED_MPS = 5;
export const EMERGENCY_HOLD_EXTRA_S = 3;
export const EMERGENCY_MAX_HOLD_S = 30;
export const EMERGENCY_LOOKAHEAD_NODES = 2;
export const PRE_CLEAR_S = 4;
export const PRE_MARGIN_S = 4;
export const PRE_SAT_PCU_PER_S = 0.5;

const chk = (x: number, what: string, min: number, max = Infinity): void => {
  if (!Number.isFinite(x) || x < min || x > max) throw new Error(`${what} không hợp lệ: ${x}`);
};

/** t_e = t₀·(1 + ω·0,15·(min(v/c, 2))⁴). ω = 0 ⇒ t₀; ω = 1 ⇒ BPR thường với trần v/c = 2. */
export function emergencyEdgeCost(t0: number, vOverC: number, omega = EMERGENCY_OMEGA): number {
  chk(t0, 't0', 0);
  chk(vOverC, 'v/c', 0);
  chk(omega, 'omega', 0);
  const ratio = Math.min(vOverC, EMERGENCY_MAX_RATIO);
  return t0 * (1 + omega * 0.15 * ratio ** 4);
}

/** τ_pre = t_clear + Q/(s·n) + t_margin (giây): xả hàng chờ Q PCU trên n làn rồi cộng thời gian chuyển pha và biên. */
export function preemptionThresholdS(
  queuePcu: number, lanes: number, s = PRE_SAT_PCU_PER_S, tClear = PRE_CLEAR_S, tMargin = PRE_MARGIN_S,
): number {
  chk(queuePcu, 'hàng chờ', 0);
  if (!Number.isInteger(lanes) || lanes < 1) throw new Error(`số làn không hợp lệ: ${lanes}`);
  chk(s, 's', 1e-9);
  chk(tClear, 't_clear', 0);
  chk(tMargin, 't_margin', 0);
  return tClear + queuePcu / (s * lanes) + tMargin;
}

/** Phát yêu cầu khi ETA ≤ τ_pre (biên tính là phát). */
export function shouldRequest(etaS: number, tauS: number): boolean {
  chk(etaS, 'ETA', 0);
  chk(tauS, 'ngưỡng', 0);
  return etaS <= tauS;
}
