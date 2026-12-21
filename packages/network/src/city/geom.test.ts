import { describe, expect, it } from 'vitest';
import { centroid, clipPolygonRect, clipPolylineRect, pointInRing, ringArea, round1 } from './geom.ts';

const sq: Array<[number, number]> = [[0, 0], [10, 0], [10, 10], [0, 10]];

describe('hình học thành phố', () => {
  it('diện tích có dấu và tâm', () => {
    expect(ringArea(sq)).toBeCloseTo(100);
    expect(ringArea([...sq].reverse())).toBeCloseTo(100);
    expect(centroid(sq)).toEqual([5, 5]);
  });
  it('điểm trong vòng', () => {
    expect(pointInRing(5, 5, sq)).toBe(true);
    expect(pointInRing(15, 5, sq)).toBe(false);
  });
  it('làm tròn 0,1 m', () => {
    expect(round1(1.2345)).toBe(1.2);
    expect(round1(-3.96)).toBe(-4);
  });
  it('cắt đa giác theo khung chữ nhật', () => {
    const out = clipPolygonRect(sq, [5, -5, 20, 20]);
    expect(ringArea(out)).toBeCloseTo(50);
    expect(clipPolygonRect(sq, [20, 20, 30, 30])).toEqual([]);
  });
  it('cắt đường gấp khúc thành các đoạn nằm trong khung', () => {
    const out = clipPolylineRect([[-5, 5], [5, 5], [5, 25], [8, 25], [8, 5]], [0, 0, 10, 10]);
    expect(out.length).toBe(2);
    expect(out[0]![0]).toEqual([0, 5]);
    expect(out[1]!.at(-1)).toEqual([8, 5]);
  });
});
