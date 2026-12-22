import { describe, expect, it } from 'vitest';
import type { CityRoad } from './city-types.ts';
import { scatterLamps, scatterTrees, walkLine, type ScatterInput } from './scatter.ts';
import { buildDistanceField, sampleDistanceField } from './distance-field.ts';
import { treeClearanceM } from './road-edge.ts';
import { inRing, PolyIndex, RoadMask } from './spatial.ts';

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
  it('không cây nào có tâm trong polygon nước (mọi nguồn: OSM, ven đường, công viên, ven hồ, bụi bãi)', () => {
    // Mặt nước hình vành khuyên có đảo giữa, chồng lên đường, công viên, cây OSM và bãi sông.
    const outer = [120, -120, 220, -120, 220, 120, 120, 120];
    const hole = [160, -20, 160, 20, 180, 20, 180, -20]; // đảo giữa (đất), không phải nước
    const waterPolys = [{ i: 9, k: 'river', p: [outer, hole] }];
    const water = new PolyIndex(waterPolys.map((w) => w.p));
    const inp: ScatterInput = {
      roads: [
        { i: 8, k: 'primary', w: 10, p: [100, 0, 260, 0], b: 0, l: 0 }, // cắt ngang qua nước
        ...base().roads,
      ],
      buildings: new PolyIndex([]), water, roadMask: base().roadMask,
      green: [{ i: 7, k: 'park', p: [[130, -100, 210, -100, 210, 100, 130, 100]] }], // công viên trùm qua nước
      waterPolys,
      osmTrees: [170, 0, 170, 60, 170, -60, 140, 30, 250, 30], // có cây OSM trong nước, có cây trên đảo
      osmLamps: [], density: 1,
      bush: { df: buildDistanceField(water, { x0: 0, y0: -300, x1: 400, y1: 300, cell: 10, unit: 4 }), maxDist: 160 },
    };
    const pts = scatterTrees(inp);
    expect(pts.length).toBeGreaterThan(0);
    let onHole = 0;
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i]!;
      const north = -pts[i + 1]!;
      expect(water.has(x, north), `cây (${x.toFixed(1)}, ${north.toFixed(1)}) trong nước`).toBe(false);
      if (inRing(x, north, hole)) onHole++;
    }
    // Đảo giữa không phải nước: cây OSM trên đảo vẫn được giữ.
    expect(onHole).toBeGreaterThan(0);
  });
  it('tán cây không chìa ra lòng đường: tâm cách mép ≥ max(0,6R, R−1) theo tỉ lệ từng cây', () => {
    const inp = base();
    // Cây OSM sát mép lòng đường (w = 12 → mép ở |y| = 6), cả hai phía, và một cây xa mép 3 m.
    inp.osmTrees = [100, 6.4, 120, -6.9, 140, 7.5, 160, -8, 180, 9];
    const a = scatterTrees(inp);
    expect(a.length / 4).toBeGreaterThan(20);
    for (let i = 0; i < a.length; i += 4) {
      const edge = Math.abs(a[i + 1]!) - 6;
      expect(edge, `cây (${a[i]!.toFixed(1)}, ${a[i + 1]!.toFixed(1)}) tỉ lệ ${a[i + 2]!.toFixed(2)}`).toBeGreaterThanOrEqual(treeClearanceM(a[i + 2]!) - 1e-6);
    }
    // cây OSM cách mép 3 m vẫn được giữ
    let kept = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - 180) < 0.01 && Math.abs(Math.abs(a[i + 1]!) - 9) < 0.01) kept++;
    expect(kept).toBe(1);
  });
  it('cây trong công viên sát đường cũng không chìa tán ra lòng đường', () => {
    const inp = base();
    inp.roads = [road];
    inp.green = [{ i: 3, k: 'park', p: [[0, 6, 400, 6, 400, 60, 0, 60]] }];
    const a = scatterTrees(inp);
    let inPark = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 1]! < -6) inPark++;
      expect(Math.abs(a[i + 1]!) - 6).toBeGreaterThanOrEqual(treeClearanceM(a[i + 2]!) - 1e-6);
    }
    expect(inPark).toBeGreaterThan(5);
  });
});
