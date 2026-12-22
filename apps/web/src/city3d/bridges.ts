import { GroundRoads } from './bridge-crossings.ts';
import type { CityRoad } from './city-types.ts';

const key = (x: number, y: number): string => `${Math.round(x)},${Math.round(y)}`;
const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

export const MAX_DECK_H_M = 9;
export const CLEARANCE_M = 5.2;      // mặt cầu cao hơn đường bên dưới; trừ bản mặt dày 1–2 m vẫn đủ xe buýt 3 m chui qua
const CROSSING_DECK_H_M = 6.5;       // cầu có vượt đường thì phải cao ít nhất chừng này ở giữa
const MIN_RAMP_M = 45;               // dốc dẫn cho xe không ngắn hơn, để không dựng đứng
const MIN_STAIR_M = 8;               // cầu đi bộ lên bằng thang
const FOOT = new Set(['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'crossing']);

interface Landing { x: number; y: number; ramp: number }
interface Bridge { h: number; landings: Landing[] }

/** Vị trí t để smooth(t) = v (chia đôi). */
function unsmooth(v: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (smooth(m) < v) lo = m;
    else hi = m;
  }
  return hi;
}

/**
 * Độ cao mặt cầu. Các way cầu nối đầu mút thành một cầu. Cầu chỉ hạ xuống ở điểm chạm đất THẬT của chính nó
 * (đầu mút nối với đường thường); đường chui bên dưới không kéo cầu xuống mà còn buộc cầu phải đủ tĩnh không.
 */
export function makeBridgeElevation(
  roads: readonly CityRoad[], ground: GroundRoads = new GroundRoads(roads),
): (r: CityRoad, x: number, y: number) => number {
  const bridges = roads.filter((r) => r.b === 1);
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let c = k;
    while ((parent.get(c) ?? c) !== c) c = parent.get(c)!;
    parent.set(k, c);
    return c;
  };
  const ends = (r: CityRoad): Array<[number, number]> => [[r.p[0]!, r.p[1]!], [r.p.at(-2)!, r.p.at(-1)!]];
  const idOf = (r: CityRoad): string => find(key(r.p[0]!, r.p[1]!));
  for (const r of bridges) {
    const [a, b] = ends(r).map((e) => key(e[0], e[1]));
    parent.set(find(a!), find(b!));
  }
  const landed = new Set<string>();
  for (const r of roads) {
    if (r.b === 1) continue;
    for (let i = 0; i + 1 < r.p.length; i += 2) landed.add(key(r.p[i]!, r.p[i + 1]!));
  }

  const groups = new Map<string, CityRoad[]>();
  for (const r of bridges) {
    const id = idOf(r);
    const list = groups.get(id);
    if (list) list.push(r);
    else groups.set(id, [r]);
  }
  const built = new Map<string, Bridge>();
  for (const [id, parts] of groups) {
    let total = 0;
    for (const r of parts) for (let i = 2; i < r.p.length; i += 2) total += Math.hypot(r.p[i]! - r.p[i - 2]!, r.p[i + 1]! - r.p[i - 1]!);
    const foot = parts.every((r) => FOOT.has(r.k));
    const cross = parts.flatMap((r) => ground.crossings(r));
    // Cầu quá ngắn cho xe (dưới 30 m) là cống hay đường ray ngang phố: giữ gần mặt đất như cũ.
    const flat = total < 30 && !(foot && cross.length > 0);
    const base = flat ? 0.5 : Math.min(MAX_DECK_H_M, 2 + total * 0.012);
    const h = flat || cross.length === 0 ? base : Math.max(base, CROSSING_DECK_H_M);
    const need = unsmooth(Math.min(1, CLEARANCE_M / h));
    const full = Math.max(8, h * 12);
    const seen = new Set<string>();
    const landings: Landing[] = [];
    for (const r of parts) {
      for (const [x, y] of ends(r)) {
        const k = key(x, y);
        if (seen.has(k) || !landed.has(k)) continue;
        seen.add(k);
        let ramp = full;
        if (!flat) {
          for (const c of cross) ramp = Math.min(ramp, Math.hypot(c.x - x, c.y - y) / need);
          ramp = Math.max(foot ? MIN_STAIR_M : Math.min(full, MIN_RAMP_M), ramp);
        }
        landings.push({ x, y, ramp });
      }
    }
    built.set(id, { h, landings });
  }

  return (r, x, y) => {
    if (r.b !== 1) return 0;
    const b = built.get(idOf(r));
    if (!b) return 0;
    let k = 1;
    for (const l of b.landings) k = Math.min(k, smooth(Math.hypot(l.x - x, l.y - y) / l.ramp));
    return b.h * k;
  };
}
