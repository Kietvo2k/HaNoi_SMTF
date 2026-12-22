import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CityBuilding, CityMeta, CityPoly } from './city-types.ts';
import { findIsland, towerSites } from './heritage.ts';
import { MeshBuilder } from './mesh-builder.ts';
import { inRing } from './spatial.ts';
import { addInkStand, addIslandTemple, addPenTower, HALL_TOP_M, PEN_TIERS } from './temple-model.ts';

const load = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../../../../data/hoan-kiem/city/${name}`, import.meta.url), 'utf8')) as T;
const water = load<CityPoly[]>('water.json');
const buildings = load<CityBuilding[]>('buildings.json');
const meta = load<CityMeta>('meta.json');
const ngocSon = meta.landmarks.find((l) => l.id === 'den-ngoc-son')!;
const island = findIsland(water, [ngocSon.x, ngocSon.y])!;
const pen = towerSites(buildings).pen!;

const bounds = (mb: MeshBuilder): { minY: number; maxY: number; xs: number[]; ns: number[] } => {
  const xs: number[] = [];
  const ns: number[] = [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < mb.pos.length; i += 3) {
    xs.push(mb.pos[i]!);
    ns.push(-mb.pos[i + 2]!);
    minY = Math.min(minY, mb.pos[i + 1]!);
    maxY = Math.max(maxY, mb.pos[i + 1]!);
  }
  return { minY, maxY, xs, ns };
};

describe('đền Ngọc Sơn procedural', () => {
  const mb = new MeshBuilder(true);
  addIslandTemple(mb, island);
  const b = bounds(mb);
  it('có hình và thấp: mái cao 6–8 m, không chìm dưới đất', () => {
    expect(mb.triangles).toBeGreaterThan(200);
    expect(b.maxY).toBeGreaterThan(5.8);
    expect(b.maxY).toBeLessThanOrEqual(8);
    expect(b.minY).toBeGreaterThanOrEqual(0);
  });
  it('mọi đỉnh nằm trong vòng đảo', () => {
    for (let i = 0; i < b.xs.length; i++) expect(inRing(b.xs[i]!, b.ns[i]!, island), `đỉnh ${i}`).toBe(true);
  });
  it('tất định: dựng hai lần cho cùng kết quả', () => {
    const again = new MeshBuilder(true);
    addIslandTemple(again, island);
    expect(again.pos).toEqual(mb.pos);
  });
});

describe('Tháp Bút và Đài Nghiên', () => {
  it('tháp thon cao ~9 m, 5 tầng, chân rộng dưới 4 m', () => {
    expect(PEN_TIERS).toBe(5);
    const t = new MeshBuilder(true);
    addPenTower(t, pen);
    const b = bounds(t);
    expect(b.maxY).toBeGreaterThan(8.5);
    expect(b.maxY).toBeLessThan(9.6);
    expect(Math.max(...b.xs) - Math.min(...b.xs)).toBeLessThan(4);
    expect(Math.min(...b.xs)).toBeGreaterThan(pen[0] - 3);
  });
  it('Đài Nghiên thấp hơn 4,5 m', () => {
    const d = new MeshBuilder(true);
    addInkStand(d, [pen[0] - 9, pen[1] + 3]);
    const b = bounds(d);
    expect(d.triangles).toBeGreaterThan(20);
    expect(b.maxY).toBeGreaterThan(2.5);
    expect(b.maxY).toBeLessThan(4.5);
  });
});

describe('cao độ nóc đền khớp hằng số dùng để neo nhãn', () => {
  it('đỉnh mô hình đảo = HALL_TOP_M', () => {
    const mb = new MeshBuilder(true);
    addIslandTemple(mb, island);
    expect(Math.max(...Array.from({ length: mb.pos.length / 3 }, (_, i) => mb.pos[i * 3 + 1]!))).toBeCloseTo(HALL_TOP_M, 2);
  });
});
