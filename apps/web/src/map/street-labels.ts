import type { Basemap, NetworkData } from '@smtf/shared';

// Tên phố thật (OpenStreetMap) đặt dọc theo đường: nối các đoạn cùng tên thành tuyến dài để chữ có chỗ nằm,
// mỗi phố hai chiều chỉ giữ một tuyến nên không lặp tên.
type Pt = [number, number];
const RANK: Readonly<Record<string, number>> = { primary: 0, secondary: 1, tertiary: 2 };

export function streetLabelsToGeoJson(net: NetworkData) {
  const byName = new Map<string, Array<{ from: string; to: string; coords: Pt[] }>>();
  const rank = new Map<string, number>();
  const seen = new Set<string>();
  for (const e of net.edges) {
    const name = e.name.normalize('NFC').trim();
    if (name === '') continue;
    rank.set(name, Math.min(rank.get(name) ?? 9, RANK[e.highway] ?? 3));
    const key = [e.from, e.to].sort().join('|') + name;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = byName.get(name) ?? [];
    list.push({ from: e.from, to: e.to, coords: e.coords.map((c): Pt => [c[0], c[1]]) });
    byName.set(name, list);
  }
  const features = [...byName].flatMap(([name, parts]) => joinParts(parts).map((coordinates) => ({
    type: 'Feature' as const,
    properties: { name, rank: rank.get(name) ?? 3 },
    geometry: { type: 'LineString' as const, coordinates },
  })));
  return { type: 'FeatureCollection' as const, features };
}

function joinParts(parts: Array<{ from: string; to: string; coords: Pt[] }>): Pt[][] {
  const left = [...parts];
  const out: Pt[][] = [];
  while (left.length > 0) {
    const line = left.pop()!;
    for (let grew = true; grew;) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const p = left[i]!;
        const rev = [...p.coords].reverse();
        if (p.from === line.to) { line.coords = [...line.coords, ...p.coords.slice(1)]; line.to = p.to; }
        else if (p.to === line.to) { line.coords = [...line.coords, ...rev.slice(1)]; line.to = p.from; }
        else if (p.to === line.from) { line.coords = [...p.coords.slice(0, -1), ...line.coords]; line.from = p.from; }
        else if (p.from === line.from) { line.coords = [...rev.slice(0, -1), ...line.coords]; line.from = p.to; }
        else continue;
        left.splice(i, 1);
        grew = true;
        break;
      }
    }
    out.push(line.coords);
  }
  return out;
}

/** Một điểm duy nhất cho tên hồ: đặt theo đa giác thì MapLibre lặp tên ở mỗi ô bản đồ. */
export function lakeLabel(basemap: Basemap) {
  const lake = basemap.features.find((f) => f.properties.name === 'Hồ Hoàn Kiếm');
  const ring = (lake?.geometry.coordinates.flat(1) ?? []) as Pt[];
  const mid = (k: 0 | 1): number => (Math.min(...ring.map((p) => p[k])) + Math.max(...ring.map((p) => p[k]))) / 2;
  return {
    type: 'FeatureCollection' as const,
    features: ring.length === 0 ? [] : [{ type: 'Feature' as const, properties: { name: 'Hồ Hoàn Kiếm' }, geometry: { type: 'Point' as const, coordinates: [mid(0), mid(1)] } }],
  };
}
