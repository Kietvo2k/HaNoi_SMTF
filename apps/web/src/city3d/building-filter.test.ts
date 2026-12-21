import { describe, expect, it } from 'vitest';
import { makeBuildingKeep } from './building-filter.ts';
import type { CityBuilding, CityRoad } from './city-types.ts';
import { PolyIndex } from './spatial.ts';

const bld = (i: number, cx: number, cy: number, s = 6): CityBuilding => ({
  i, p: [[cx - s, cy - s, cx + s, cy - s, cx + s, cy + s, cx - s, cy + s]], h: 10, q: 'estimated', t: 'gen', z: 0,
});
const bridge: CityRoad = { i: 1, k: 'rail', w: 3, p: [0, 0, 600, 0], b: 1, l: 1 };
const shortBridge: CityRoad = { i: 2, k: 'residential', w: 6, p: [0, 500, 40, 500], b: 1, l: 1 };
const lake = new PolyIndex([[[1000, 1000, 1200, 1000, 1200, 1200, 1000, 1200]]]);

describe('lọc nhà không thuộc về thành phố', () => {
  const keep = makeBuildingKeep([bridge, shortBridge], lake, { x0: -100, y0: -100, x1: 1500, y1: 1500 });
  it('bỏ khối "nhà" nằm trong nước (trụ cầu trong dữ liệu OSM)', () => {
    expect(keep(bld(1, 1100, 1100))).toBe(false);
  });
  it('bỏ khối nằm sát tim cầu dài; giữ khối cách xa cầu', () => {
    expect(keep(bld(2, 300, 4))).toBe(false);
    expect(keep(bld(3, 300, 60))).toBe(true);
  });
  it('cầu ngắn (dưới 150 m) không loại nhà ven đường', () => {
    expect(keep(bld(4, 20, 502))).toBe(true);
  });
  it('nhà trên cạn bình thường được giữ', () => {
    expect(keep(bld(5, 800, 800))).toBe(true);
  });
});
