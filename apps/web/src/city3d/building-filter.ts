import type { CityBuilding, CityRoad } from './city-types.ts';
import { RoadMask, type PolyIndex } from './spatial.ts';

// Dữ liệu OSM có "nhà" là trụ/tháp cầu nằm trong lòng sông hoặc đè lên tim cầu dài; cầu đã tự dựng trụ nên bỏ các khối đó.
const MIN_BRIDGE_M = 150;
const CORRIDOR_HALF_M = 9;

const bridgeLength = (p: readonly number[]): number => {
  let l = 0;
  for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!);
  return l;
};

export function makeBuildingKeep(
  roads: readonly CityRoad[], water: PolyIndex, box: { x0: number; y0: number; x1: number; y1: number },
): (b: CityBuilding) => boolean {
  const mask = new RoadMask(box.x0, box.y0, box.x1, box.y1, 3);
  for (const r of roads) if (r.b === 1 && r.k !== 'footway' && r.k !== 'steps' && bridgeLength(r.p) >= MIN_BRIDGE_M) mask.stamp(r.p, CORRIDOR_HALF_M);
  return (b) => {
    const o = b.p[0]!;
    let cx = 0;
    let cy = 0;
    const n = o.length / 2;
    for (let i = 0; i < n; i++) { cx += o[i * 2]!; cy += o[i * 2 + 1]!; }
    cx /= n;
    cy /= n;
    return !water.has(cx, cy) && !mask.has(cx, cy);
  };
}
