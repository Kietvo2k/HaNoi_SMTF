import { haversineM, type LonLat, type NetEdge, type NetNode } from '@smtf/shared';

export function markSignals(
  nodes: readonly NetNode[], edges: readonly NetEdge[], signalPoints: ReadonlyArray<LonLat>, radiusM: number,
): NetNode[] {
  const neighbours = new Map<string, Set<string>>();
  const link = (a: string, b: string): void => {
    let set = neighbours.get(a);
    if (!set) { set = new Set(); neighbours.set(a, set); }
    set.add(b);
  };
  for (const e of edges) { link(e.from, e.to); link(e.to, e.from); }
  return nodes.map((n) => {
    const degree = neighbours.get(n.id)?.size ?? 0;
    const near = signalPoints.some((p) => haversineM([n.lon, n.lat], p) <= radiusM);
    return { ...n, signal: !n.boundary && degree >= 3 && near };
  });
}
