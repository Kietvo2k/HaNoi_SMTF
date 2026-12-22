import type { CityBuilding, CityRoad } from './city-types.ts';
import { inRing } from './spatial.ts';
import { HALL_TOP_M, hallCenter } from './temple-model.ts';

// Điểm neo nhãn địa danh: đặt đúng trên tâm thật của đối tượng (tâm đền, tim cầu, mặt bằng toà nhà), cao hơn đỉnh ~3 m.
export interface LabelAnchor { id: string; x: number; y: number; h: number }
export interface LandmarkLite { id: string; name: string; x: number; y: number }
export interface AnchorInput {
  landmarks: readonly LandmarkLite[];
  buildings: readonly CityBuilding[];
  roads: readonly CityRoad[];
  island: readonly number[] | null;
  elev: (r: CityRoad, x: number, y: number) => number;
}

const ABOVE_M = 3;
/** Cầu dài (giàn thép) nhãn cao hơn để không chìm vào giàn. */
const LONG_BRIDGE_M = 150;
const LONG_BRIDGE_ABOVE_M = 9;

function nearestOnLine(p: readonly number[], x: number, y: number): { x: number; y: number; d: number } {
  let best = { x: p[0]!, y: p[1]!, d: Infinity };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, dx = p[i + 2]! - ax, dy = p[i + 3]! - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const qx = ax + t * dx, qy = ay + t * dy;
    const d = Math.hypot(x - qx, y - qy);
    if (d < best.d) best = { x: qx, y: qy, d };
  }
  return best;
}

const lineLength = (p: readonly number[]): number => {
  let l = 0;
  for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!);
  return l;
};

function bridgeAnchor(l: LandmarkLite, inp: AnchorInput): LabelAnchor | null {
  const name = l.name.normalize('NFC');
  let best: { r: CityRoad; at: { x: number; y: number; d: number } } | null = null;
  for (const r of inp.roads) {
    if (r.b !== 1 || r.n?.normalize('NFC') !== name) continue;
    const at = nearestOnLine(r.p, l.x, l.y);
    if (!best || at.d < best.at.d) best = { r, at };
  }
  if (!best) return null;
  const above = lineLength(best.r.p) >= LONG_BRIDGE_M ? LONG_BRIDGE_ABOVE_M : ABOVE_M;
  return { id: l.id, x: best.at.x, y: best.at.y, h: inp.elev(best.r, best.at.x, best.at.y) + above };
}

export function labelAnchors(inp: AnchorInput): LabelAnchor[] {
  return inp.landmarks.map((l): LabelAnchor => {
    if (l.id === 'den-ngoc-son' && inp.island) {
      const c = hallCenter(inp.island);
      return { id: l.id, x: c[0], y: c[1], h: HALL_TOP_M + ABOVE_M };
    }
    if (l.name.startsWith('Cầu ')) {
      const a = bridgeAnchor(l, inp);
      if (a) return a;
    }
    let roof = 0;
    for (const b of inp.buildings) if (b.h > roof && inRing(l.x, l.y, b.p[0]!)) roof = b.h;
    return { id: l.id, x: l.x, y: l.y, h: roof + ABOVE_M };
  });
}
