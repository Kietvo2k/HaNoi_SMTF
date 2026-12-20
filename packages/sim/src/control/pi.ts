// Bộ điều khiển PI gating vùng theo MFD (spec mục 5.3, ref mục 2): dạng vận tốc, kẹp [uMin, uMax],
// hysteresis bật > on·k_c / tắt < off·k_c, chia lưu lượng cho cửa ngõ và đổi sang thời lượng xanh.
export interface PiParams { kP: number; kI: number; kc: number; uMin: number; uMax: number }

const finite = (x: number, what: string): void => {
  if (!Number.isFinite(x)) throw new Error(`${what} phải hữu hạn, nhận ${x}`);
};

/** u(t) = clamp(u(t−1) + K_P·(k(t−1) − k(t)) + K_I·(k_c − k(t)), uMin, uMax). */
export function piStep(p: PiParams, uPrev: number, kPrev: number, k: number): number {
  finite(p.kP, 'PI.kP'); finite(p.kI, 'PI.kI'); finite(p.kc, 'PI.kc');
  finite(p.uMin, 'PI.uMin'); finite(p.uMax, 'PI.uMax');
  finite(uPrev, 'PI uPrev'); finite(kPrev, 'PI kPrev'); finite(k, 'PI k');
  if (!(p.uMin <= p.uMax)) throw new Error(`PI: uMin ${p.uMin} > uMax ${p.uMax}`);
  const raw = uPrev + p.kP * (kPrev - k) + p.kI * (p.kc - k);
  return Math.min(p.uMax, Math.max(p.uMin, raw));
}

/** Trạng thái bật/tắt có hysteresis (so sánh chặt): bật khi k > on·k_c, tắt khi k < off·k_c. */
export function nextActive(prevActive: boolean, k: number, kc: number, on = 0.7, off = 0.6): boolean {
  finite(k, 'gating k'); finite(kc, 'gating kc');
  if (!(on > off) || !(off > 0)) throw new Error(`gating: ngưỡng on/off không hợp lệ: ${on}/${off}`);
  if (!prevActive) return k > on * kc;
  return !(k < off * kc);
}

export interface GatewayDemand { nodeId: string; lambda: number }

/** Chia u theo tỉ lệ lưu lượng vào đo được λ_i; Σλ = 0 thì chia đều. */
export function allocateInflow(u: number, gws: readonly GatewayDemand[]): ReadonlyMap<string, number> {
  finite(u, 'u'); if (u < 0) throw new Error(`u phải ≥ 0, nhận ${u}`);
  const out = new Map<string, number>();
  if (gws.length === 0) return out;
  let sum = 0;
  for (const g of gws) {
    finite(g.lambda, `λ nút ${g.nodeId}`);
    if (g.lambda < 0) throw new Error(`λ nút ${g.nodeId} phải ≥ 0, nhận ${g.lambda}`);
    sum += g.lambda;
  }
  for (const g of gws) out.set(g.nodeId, sum > 0 ? (u * g.lambda) / sum : u / gws.length);
  return out;
}

export interface GatewayGeometry { nodeId: string; cycleS: number; lanes: number; gMin: number; gCap: number }

/** Thời lượng xanh hướng vào chưa kẹp: g = u_i·c_i / (s·n_i·T_c). */
export function inflowGreenRaw(u_i: number, g: GatewayGeometry, s: number, Tc: number): number {
  finite(u_i, 'u_i'); finite(s, 's'); finite(Tc, 'Tc'); finite(g.cycleS, 'cycleS');
  if (!(s > 0) || !(Tc > 0) || !(g.cycleS > 0) || !(g.lanes > 0) || !Number.isInteger(g.lanes)) {
    throw new Error(`đổi xanh: tham số không hợp lệ (nút ${g.nodeId})`);
  }
  return (u_i * g.cycleS) / (s * g.lanes * Tc);
}

/** Xanh hướng vào đã kẹp [gMin, gCap]. */
export function inflowToGreen(u_i: number, g: GatewayGeometry, s: number, Tc: number): number {
  const raw = inflowGreenRaw(u_i, g, s, Tc);
  if (!(g.gMin >= 0) || !(g.gCap >= g.gMin)) throw new Error(`đổi xanh: khoảng [gMin,gCap] không hợp lệ (nút ${g.nodeId})`);
  return Math.min(g.gCap, Math.max(g.gMin, raw));
}

export interface GatingConfig {
  kc: number; kP: number; kI: number; uMin: number; uMax: number; on: number; off: number;
  gateways: readonly GatewayGeometry[];
  satPcuPerS?: number; // s mặc định 0,5 PCU/s/làn
  tcS?: number;        // chu kỳ điều khiển T_c mặc định 60 s
}
export interface GatingState { active: boolean; u: number; kPrev: number }
export const createGatingState = (): GatingState => ({ active: false, u: 0, kPrev: 0 });

export interface GatingMeasurement { k: number; inflowByNode: ReadonlyMap<string, number>; simTime: number }
export interface GatingClampEvent { nodeId: string; raw: number; applied: number; bound: 'min' | 'max' }
export interface GatingStepResult {
  state: GatingState;
  greenByNode: ReadonlyMap<string, number> | null;
  clamped: string[];
  clampEvents: GatingClampEvent[];
}

const SAT = 0.5;
const TC = 60;

/** Một chu kỳ điều khiển gating (T_c = 60 s): cập nhật hysteresis, PI, chia u và đổi sang xanh cửa ngõ. */
export function gatingStep(cfg: GatingConfig, st: GatingState, m: GatingMeasurement): GatingStepResult {
  finite(m.k, 'mật độ k');
  const active = nextActive(st.active, m.k, cfg.kc, cfg.on, cfg.off);
  if (!active) {
    // Tắt/chưa bật: trả quyền cho đèn hiện tại và xoá trạng thái tích phân.
    return { state: st.active ? { active: false, u: 0, kPrev: m.k } : st, greenByNode: null, clamped: [], clampEvents: [] };
  }
  let u: number;
  let kPrev: number;
  if (!st.active) {
    // Bật không giật (bumpless): lấy u = tổng lưu lượng vào đo được kẹp, kPrev = k để số hạng P bằng 0.
    let inflow = 0;
    for (const g of cfg.gateways) inflow += m.inflowByNode.get(g.nodeId) ?? 0;
    u = Math.min(cfg.uMax, Math.max(cfg.uMin, inflow));
    kPrev = m.k;
  } else {
    u = piStep({ kP: cfg.kP, kI: cfg.kI, kc: cfg.kc, uMin: cfg.uMin, uMax: cfg.uMax }, st.u, st.kPrev, m.k);
    kPrev = m.k;
  }
  const demands = cfg.gateways.map((g) => ({ nodeId: g.nodeId, lambda: m.inflowByNode.get(g.nodeId) ?? 0 }));
  const alloc = allocateInflow(u, demands);
  const s = cfg.satPcuPerS ?? SAT;
  const Tc = cfg.tcS ?? TC;
  const green = new Map<string, number>();
  const clamped: string[] = [];
  const clampEvents: GatingClampEvent[] = [];
  for (const g of cfg.gateways) {
    const ui = alloc.get(g.nodeId) ?? 0;
    const raw = inflowGreenRaw(ui, g, s, Tc);
    const gi = inflowToGreen(ui, g, s, Tc);
    green.set(g.nodeId, gi);
    if (raw < g.gMin || raw > g.gCap) {
      clamped.push(g.nodeId);
      clampEvents.push({ nodeId: g.nodeId, raw, applied: gi, bound: raw < g.gMin ? 'min' : 'max' });
    }
  }
  return { state: { active: true, u, kPrev }, greenByNode: green, clamped, clampEvents };
}
