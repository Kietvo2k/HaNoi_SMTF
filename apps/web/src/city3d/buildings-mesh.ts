import earcut from 'earcut';
import { buildingColor, TILE_AREA_MAX_M2, TILE_HEIGHT_MAX_M } from './colors.ts';
import type { CityBuilding } from './city-types.ts';
import { MeshBuilder } from './mesh-builder.ts';
import { rand01 } from './rand.ts';
import { addRoofDetails, type DetailLevel } from './roof-details.ts';
import { addWalls, type P } from './walls.ts';

// Khối nhà: tường (UV theo mét để cửa sổ đúng tầng 3,2 m), mái phẳng có gờ + thiết bị hoặc mái dốc cho nhà nhỏ phố cổ.
const signedArea = (r: readonly P[]): number => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!;
    const b = r[(i + 1) % r.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};

function toRing(flat: readonly number[], ccw: boolean): P[] {
  const r: P[] = [];
  for (let k = 0; k < flat.length; k += 2) r.push([flat[k]!, flat[k + 1]!]);
  return signedArea(r) > 0 === ccw ? r : r.reverse();
}

/** Mặt phẳng nhiều đỉnh (lồi) với pháp tuyến tính từ hình học, lật cho khớp hướng `hint`. */
function addFace(mb: MeshBuilder, pts: Array<[number, number, number]>, col: readonly [number, number, number], hint: [number, number, number]): void {
  const [a, b, c] = [pts[0]!, pts[1]!, pts[2]!];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * hint[0] + ny * hint[1] + nz * hint[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  const ids = pts.map((p) => mb.vertex(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], 0, 0, 0));
  for (let k = 1; k + 1 < ids.length; k++) {
    if (flip) mb.tri(ids[0]!, ids[k + 1]!, ids[k]!);
    else mb.tri(ids[0]!, ids[k]!, ids[k + 1]!);
  }
}

function flatRoof(mb: MeshBuilder, rings: readonly P[][], y: number, col: readonly [number, number, number]): void {
  const flat: number[] = [];
  const holes: number[] = [];
  rings.forEach((r, i) => {
    if (i > 0) holes.push(flat.length / 2);
    for (const p of r) flat.push(p[0], p[1]);
  });
  const tris = earcut(flat, holes, 2);
  const base = mb.vertexCount;
  for (let k = 0; k < flat.length; k += 2) mb.vertex(flat[k]!, y, -flat[k + 1]!, 0, 1, 0, col[0], col[1], col[2], 0, 0, 0);
  for (let k = 0; k < tris.length; k += 3) mb.tri(base + tris[k]!, base + tris[k + 1]!, base + tris[k + 2]!);
}

interface Obb { cx: number; cy: number; e1: P; e2: P; u0: number; u1: number; v0: number; v1: number; fill: number }

/** Hộp bao có hướng theo cạnh dài nhất; `fill` = diện tích vòng / diện tích hộp. */
export function orientedBox(r: readonly P[]): Obb {
  let best = 0;
  let bi = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!;
    const b = r[(i + 1) % r.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > best) { best = l; bi = i; }
  }
  const a = r[bi]!;
  const b = r[(bi + 1) % r.length]!;
  const e1: P = [(b[0] - a[0]) / best, (b[1] - a[1]) / best];
  const e2: P = [-e1[1], e1[0]];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of r) {
    const u = (p[0] - a[0]) * e1[0] + (p[1] - a[1]) * e1[1];
    const v = (p[0] - a[0]) * e2[0] + (p[1] - a[1]) * e2[1];
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  return { cx: a[0], cy: a[1], e1, e2, u0, u1, v0, v1, fill: Math.abs(signedArea(r)) / Math.max(1e-6, (u1 - u0) * (v1 - v0)) };
}

/** Mái dốc hai mái, đầu hồi cùng màu tường; trả false nếu hình không đủ gần chữ nhật. */
function gableRoof(mb: MeshBuilder, ring: readonly P[], y: number, roof: readonly [number, number, number], wall: readonly [number, number, number]): boolean {
  if (ring.length < 4 || ring.length > 8) return false;
  const o = orientedBox(ring);
  if (o.fill < 0.8) return false;
  const eave = 0.3;
  const u0 = o.u0 - eave, u1 = o.u1 + eave, v0 = o.v0 - eave, v1 = o.v1 + eave;
  const vm = (o.v0 + o.v1) / 2;
  const rise = Math.min(Math.max(0.8, (o.v1 - o.v0) * 0.32), 3.4);
  const at = (u: number, v: number, h: number): [number, number, number] => [
    o.cx + u * o.e1[0] + v * o.e2[0], h, -(o.cy + u * o.e1[1] + v * o.e2[1]),
  ];
  const up: [number, number, number] = [0, 1, 0];
  addFace(mb, [at(u0, v0, y), at(u1, v0, y), at(u1, vm, y + rise), at(u0, vm, y + rise)], roof, up);
  addFace(mb, [at(u0, v1, y), at(u1, v1, y), at(u1, vm, y + rise), at(u0, vm, y + rise)], roof, up);
  const dirN = (u: number): [number, number, number] => [o.e1[0] * u, 0, -o.e1[1] * u];
  addFace(mb, [at(o.u0, o.v0, y), at(o.u0, o.v1, y), at(o.u0, vm, y + rise)], wall, dirN(-1));
  addFace(mb, [at(o.u1, o.v0, y), at(o.u1, o.v1, y), at(o.u1, vm, y + rise)], wall, dirN(1));
  return true;
}

/** Thêm một toà nhà (tường + mái); `detail` > 0 thêm gờ mái và thiết bị trên mái phẳng. */
export function addBuilding(mb: MeshBuilder, b: CityBuilding, detail: DetailLevel = 0): void {
  const outer = toRing(b.p[0]!, true);
  if (outer.length < 3) return;
  const holes = b.p.slice(1).map((h) => toRing(h, false));
  const area = Math.abs(signedArea(outer));
  const color = buildingColor(b.i, b.t, b.z, b.h, area);
  const y0 = b.min ?? 0;
  const kind = b.t !== 'minor' && b.h - y0 > 5 ? color.windowKind : 0;
  const win = kind === 0 ? 0 : kind + 0.05 + rand01(b.i, 77) * 0.85;
  const uOff = Math.floor(rand01(b.i, 5) * 8) * 3;
  const pitched = color.tile && !b.pod && b.h <= TILE_HEIGHT_MAX_M && area <= TILE_AREA_MAX_M2 && b.roof !== 'flat' && b.t !== 'ind';
  addWalls(mb, outer, y0, b.h, color.wall, win, uOff);
  for (const h of holes) addWalls(mb, h, y0, b.h, color.wall, win, uOff);
  if (pitched && holes.length === 0 && gableRoof(mb, outer, b.h, color.roof, color.wall)) return;
  flatRoof(mb, [outer, ...holes], b.h, color.roof);
  if (holes.length === 0 && !b.pod) addRoofDetails(mb, outer, b.h, color.wall, b.i, area, detail);
}
