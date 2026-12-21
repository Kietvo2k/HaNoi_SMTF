import { describe, expect, it } from 'vitest';
import type { CityRoad } from './city-types.ts';
import { scatterLamps, scatterTrees, walkLine, type ScatterInput } from './scatter.ts';
import { buildDistanceField, sampleDistanceField } from './distance-field.ts';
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
  it('cây OSM nằm trong lòng đường bị loại; không cây nào có tâm trong lòng đường', () => {
    const inp = base();
    inp.osmTrees = [200, 0, 200, 5, 200, -6]; // giữa đường và sát mép trong lòng đường (w12)
    const a = scatterTrees(inp);
    for (let i = 0; i < a.length; i += 4) expect(Math.abs(a[i + 1]!)).toBeGreaterThan(6);
    expect(scatterTrees(inp).length).toBeGreaterThan(0);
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
  it('bụi cây rải ở bãi sông (cách nước ≤ 420 m), không trong nước/nhà/lòng đường, tất định', () => {
    const river = new PolyIndex([[[0, -2000, 300, -2000, 300, 2000, 0, 2000]]]);
    const df = buildDistanceField(river, { x0: -1000, y0: -2000, x1: 1000, y1: 2000, cell: 20, unit: 4 });
    const withBush = (): ScatterInput => ({ ...base(), roads: [], water: river, bush: { df, maxDist: 420 } });
    const a = scatterTrees(withBush());
    const bushes: number[][] = [];
    for (let i = 0; i < a.length; i += 4) if (a[i + 3] === 3) bushes.push([a[i]!, -a[i + 1]!]);
    expect(bushes.length).toBeGreaterThan(200);
    for (const [x, y] of bushes) {
      expect(river.has(x!, y!)).toBe(false);
      expect(sampleDistanceField(df, x!, y!)).toBeLessThanOrEqual(430);
    }
    expect(Array.from(a)).toEqual(Array.from(scatterTrees(withBush())));
    const noBush = withBush();
    delete noBush.bush;
    const none = scatterTrees(noBush);
    expect(Array.from(none).filter((_, i) => i % 4 === 3 && none[i] === 3).length).toBe(0);
  });
});
