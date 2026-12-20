import { bearingDeg, haversineM, type NetEdge, type NetworkData, type Phase } from '@smtf/shared';

// Một bộ điều khiển đèn cho một "cụm" nút có đèn sát nhau (giới hạn đã biết của M1: đường đôi tạo
// nhiều nút có đèn ở một ngã tư). Các pha của mọi nút trong cụm được xếp vào nhóm theo trục hướng vào;
// mỗi nhóm xanh cùng lúc. Nhóm 0 chứa pha cùng trục với pha đầu tiên của cụm.
export interface SignalController { id: string; nodes: string[]; groups: string[][] }

export const CLUSTER_RADIUS_M = 40;

/** Trục (0–180°) trung bình của các hướng, coi hai hướng ngược nhau là cùng trục. */
export function axisOf(bearings: readonly number[]): number {
  let cx = 0;
  let cy = 0;
  for (const b of bearings) {
    const r = (2 * b * Math.PI) / 180;
    cx += Math.cos(r);
    cy += Math.sin(r);
  }
  const a = (Math.atan2(cy, cx) * 180) / Math.PI / 2;
  return (a + 180) % 180;
}

export function axisDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % 180;
  return Math.min(d, 180 - d);
}

const arrivalBearing = (e: NetEdge): number => bearingDeg(e.coords[e.coords.length - 2]!, e.coords[e.coords.length - 1]!);

export function clusterSignals(net: NetworkData, radiusM = CLUSTER_RADIUS_M): SignalController[] {
  const phasesOf = new Map<string, Phase[]>();
  for (const p of net.phases) phasesOf.set(p.node, [...(phasesOf.get(p.node) ?? []), p]);
  const sig = net.nodes.filter((n) => n.signal && (phasesOf.get(n.id)?.length ?? 0) > 0);
  const parent = sig.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i]!;
    return i;
  };
  for (let i = 0; i < sig.length; i++) {
    for (let j = i + 1; j < sig.length; j++) {
      if (haversineM([sig[i]!.lon, sig[i]!.lat], [sig[j]!.lon, sig[j]!.lat]) > radiusM) continue;
      const a = find(i);
      const b = find(j);
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  }
  const members = new Map<number, number[]>();
  sig.forEach((_, i) => members.set(find(i), [...(members.get(find(i)) ?? []), i]));

  const edgeById = new Map(net.edges.map((e) => [e.id, e]));
  const moveById = new Map(net.movements.map((m) => [m.id, m]));
  const phaseAxis = (p: Phase): number => axisOf(p.movements.map((mid) => {
    const m = moveById.get(mid);
    const e = m ? edgeById.get(m.fromEdge) : undefined;
    if (!e) throw new Error(`Pha ${p.id} nhắc chuyển động ${mid} không có trong mạng`);
    return arrivalBearing(e);
  }));

  return [...members.values()].map((idx) => {
    const nodes = idx.map((i) => sig[i]!.id);
    const phases = nodes.flatMap((id) => phasesOf.get(id) ?? []);
    const ref = phaseAxis(phases[0]!);
    const g0 = phases.filter((p) => axisDiff(phaseAxis(p), ref) < 45).map((p) => p.id);
    const g1 = phases.filter((p) => axisDiff(phaseAxis(p), ref) >= 45).map((p) => p.id);
    return { id: `c:${nodes[0]!}`, nodes, groups: g1.length > 0 ? [g0, g1] : [g0] };
  });
}
