import { describe, expect, it } from 'vitest';
import { makeBridgeElevation } from './bridges.ts';
import type { CityRoad } from './city-types.ts';
import { buildDeckGrid, deckHeightAt } from './deck-height.ts';

const road = (i: number, k: string, b: 0 | 1, p: number[], w = 8): CityRoad => ({ i, k, w, p, b, l: 0 });

describe('cao độ mặt cầu cho xe bám cầu', () => {
  const roads = [
    road(1, 'primary', 0, [-100, 0, 0, 0]),
    road(2, 'primary', 1, [0, 0, 300, 0]),
    road(3, 'primary', 0, [300, 0, 400, 0]),
    road(4, 'footway', 1, [0, 100, 300, 100], 2),
  ];
  const elev = makeBridgeElevation(roads);
  const grid = buildDeckGrid(roads, elev, { x0: -50, y0: -50, x1: 350, y1: 150 }, 4);

  it('trên mặt cầu bằng cao độ cầu, ngoài cầu bằng 0', () => {
    expect(deckHeightAt(grid, 150, 0)).toBeCloseTo(elev(roads[1]!, 150, 0), 0);
    expect(deckHeightAt(grid, 150, 0)).toBeGreaterThan(3);
    expect(deckHeightAt(grid, 150, 30)).toBe(0);
    expect(deckHeightAt(grid, -40, 0)).toBe(0);
  });
  it('liên tục dọc dốc dẫn (độ dốc không quá 0,2 giữa hai ô kề nhau, không có bước nhảy)', () => {
    let prev = deckHeightAt(grid, 0, 0);
    for (let x = 4; x <= 300; x += 4) {
      const h = deckHeightAt(grid, x, 0);
      expect(Math.abs(h - prev)).toBeLessThan(0.8);
      prev = h;
    }
  });
  it('cầu đi bộ (xe không chạy) không đóng góp', () => {
    expect(deckHeightAt(grid, 150, 100)).toBe(0);
  });
  it('ngoài vùng lưới hoặc không có lưới thì 0', () => {
    expect(deckHeightAt(grid, 9999, 9999)).toBe(0);
    expect(deckHeightAt(null, 1, 1)).toBe(0);
  });
});
