import { localToLonLat, M_PER_DEG_LAT } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import {
  EARTH_RADIUS_M, localMetersToMercatorRelative, lonLatToMercator, mercatorPerLocalMeter,
  mercatorX, mercatorY, mercatorZ,
} from './mercator.ts';

const ORIGIN = [105.85, 21.03] as const;

describe('toạ độ địa lý → toạ độ Mercator của MapLibre', () => {
  it('tâm thế giới (0, 0) là (0.5, 0.5), z = 0', () => {
    expect(lonLatToMercator(0, 0)).toEqual([0.5, 0.5, 0]);
    expect(lonLatToMercator(180, 0)[0]).toBe(1);
    expect(lonLatToMercator(-180, 0)[0]).toBe(0);
  });

  it('khớp công thức Web Mercator của MapLibre tại Hồ Gươm', () => {
    const [x, y, z] = lonLatToMercator(105.8532462, 21.0254887, 10);
    expect(x).toBeCloseTo(0.794036795, 9);
    expect(y).toBeCloseTo(0.44023912400335613, 12);
    // z = độ cao / vòng kinh tuyến tại vĩ độ điểm đó.
    const circ = 2 * Math.PI * EARTH_RADIUS_M * Math.cos((21.0254887 * Math.PI) / 180);
    expect(z).toBeCloseTo(10 / circ, 15);
    expect(mercatorX(105.8532462)).toBe(x);
    expect(mercatorY(21.0254887)).toBe(y);
    expect(mercatorZ(10, 21.0254887)).toBe(z);
  });

  it('độ cao dương đi lên, vĩ độ tăng thì y Mercator giảm (y hướng xuống)', () => {
    expect(lonLatToMercator(105.85, 21.04)[1]).toBeLessThan(lonLatToMercator(105.85, 21.02)[1]);
    expect(lonLatToMercator(105.85, 21.03, 20)[2]).toBeGreaterThan(0);
  });

  it('mét cục bộ quanh gốc → Mercator tương đối khớp MapLibre (đông tăng x, bắc giảm y)', () => {
    const u = mercatorPerLocalMeter(ORIGIN[1]);
    expect(u).toBeCloseTo(1 / (360 * M_PER_DEG_LAT * Math.cos((ORIGIN[1] * Math.PI) / 180)), 15);

    const anchor = lonLatToMercator(ORIGIN[0], ORIGIN[1], 0);
    const east = localMetersToMercatorRelative(ORIGIN, 100, 0, 0);
    const eastLonLat = localToLonLat(ORIGIN, 100, 0);
    const eastExact = lonLatToMercator(eastLonLat[0], eastLonLat[1], 0);
    expect(anchor[0] + east[0]).toBeCloseTo(eastExact[0], 10);
    expect(anchor[1] + east[1]).toBeCloseTo(eastExact[1], 10);
    expect(east[0]).toBeGreaterThan(0);
    expect(east[1]).toBe(0);

    const north = localMetersToMercatorRelative(ORIGIN, 0, 100, 0);
    const northLonLat = localToLonLat(ORIGIN, 0, 100);
    const northExact = lonLatToMercator(northLonLat[0], northLonLat[1], 0);
    expect(anchor[0] + north[0]).toBeCloseTo(northExact[0], 10);
    expect(anchor[1] + north[1]).toBeCloseTo(northExact[1], 9);
    expect(north[1]).toBeLessThan(0);
  });

  it('độ cao cục bộ đổi sang z Mercator theo cùng tỉ lệ, không NaN', () => {
    const up = localMetersToMercatorRelative(ORIGIN, 0, 0, 12);
    expect(up[0]).toBe(0);
    expect(up[1]).toBe(0);
    expect(up[2]).toBeCloseTo(12 * mercatorPerLocalMeter(ORIGIN[1]), 15);
    expect(up[2]).toBeCloseTo(mercatorZ(12, ORIGIN[1]), 9);
    for (const v of [...lonLatToMercator(ORIGIN[0], ORIGIN[1], 5), ...up]) expect(Number.isFinite(v)).toBe(true);
  });
});
