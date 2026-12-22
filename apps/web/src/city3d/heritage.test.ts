import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CityBuilding, CityMeta, CityPoly } from './city-types.ts';
import { findIsland, makeHeritageHide, towerSites } from './heritage.ts';
import { inRing } from './spatial.ts';

const load = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../../../../data/hoan-kiem/city/${name}`, import.meta.url), 'utf8')) as T;
const water = load<CityPoly[]>('water.json');
const buildings = load<CityBuilding[]>('buildings.json');
const meta = load<CityMeta>('meta.json');
const ngocSon = meta.landmarks.find((l) => l.id === 'den-ngoc-son')!;

const centre = (b: CityBuilding): [number, number] => {
  const o = b.p[0]!;
  let x = 0;
  let y = 0;
  for (let i = 0; i < o.length; i += 2) { x += o[i]!; y += o[i + 1]!; }
  return [x / (o.length / 2), y / (o.length / 2)];
};

describe('di tích Hồ Gươm: ẩn nhà OSM sai và dựng lại', () => {
  const island = findIsland(water, [ngocSon.x, ngocSon.y]);
  it('tìm được đảo Ngọc là lỗ của mặt hồ, chứa tâm Đền Ngọc Sơn', () => {
    expect(island).not.toBeNull();
    expect(inRing(ngocSon.x, ngocSon.y, island!)).toBe(true);
  });
  it('không nhà OSM nào có tâm trong đảo Ngọc sau khi lọc', () => {
    const hide = makeHeritageHide(buildings, island!);
    const kept = buildings.filter((b) => !hide(b));
    expect(kept.length).toBeLessThan(buildings.length);
    for (const b of kept) {
      const [cx, cy] = centre(b);
      expect(inRing(cx, cy, island!), `nhà ${b.i}`).toBe(false);
    }
  });
  it('ẩn khối "Tháp Bút" bằng bê tông và khối vỏ vô danh chứa nó; chỉ ẩn vài khối', () => {
    const hide = makeHeritageHide(buildings, island!);
    const hidden = buildings.filter((b) => hide(b));
    expect(hidden.some((b) => b.n === 'Tháp Bút')).toBe(true);
    expect(hidden.some((b) => b.i === 1220021897)).toBe(true);
    expect(hidden.length).toBeLessThan(10);
  });
  it('vị trí Tháp Bút lấy từ dữ liệu, nằm ở bờ đông cách đảo > 60 m', () => {
    const t = towerSites(buildings);
    expect(t.pen).not.toBeNull();
    expect(t.pen![0]).toBeGreaterThan(780);
    expect(t.pen![0]).toBeLessThan(840);
  });
});
