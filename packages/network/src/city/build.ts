import { lonLatToLocal } from '@smtf/shared';
import { centroid, clipPolygonRect, clipPolylineRect, pointInRing, ringArea, round1, type Pt, type Rect } from './geom.ts';
import { buildingHeight } from './height.ts';
import { findLandmarks } from './landmarks.ts';
import { assembleRings } from './rings.ts';
import { roadWidth } from './roads.ts';
import type { CityBuilding, CityData, CityPoly, CityRoad, LatLon, RawElement } from './types.ts';

export type { CityData, RawElement } from './types.ts';

export interface CityOptions {
  origin: [number, number];
  bbox: [number, number, number, number];
  fetchedAt: string;
}

const MIN_AREA_M2 = 8;
const POD_COVER = 0.25;
const POD_MAX_H = 9;
const ZONES: Array<{ id: number; name: string; bbox: [number, number, number, number] }> = [
  { id: 1, name: 'Phố cổ (xấp xỉ)', bbox: [105.846, 21.03, 105.857, 21.041] },
  { id: 2, name: 'Phố Pháp / thuộc địa (xấp xỉ)', bbox: [105.848, 21.016, 105.864, 21.027] },
];
const SKIP_HIGHWAY = new Set(['proposed', 'construction', 'platform', 'bus_stop', 'elevator', 'corridor', 'raceway', 'services', 'rest_area']);
const RAIL = new Set(['rail', 'light_rail', 'tram']);
const BUILDING_CLASS: Array<[RegExp, string]> = [
  [/^(house|detached|semidetached_house|terrace|residential|bungalow|villa)$/, 'house'],
  [/^(apartments|dormitory)$/, 'apt'],
  [/^(commercial|retail|office|hotel|supermarket|kiosk)$/, 'com'],
  [/^(industrial|warehouse|factory|manufacture)$/, 'ind'],
  [/^(church|cathedral|temple|pagoda|chapel|mosque|shrine|religious)$/, 'rel'],
  [/^(public|civic|government|school|university|college|hospital|theatre|museum|train_station|kindergarten)$/, 'pub'],
  [/^(roof|shed|garage|garages|hut|cabin|service|carport|container|greenhouse|toilets)$/, 'minor'],
];
const classOf = (v: string): string => BUILDING_CLASS.find(([re]) => re.test(v))?.[1] ?? 'gen';

const flat = (r: readonly Pt[]): number[] => r.flatMap((p) => [round1(p[0]), round1(p[1])]);

export function buildCity(input: readonly RawElement[], opt: CityOptions): CityData {
  const els = [...input].sort((a, b) => (a.type === b.type ? a.id - b.id : a.type < b.type ? -1 : 1));
  const proj = (lon: number, lat: number): Pt => lonLatToLocal(opt.origin, lon, lat);
  const [x0, y0] = proj(opt.bbox[0], opt.bbox[1]);
  const [x1, y1] = proj(opt.bbox[2], opt.bbox[3]);
  const rect: Rect = [x0, y0, x1, y1];
  const inBox = (p: Pt): boolean => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
  const toLocal = (g: readonly LatLon[]): Pt[] => g.map((q) => proj(q.lon, q.lat));
  const open = (r: Pt[]): Pt[] => (r.length > 1 && r[0]![0] === r.at(-1)![0] && r[0]![1] === r.at(-1)![1] ? r.slice(0, -1) : r);

  /** Đa giác (vòng ngoài + lỗ) của way/relation. */
  const polygons = (el: RawElement): Pt[][][] => {
    if (el.type === 'way') {
      const r = open(toLocal(el.geometry ?? []));
      return r.length >= 3 ? [[r]] : [];
    }
    const ringsOf = (inner: boolean): Pt[][] => assembleRings(
      (el.members ?? []).filter((m) => m.type === 'way' && (m.role === 'inner') === inner && m.geometry).map((m) => toLocal(m.geometry!)),
    );
    const inners = ringsOf(true);
    return ringsOf(false).map((o) => [o, ...inners.filter((h) => pointInRing(h[0]![0], h[0]![1], o))]);
  };

  const zoneOf = (c: Pt): number => {
    for (const z of ZONES) {
      const [a, b] = proj(z.bbox[0], z.bbox[1]);
      const [c2, d] = proj(z.bbox[2], z.bbox[3]);
      if (c[0] >= a && c[0] <= c2 && c[1] >= b && c[1] <= d) return z.id;
    }
    return 0;
  };

  const clipPoly = (poly: Pt[][]): Pt[][] | null => {
    const outer = clipPolygonRect(poly[0]!, rect);
    if (outer.length < 3) return null;
    return [outer, ...poly.slice(1).map((h) => clipPolygonRect(h, rect)).filter((h) => h.length >= 3)];
  };

  const buildings: CityBuilding[] = [];
  const rings = new Map<CityBuilding, Pt[]>();
  const parts: Array<{ c: Pt; area: number }> = [];
  const parents: CityBuilding[] = [];
  const roads: CityRoad[] = [];
  const water: CityPoly[] = [];
  const green: CityPoly[] = [];
  const trees: number[] = [];
  const lamps: number[] = [];

  for (const el of els) {
    const t = el.tags ?? {};
    if (el.type === 'node') {
      if (el.lat === undefined || el.lon === undefined) continue;
      const p = proj(el.lon, el.lat);
      if (!inBox(p)) continue;
      if (t.natural === 'tree') trees.push(round1(p[0]), round1(p[1]));
      else if (t.highway === 'street_lamp') lamps.push(round1(p[0]), round1(p[1]));
      continue;
    }
    if (t.building || t['building:part']) {
      for (const poly of polygons(el)) {
        const area = ringArea(poly[0]!) - poly.slice(1).reduce((s, h) => s + ringArea(h), 0);
        const c = centroid(poly[0]!);
        if (area < MIN_AREA_M2 || !inBox(c)) continue;
        const { h, q } = buildingHeight(t, area, el.id);
        const b: CityBuilding = { i: el.id, p: poly.map(flat), h, q, t: classOf(t.building ?? t['building:part'] ?? 'yes'), z: zoneOf(c) };
        const min = Number.parseFloat(t.min_height ?? '');
        if (Number.isFinite(min) && min > 0 && min < h) b.min = min;
        if (t.name) b.n = t.name;
        if (t['roof:shape']) b.roof = t['roof:shape'];
        buildings.push(b);
        if (t.building) {
          parents.push(b);
          rings.set(b, poly[0]!);
        } else parts.push({ c, area });
      }
      continue;
    }
    if (t.highway || (t.railway && RAIL.has(t.railway))) {
      if (el.type !== 'way' || !el.geometry) continue;
      if (t.tunnel && t.tunnel !== 'no') continue;
      if (t.highway && (SKIP_HIGHWAY.has(t.highway) || t.footway === 'sidewalk')) continue;
      const k = t.highway ? (t.footway === 'crossing' ? 'crossing' : t.highway.replace(/_link$/, '')) : 'rail';
      const w = t.highway ? roadWidth(t) : 3;
      const layer = Number.parseInt(t.layer ?? '0', 10) || 0;
      const bridge = t.bridge && t.bridge !== 'no' ? 1 : 0;
      for (const seg of clipPolylineRect(toLocal(el.geometry), rect)) {
        const r: CityRoad = { i: el.id, k, w, p: flat(seg), b: bridge, l: layer };
        if (t.oneway === 'yes' || t.oneway === '-1' || t.junction === 'roundabout') r.o = 1;
        if (t.name) r.n = t.name;
        roads.push(r);
      }
      continue;
    }
    const isWater = t.natural === 'water' || !!t.water || t.waterway === 'riverbank' || t.landuse === 'reservoir';
    const gk = t.leisure === 'park' || t.leisure === 'garden' || t.landuse === 'recreation_ground' ? 'park'
      : t.landuse === 'grass' ? 'grass' : t.landuse === 'forest' || t.natural === 'wood' || t.natural === 'scrub' ? 'wood' : null;
    if (!isWater && !gk) continue;
    for (const poly of polygons(el)) {
      const clipped = clipPoly(poly);
      if (!clipped) continue;
      const item: CityPoly = { i: el.id, p: clipped.map(flat) };
      if (t.name) item.n = t.name;
      if (isWater) water.push(t.water === 'river' || t.waterway === 'riverbank' ? { ...item, k: 'river' } : item);
      else green.push({ ...item, k: gk! });
    }
  }

  // Nhà cha có building:part phủ > 25% diện tích thì hạ thành bệ ≤ 9 m (tránh khối đôi).
  const cell = 100;
  const grid = new Map<string, Array<{ c: Pt; area: number }>>();
  for (const p of parts) {
    const key = `${Math.floor(p.c[0] / cell)},${Math.floor(p.c[1] / cell)}`;
    const list = grid.get(key) ?? [];
    list.push(p);
    grid.set(key, list);
  }
  for (const b of parents) {
    const ring = rings.get(b)!;
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    let cover = 0;
    for (let gx = Math.floor(Math.min(...xs) / cell); gx <= Math.floor(Math.max(...xs) / cell); gx++) {
      for (let gy = Math.floor(Math.min(...ys) / cell); gy <= Math.floor(Math.max(...ys) / cell); gy++) {
        for (const p of grid.get(`${gx},${gy}`) ?? []) if (pointInRing(p.c[0], p.c[1], ring)) cover += p.area;
      }
    }
    if (cover > ringArea(ring) * POD_COVER) {
      b.h = Math.min(b.h, POD_MAX_H);
      b.pod = 1;
    }
  }

  const quality: Record<string, number> = { height: 0, levels: 0, estimated: 0 };
  for (const b of buildings) quality[b.q] = (quality[b.q] ?? 0) + 1;
  return {
    buildings, roads, water, green, trees, lamps,
    meta: {
      source: '© OpenStreetMap contributors (ODbL), tải qua Overpass API',
      license: 'ODbL 1.0',
      fetchedAt: opt.fetchedAt,
      bbox: opt.bbox,
      origin: opt.origin,
      boundsM: [round1(x0), round1(y0), round1(x1), round1(y1)],
      counts: {
        buildings: buildings.length, roads: roads.length, bridges: roads.filter((r) => r.b).length,
        water: water.length, green: green.length, trees: trees.length / 2, lamps: lamps.length / 2,
      },
      buildingQuality: quality,
      rules: {
        height: 'height; else building:levels × 3,2 m; else ước theo diện tích (<40 m²: 7,5; <120: 10,5; <400: 14; <1200: 18; còn lại 25) ± 1,3 m tất định theo id',
        pod: 'nhà cha có building:part phủ > 25% diện tích bị hạ thành bệ ≤ 9 m (cờ pod)',
        minArea: `bỏ nhà < ${MIN_AREA_M2} m²; giữ nhà có tâm trong bbox`,
        roadWidth: 'width; else lanes × 3,25 m; else bảng theo lớp highway (link × 0,7)',
        skipped: 'bỏ đường hầm, đường đang xây/đề xuất, footway=sidewalk',
        coords: 'mét cục bộ (x Đông, y Bắc), gốc = góc tây-nam bbox mạng sim, làm tròn 0,1 m',
      },
      zones: ZONES,
      landmarks: findLandmarks(els, proj),
    },
  };
}
