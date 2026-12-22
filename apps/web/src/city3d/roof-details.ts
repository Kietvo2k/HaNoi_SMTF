import { addBox, type V3 } from './box.ts';
import type { MeshBuilder } from './mesh-builder.ts';
import { rand01 } from './rand.ts';
import { inRing } from './spatial.ts';
import { addWalls, type P } from './walls.ts';

// Mái phẳng: gờ mái quanh mép + thiết bị trên mái (bồn nước, tum cầu thang, máy lạnh). Mức 0 = không chi tiết.
export type DetailLevel = 0 | 1 | 2;
export interface RoofSpot { kind: 'tank' | 'stair' | 'unit'; x: number; z: number; angle: number; size: V3 }

const PARAPET_H = 0.6;
const MIN_AREA: Readonly<Record<1 | 2, number>> = { 1: 400, 2: 110 };
const TANK_COLORS: ReadonlyArray<readonly [number, number, number]> = [[0.04, 0.2, 0.45], [0.55, 0.57, 0.6], [0.7, 0.3, 0.05], [0.05, 0.32, 0.5]];

function axes(ring: readonly P[]): { c: P; e1: P; e2: P; u: [number, number]; v: [number, number] } {
  let best = 0;
  let bi = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > best) { best = l; bi = i; }
  }
  const a = ring[bi]!;
  const b = ring[(bi + 1) % ring.length]!;
  const e1: P = [(b[0] - a[0]) / best, (b[1] - a[1]) / best];
  const e2: P = [-e1[1], e1[0]];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of ring) {
    const u = (p[0] - a[0]) * e1[0] + (p[1] - a[1]) * e1[1];
    const v = (p[0] - a[0]) * e2[0] + (p[1] - a[1]) * e2[1];
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  return { c: a, e1, e2, u: [u0, u1], v: [v0, v1] };
}

/** Vị trí thiết bị mái (toạ độ [x, Bắc] trong `x`,`z`), tất định theo id; luôn nằm trong mặt bằng, cách mép ≥ 1 m. */
export function roofEquipmentSpots(id: number, ring: readonly P[], area: number, level: DetailLevel): RoofSpot[] {
  if (level === 0 || area < MIN_AREA[level] || ring.length < 3) return [];
  const flat = ring.flatMap((p) => [p[0], p[1]]);
  const ax = axes(ring);
  const want = level === 1 ? (rand01(id, 51) < 0.7 ? 1 : 0) : 1 + Math.floor(rand01(id, 52) * 3);
  const out: RoofSpot[] = [];
  for (let k = 0, tries = 0; k < want && tries < want * 6; tries++) {
    const fu = 0.2 + rand01(id, 60 + tries) * 0.6;
    const fv = 0.2 + rand01(id, 80 + tries) * 0.6;
    const u = ax.u[0] + (ax.u[1] - ax.u[0]) * fu;
    const v = ax.v[0] + (ax.v[1] - ax.v[0]) * fv;
    const x = ax.c[0] + u * ax.e1[0] + v * ax.e2[0];
    const z = ax.c[1] + u * ax.e1[1] + v * ax.e2[1];
    const r = rand01(id, 100 + tries);
    const kind: RoofSpot['kind'] = r < 0.45 ? 'tank' : r < 0.7 ? 'stair' : 'unit';
    const half = kind === 'stair' ? 1.9 : kind === 'tank' ? 0.9 : 0.7;
    const ok = [[half, half], [half, -half], [-half, half], [-half, -half]].every(([dx, dz]) => {
      const px = x + dx! * ax.e1[0] + dz! * ax.e2[0];
      const pz = z + dx! * ax.e1[1] + dz! * ax.e2[1];
      return inRing(px, pz, flat) && inRing(px + (dx! > 0 ? 1 : -1), pz + (dz! > 0 ? 1 : -1), flat);
    });
    if (!ok) continue;
    const size: V3 = kind === 'stair' ? [1.5, 1.3, 1.5] : kind === 'tank' ? [0.8, 0.65, 0.8] : [0.6, 0.35, 0.5];
    out.push({ kind, x, z, angle: Math.atan2(ax.e1[1], ax.e1[0]), size });
    k++;
  }
  return out;
}

/** Gờ mái + thiết bị cho một mái phẳng ở độ cao `y`; `wall` là màu tường tuyến tính. */
export function addRoofDetails(
  mb: MeshBuilder, ring: readonly P[], y: number, wall: readonly [number, number, number], id: number, area: number, level: DetailLevel,
): void {
  if (level === 0 || area < MIN_AREA[level]) return;
  const rim: [number, number, number] = [Math.min(1, wall[0] * 1.12), Math.min(1, wall[1] * 1.12), Math.min(1, wall[2] * 1.12)];
  addWalls(mb, ring, y, y + PARAPET_H, rim, 0, 0);
  addWalls(mb, [...ring].reverse(), y, y + PARAPET_H, rim, 0, 0);
  for (const s of roofEquipmentSpots(id, ring, area, level)) {
    const c = Math.cos(s.angle);
    const sn = Math.sin(s.angle);
    // trục địa phương trong cảnh (z = −Bắc): ex theo hướng cạnh dài
    const ex: V3 = [c, 0, -sn];
    const ez: V3 = [sn, 0, c];
    const color = s.kind === 'tank' ? TANK_COLORS[Math.floor(rand01(id, 120) * TANK_COLORS.length)]! : s.kind === 'stair' ? wall : ([0.45, 0.46, 0.48] as const);
    addBox(mb, [s.x, y + s.size[1], -s.z], ex, [0, 1, 0], ez, s.size, color);
  }
}
