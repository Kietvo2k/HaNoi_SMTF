import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GroundRoads } from './bridge-crossings.ts';
import { CLEARANCE_M, makeBridgeElevation } from './bridges.ts';
import type { CityRoad } from './city-types.ts';

const road = (i: number, k: string, b: 0 | 1, p: number[]): CityRoad => ({ i, k, w: 8, p, b, l: 0 });

describe('độ cao cầu', () => {
  const roads = [
    road(1, 'primary', 0, [-100, 0, 0, 0]),
    road(2, 'primary', 1, [0, 0, 150, 0]),
    road(3, 'primary', 1, [150, 0, 300, 0]),
    road(4, 'primary', 0, [300, 0, 400, 0]),
  ];
  const elev = makeBridgeElevation(roads);
  it('chạm đất ở hai đầu, cao nhất ở giữa, liên tục qua chỗ nối hai way', () => {
    expect(elev(roads[1]!, 0, 0)).toBeCloseTo(0, 3);
    expect(elev(roads[2]!, 300, 0)).toBeCloseTo(0, 3);
    const mid = elev(roads[1]!, 150, 0);
    expect(mid).toBeGreaterThan(3);
    expect(elev(roads[2]!, 150, 0)).toBeCloseTo(mid, 6);
  });
  it('đường thường ở mặt đất', () => {
    expect(elev(roads[0]!, -50, 0)).toBe(0);
  });
});

describe('cầu vượt qua đường bên dưới', () => {
  const roads = [
    road(1, 'primary', 0, [-100, 0, 0, 0]),
    road(2, 'primary', 1, [0, 0, 300, 0]),
    road(3, 'primary', 0, [300, 0, 400, 0]),
    road(5, 'tertiary', 0, [120, -80, 120, 2, 120, 80]), // đường chui, có đỉnh ngay dưới gầm cầu
  ];
  it('đường chui không kéo cầu xuống: đủ tĩnh không', () => {
    const elev = makeBridgeElevation(roads);
    expect(elev(roads[1]!, 120, 0)).toBeGreaterThanOrEqual(CLEARANCE_M - 0.01);
    expect(elev(roads[1]!, 0, 0)).toBeCloseTo(0, 3);
  });
  it('dữ liệu thật: cụm Chương Dương phía phố cổ đủ cao; toàn khu chỉ còn chỗ không đủ đoạn lấy đà', () => {
    const real = JSON.parse(readFileSync(new URL('../../../../data/hoan-kiem/city/roads.json', import.meta.url), 'utf8')) as CityRoad[];
    const ground = new GroundRoads(real);
    const elev = makeBridgeElevation(real, ground);
    const low: string[] = [];
    let n = 0;
    for (const r of real) {
      if (r.b !== 1) continue;
      for (const c of ground.crossings(r)) {
        n++;
        const h = elev(r, c.x, c.y);
        if (h < 5) low.push(`${r.i} ${r.n ?? r.k} ${Math.round(c.x)},${Math.round(c.y)}: ${h.toFixed(1)}`);
      }
    }
    expect(n).toBeGreaterThan(70);
    // Còn lại: đường ray ngang phố dài dưới 30 m, và chỗ dữ liệu hết cầu cách đường dưới 20 m.
    expect(low.length).toBeLessThanOrEqual(16);
    expect(low.filter((s) => /Chương Dương|Trần Quang Khải/.test(s) && !/ 20\d\d,/.test(s))).toEqual([]);
  });
});
