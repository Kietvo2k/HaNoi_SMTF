import type { CityRoad } from './city-types.ts';

const key = (x: number, y: number): string => `${Math.round(x)},${Math.round(y)}`;
const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

export const MAX_DECK_H_M = 9;
const RAMP_SEARCH_M = 160;

/**
 * Độ cao mặt cầu: các way cầu nối đầu mút thành một cầu; độ cao tối đa theo tổng chiều dài, và dốc dần
 * (smoothstep) theo khoảng cách tới điểm chạm đất (đầu mút của đường không phải cầu).
 */
export function makeBridgeElevation(roads: readonly CityRoad[]): (r: CityRoad, x: number, y: number) => number {
  const bridges = roads.filter((r) => r.b === 1);
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let c = k;
    while ((parent.get(c) ?? c) !== c) c = parent.get(c)!;
    parent.set(k, c);
    return c;
  };
  const ends = (r: CityRoad): [string, string] => [key(r.p[0]!, r.p[1]!), key(r.p.at(-2)!, r.p.at(-1)!)];
  for (const r of bridges) {
    const [a, b] = ends(r);
    parent.set(find(a), find(b));
  }
  const length = new Map<string, number>();
  for (const r of bridges) {
    let l = 0;
    for (let i = 2; i < r.p.length; i += 2) l += Math.hypot(r.p[i]! - r.p[i - 2]!, r.p[i + 1]! - r.p[i - 1]!);
    const c = find(ends(r)[0]);
    length.set(c, (length.get(c) ?? 0) + l);
  }
  const cell = 40;
  const anchors = new Map<string, Array<[number, number]>>();
  for (const r of roads) {
    if (r.b === 1 || r.k === 'rail') continue;
    for (const i of [0, r.p.length - 2]) {
      const k = `${Math.floor(r.p[i]! / cell)},${Math.floor(r.p[i + 1]! / cell)}`;
      const list = anchors.get(k) ?? [];
      list.push([r.p[i]!, r.p[i + 1]!]);
      anchors.set(k, list);
    }
  }
  const nearest = (x: number, y: number): number => {
    let best = RAMP_SEARCH_M;
    const n = Math.ceil(RAMP_SEARCH_M / cell);
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let gx = cx - n; gx <= cx + n; gx++) {
      for (let gy = cy - n; gy <= cy + n; gy++) {
        for (const a of anchors.get(`${gx},${gy}`) ?? []) best = Math.min(best, Math.hypot(a[0] - x, a[1] - y));
      }
    }
    return best;
  };
  return (r, x, y) => {
    if (r.b !== 1) return 0;
    const total = length.get(find(ends(r)[0])) ?? 0;
    const hmax = total < 30 ? 0.5 : Math.min(MAX_DECK_H_M, 2 + total * 0.012);
    const ramp = Math.max(8, hmax * 12);
    return hmax * smooth(nearest(x, y) / ramp);
  };
}
