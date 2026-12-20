import type { NetworkData } from '@smtf/shared';

// Chọn cặp nút biên (cửa vào → cửa ra) cho xe cứu thương mặc định, khoảng 350–560 m và nối được.
const distM = (a: { lon: number; lat: number }, b: { lon: number; lat: number }): number => {
  const R = 6371000;
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dp = ((b.lat - a.lat) * Math.PI) / 180;
  const dl = ((b.lon - a.lon) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export function defaultEmergencyPair(network: NetworkData): [string, string] {
  const b = network.nodes.filter((n) => n.boundary);
  const bset = new Set(b.map((n) => n.id));
  const byId = new Map(network.nodes.map((n) => [n.id, n]));
  const edgeById = new Map(network.edges.map((e) => [e.id, e]));
  const adj = new Map<string, Set<string>>();
  for (const m of network.movements) {
    const a = edgeById.get(m.fromEdge);
    const c = edgeById.get(m.toEdge);
    if (!a || !c) continue;
    const set = adj.get(a.from) ?? new Set<string>();
    set.add(c.to);
    adj.set(a.from, set);
  }
  const reachable = (a: string, z: string): boolean => {
    const seen = new Set([a]);
    const q = [a];
    while (q.length > 0) {
      const u = q.shift()!;
      if (u === z) return true;
      for (const v of adj.get(u) ?? []) if (!seen.has(v)) { seen.add(v); q.push(v); }
    }
    return false;
  };
  const orig = [...new Set(network.edges.filter((e) => bset.has(e.from) && !bset.has(e.to)).map((e) => e.from))].sort();
  const dest = [...new Set(network.edges.filter((e) => !bset.has(e.from) && bset.has(e.to)).map((e) => e.to))].sort();
  for (const a of orig) {
    for (const z of dest) {
      const na = byId.get(a);
      const nz = byId.get(z);
      if (!na || !nz || a === z) continue;
      const d = distM(na, nz);
      if (d > 350 && d < 560 && reachable(a, z)) return [a, z];
    }
  }
  return [orig[0] ?? b[0]?.id ?? '', dest[0] ?? b[1]?.id ?? ''];
}
