import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeBridgeElevation } from './bridges.ts';
import type { CityBuilding, CityMeta, CityPoly, CityRoad } from './city-types.ts';
import { findIsland } from './heritage.ts';
import { labelAnchors, type LabelAnchor } from './label-anchors.ts';
import { inRing } from './spatial.ts';
import { HALL_TOP_M } from './temple-model.ts';

const load = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../../../../data/hoan-kiem/city/${name}`, import.meta.url), 'utf8')) as T;
const water = load<CityPoly[]>('water.json');
const buildings = load<CityBuilding[]>('buildings.json');
const roads = load<CityRoad[]>('roads.json');
const meta = load<CityMeta>('meta.json');
const island = findIsland(water, [meta.landmarks.find((l) => l.id === 'den-ngoc-son')!.x, meta.landmarks.find((l) => l.id === 'den-ngoc-son')!.y]);
const elev = makeBridgeElevation(roads);
const anchors = labelAnchors({ landmarks: meta.landmarks, buildings, roads, island, elev });
const get = (id: string): LabelAnchor => anchors.find((a) => a.id === id)!;

const distToPolyline = (p: readonly number[], x: number, y: number): number => {
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, bx = p[i + 2]!, by = p[i + 3]!;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
};

describe('neo nhãn địa danh vào đúng đối tượng', () => {
  it('có đủ nhãn cho mọi địa danh, toạ độ hữu hạn', () => {
    expect(anchors.length).toBe(meta.landmarks.length);
    for (const a of anchors) for (const v of [a.x, a.y, a.h]) expect(Number.isFinite(v)).toBe(true);
  });
  it('Đền Ngọc Sơn: neo trong vòng đảo, cao hơn mái đền ~3 m', () => {
    const a = get('den-ngoc-son');
    expect(island).not.toBeNull();
    expect(inRing(a.x, a.y, island!)).toBe(true);
    expect(a.h).toBeGreaterThanOrEqual(HALL_TOP_M + 2.5);
    expect(a.h).toBeLessThanOrEqual(HALL_TOP_M + 3.5);
  });
  it('Cầu Thê Húc: neo trên tim cầu, khoảng giữa nhịp, cao hơn mặt cầu ~3 m', () => {
    const a = get('cau-the-huc');
    const br = roads.find((r) => r.i === 9566542 && r.b === 1)!;
    expect(distToPolyline(br.p, a.x, a.y)).toBeLessThan(1);
    const [x0, y0, x1, y1] = [br.p[0]!, br.p[1]!, br.p[br.p.length - 2]!, br.p[br.p.length - 1]!];
    const t = ((a.x - x0) * (x1 - x0) + (a.y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2);
    expect(t).toBeGreaterThan(0.35);
    expect(t).toBeLessThan(0.65);
    expect(a.h - elev(br, a.x, a.y)).toBeGreaterThanOrEqual(2.5);
    expect(a.h - elev(br, a.x, a.y)).toBeLessThanOrEqual(3.5);
  });
  it('địa danh là một toà nhà OSM: neo trong mặt bằng toà đó, cao hơn mái ~3 m', () => {
    let n = 0;
    for (const l of meta.landmarks) {
      if (l.id === 'den-ngoc-son') continue; // khối OSM này bị ẩn, đền dựng tay (test riêng ở trên)
      const id = Number(/^way\/(\d+)$/.exec(l.src)?.[1]);
      const b = buildings.find((x) => x.i === id);
      if (!b) continue;
      const a = get(l.id);
      n++;
      expect(inRing(a.x, a.y, b.p[0]!), l.id).toBe(true);
      expect(a.h, l.id).toBeGreaterThanOrEqual(b.h + 2.5);
      expect(a.h, l.id).toBeLessThanOrEqual(60); // có thể có phần nhà cao hơn khối chính trong cùng mặt bằng
    }
    expect(n).toBeGreaterThanOrEqual(5);
  });
  it('cầu Long Biên: neo trên tim cầu', () => {
    const a = get('cau-long-bien');
    const br = roads.filter((r) => r.b === 1 && r.n === 'Cầu Long Biên');
    expect(br.length).toBeGreaterThan(0);
    expect(Math.min(...br.map((r) => distToPolyline(r.p, a.x, a.y)))).toBeLessThan(1);
  });
});
