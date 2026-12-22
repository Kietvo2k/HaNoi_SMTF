import { lonLatToLocal, type Origin } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { makeProjector, toScreen } from './projector.ts';

const origin: Origin = [105.8455, 21.0235];

/** Máy ảnh phối cảnh thật: nghiêng `pitch`, xoay `bearing`, nhìn vào (700, 600) từ khoảng cách `dist` m. */
const camera = (pitch: number, bearing: number, dist: number) => (ll: [number, number]): { x: number; y: number } => {
  const [x, y] = lonLatToLocal(origin, ll[0], ll[1]);
  const c = Math.cos(bearing);
  const s = Math.sin(bearing);
  const u = c * (x - 700) - s * (y - 600);
  const v = s * (x - 700) + c * (y - 600);
  const depth = dist + v * Math.sin(pitch);
  return { x: 720 + (1200 * u) / depth, y: 450 - (1200 * v * Math.cos(pitch)) / depth };
};

describe('projector phối cảnh', () => {
  it.each([[0, 0], [0.6, 0.4], [1.04, -2.1], [1.04, 3]])('nghiêng %f, xoay %f: điểm trên đường khớp bản đồ dưới 0,1 px', (pitch, bearing) => {
    const cam = camera(pitch, bearing, 1500);
    const p = makeProjector(origin, cam);
    for (const [x, y] of [[0, 0], [1400, 0], [700, 600], [150, 1100], [1300, 1200]] as const) {
      const lon = origin[0] + (x / 1000) * ((700 / 1000) / lonLatToLocal(origin, origin[0] + 0.001, origin[1])[0]);
      const lat = origin[1] + (y / 1000) * ((1000 * 0.001) / lonLatToLocal(origin, origin[0], origin[1] + 0.001)[1]);
      const [lx, ly] = lonLatToLocal(origin, lon, lat);
      const want = cam([lon, lat]);
      const got = toScreen(p, lx, ly);
      expect(Math.hypot(got[0] - want.x, got[1] - want.y)).toBeLessThan(0.1);
    }
  });
});
