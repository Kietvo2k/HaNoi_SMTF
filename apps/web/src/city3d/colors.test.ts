import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildingColor, ROOF_TILE_KEYS } from './colors.ts';
import type { CityBuilding } from './city-types.ts';

const area = (o: readonly number[]): number => {
  let s = 0;
  const n = o.length / 2;
  for (let i = 0; i < n; i++) s += o[i * 2]! * o[((i + 1) % n) * 2 + 1]! - o[((i + 1) % n) * 2]! * o[i * 2 + 1]!;
  return Math.abs(s) / 2;
};

describe('bảng màu nhà', () => {
  const data = JSON.parse(readFileSync(new URL('../../../../data/hoan-kiem/city/buildings.json', import.meta.url), 'utf8')) as CityBuilding[];
  const colors = data.map((b) => buildingColor(b.i, b.t, b.z, b.h, area(b.p[0]!)));

  it('không màu tường hay màu mái nào chiếm quá 30% số nhà', () => {
    for (const pick of [(c: (typeof colors)[number]) => c.wallKey, (c: (typeof colors)[number]) => c.roofKey]) {
      const count = new Map<string, number>();
      for (const c of colors) count.set(pick(c), (count.get(pick(c)) ?? 0) + 1);
      const top = Math.max(...count.values()) / colors.length;
      expect(top).toBeLessThan(0.3);
      expect(count.size).toBeGreaterThanOrEqual(10);
    }
  });

  it('tất định theo id', () => {
    expect(buildingColor(77, 'gen', 1, 12, 80)).toEqual(buildingColor(77, 'gen', 1, 12, 80));
  });

  it('nhà lớn ở phố cổ không có mái ngói đỏ', () => {
    for (let id = 1; id < 300; id++) expect(ROOF_TILE_KEYS.has(buildingColor(id, 'gen', 1, 14, 900).roofKey)).toBe(false);
  });

  it('khu Pháp dùng cửa chớp, nhà kính dùng mặt dựng kính, còn lại cửa sổ thường', () => {
    expect(buildingColor(5, 'gen', 2, 12, 120).windowKind).toBe(2);
    expect(buildingColor(5, 'com', 0, 55, 900).windowKind).toBe(3);
    expect(buildingColor(5, 'gen', 0, 10, 60).windowKind).toBe(1);
  });

  it('nhà kính (cao tầng) là một phần nhỏ, không phải đa số', () => {
    const glass = colors.filter((c) => c.windowKind === 3).length / colors.length;
    expect(glass).toBeLessThan(0.05);
  });
});
