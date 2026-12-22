import { lonLatToLocal, type NetworkData, type SignalView } from '@smtf/shared';

// Đèn giao thông theo từng hướng vào nút (không phải cả nút một màu): cạnh vào nút được xanh/vàng chỉ khi một pha
// chứa chuyển động xuất phát từ cạnh đó thuộc nhóm pha đang chạy; còn lại đỏ. Mã trạng thái theo sim: 0 đỏ, 1 vàng, 2 xanh.
export interface Approach { edgeId: string; nodeId: string; phaseIds: string[] }
export interface ApproachIndex { approaches: Approach[]; nodeOf: Map<string, string> }

export function buildApproachIndex(net: NetworkData): ApproachIndex {
  const signal = new Set(net.nodes.filter((n) => n.signal).map((n) => n.id));
  const phasesOfMovement = new Map<string, string[]>();
  for (const p of net.phases) for (const m of p.movements) phasesOfMovement.set(m, [...(phasesOfMovement.get(m) ?? []), p.id]);
  const phasesOfEdge = new Map<string, Set<string>>();
  for (const m of net.movements) {
    const set = phasesOfEdge.get(m.fromEdge) ?? new Set<string>();
    for (const ph of phasesOfMovement.get(m.id) ?? []) set.add(ph);
    phasesOfEdge.set(m.fromEdge, set);
  }
  const approaches: Approach[] = [];
  const nodeOf = new Map<string, string>();
  for (const e of net.edges) {
    if (!signal.has(e.to)) continue;
    approaches.push({ edgeId: e.id, nodeId: e.to, phaseIds: [...(phasesOfEdge.get(e.id) ?? [])] });
    nodeOf.set(e.id, e.to);
  }
  return { approaches, nodeOf };
}

export function approachStates(idx: ApproachIndex, signals: SignalView | null): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of idx.approaches) out.set(a.edgeId, 0);
  if (!signals) return out;
  const stateOfPhase = new Map<string, number>();
  for (const c of signals.controllers) {
    const g = c.groups[c.activeGroup];
    if (!g || (g.state !== 1 && g.state !== 2)) continue;
    for (const ph of g.phaseIds) stateOfPhase.set(ph, g.state);
  }
  for (const a of idx.approaches) {
    let s = 0;
    for (const ph of a.phaseIds) s = Math.max(s, stateOfPhase.get(ph) ?? 0);
    out.set(a.edgeId, s);
  }
  return out;
}

const LANE_M = 3.2;
export const POLE_BACK_M = 7.5;
export const POLE_SIDE_MARGIN_M = 1.3;

export interface HeadPlacement { edgeId: string; nodeId: string; x: number; y: number; heading: number }

/** Cột đèn: ở góc vỉa hè bên phải hướng đi, lùi POLE_BACK_M trước nút, hướng cột = hướng xe đi (rad, 0 = Đông). */
export function headPlacements(net: NetworkData): HeadPlacement[] {
  const origin = [net.bbox[0], net.bbox[1]] as const;
  const signal = new Set(net.nodes.filter((n) => n.signal).map((n) => n.id));
  const pairs = new Set(net.edges.map((e) => `${e.from}|${e.to}`));
  const out: HeadPlacement[] = [];
  for (const e of net.edges) {
    if (!signal.has(e.to) || e.coords.length < 2) continue;
    const a = lonLatToLocal(origin, e.coords.at(-2)![0], e.coords.at(-2)![1]);
    const b = lonLatToLocal(origin, e.coords.at(-1)![0], e.coords.at(-1)![1]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1) continue;
    const dx = (b[0] - a[0]) / l;
    const dy = (b[1] - a[1]) / l;
    const two = pairs.has(`${e.to}|${e.from}`);
    const side = (two ? e.lanes * LANE_M : (e.lanes * LANE_M) / 2) + POLE_SIDE_MARGIN_M;
    const back = Math.min(POLE_BACK_M, l * 0.8);
    out.push({ edgeId: e.id, nodeId: e.to, x: b[0] - dx * back + dy * side, y: b[1] - dy * back - dx * side, heading: Math.atan2(dy, dx) });
  }
  return out;
}
