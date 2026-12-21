import { describe, expect, it } from 'vitest';
import type { CityRoad } from './city-types.ts';
import { scatterLamps, scatterTrees, walkLine, type ScatterInput } from './scatter.ts';
import { PolyIndex, RoadMask } from './spatial.ts';

const road: CityRoad = { i: 5, k: 'primary', w: 12, p: [0, 0, 400, 0], b: 0, l: 0 };
const base = (): ScatterInput => {
  const mask = new RoadMask(-50, -100, 450, 100);
  mask.stamp(road.p, 6);
  return {
    roads: [road], buildings: new PolyIndex([]), water: new PolyIndex([]), roadMask: mask,
    green: [], waterPolys: [], osmTrees: [], osmLamps: [], density: 1,
  };
};

describe('rải cây và đèn', () => {
  it('walkLine cách đều', () => {
    const w = walkLine([0, 0, 100, 0], 25);
    expect(w.map((p) => p[0])).toEqual([0, 25, 50, 75, 100]);
  });
  it('cây dọc đường không nằm trên lòng đường, ở hai bên, tất định', () => {
    const a = scatterTrees(base());
    expect(a.length).toBeGreaterThan(40);
    for (let i = 0; i < a.length; i += 4) expect(Math.abs(a[i + 1]!)).toBeGreaterThan(6);
    expect(Array.from(a)).toEqual(Array.from(scatterTrees(base())));
    const sides = new Set(Array.from({ length: a.length / 4 }, (_, k) => Math.sign(a[k * 4 + 1]!)));
    expect(sides.size).toBe(2);
  });
  it('không đặt cây trong nhà', () => {
    const inp = base();
    inp.buildings = new PolyIndex([[[-100, -100, 600, -100, 600, 100, -100, 100]]]);
    expect(scatterTrees(inp).length).toBe(0);
  });
  it('cột đèn dọc đường lớn, ngoài lòng đường', () => {
    const l = scatterLamps(base());
    expect(l.length / 3).toBeGreaterThan(8);
    for (let i = 0; i < l.length; i += 3) expect(Math.abs(l[i + 1]!)).toBeGreaterThan(6);
  });
  it('density thấp thì ít cây hơn', () => {
    const lo = base();
    lo.density = 0.3;
    expect(scatterTrees(lo).length).toBeLessThan(scatterTrees(base()).length);
  });
});
