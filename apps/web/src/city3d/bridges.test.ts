import { describe, expect, it } from 'vitest';
import { makeBridgeElevation } from './bridges.ts';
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
