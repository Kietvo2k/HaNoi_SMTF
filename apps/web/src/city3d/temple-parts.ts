import { Color } from 'three';
import { addBox, type RGB } from './box.ts';
import type { MeshBuilder } from './mesh-builder.ts';

// Chi tiết dựng đền/tháp: hộp trục song song, mái hai hướng có góc cong nhẹ (đầu đao), kim tự tháp cụt.
// Toạ độ vào là [Đông, Bắc]; cảnh dùng z = −Bắc.
export type Pt = [number, number];

export const TEMPLE_COLORS = {
  wall: '#e6cd8c', wallDeep: '#d4b46c', pillar: '#8a2a1c', door: '#4a1f18', roof: '#5a2a22', roofEdge: '#7a3a2c',
  plinth: '#b8b0a0', yard: '#cfc6b0', stone: '#cdc6b6', stoneDark: '#8a8374', plate: '#4a463f',
} as const;

const cache = new Map<string, RGB>();
export function lin(hex: string): RGB {
  let c = cache.get(hex);
  if (!c) {
    const k = new Color(hex);
    c = [k.r, k.g, k.b];
    cache.set(hex, c);
  }
  return c;
}

/** Hộp trục song song: tâm [x, bắc], đáy y0, nửa kích thước (hx Đông, hn Bắc), cao h. */
export function slab(mb: MeshBuilder, c: Pt, y0: number, hx: number, hn: number, h: number, col: string): void {
  addBox(mb, [c[0], y0 + h / 2, -c[1]], [1, 0, 0], [0, 1, 0], [0, 0, 1], [hx, h / 2, hn], lin(col));
}

type V3 = [number, number, number];

function tri(mb: MeshBuilder, a: V3, b: V3, c: V3, col: RGB, hint: V3): void {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-6) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * hint[0] + ny * hint[1] + nz * hint[2] < 0;
  const s = flip ? -1 : 1;
  const ids = [a, b, c].map((p) => mb.vertex(p[0], p[1], p[2], nx * s, ny * s, nz * s, col[0], col[1], col[2], 0, 0, 0));
  if (flip) mb.tri(ids[0]!, ids[2]!, ids[1]!);
  else mb.tri(ids[0]!, ids[1]!, ids[2]!);
}

/**
 * Một tầng mái hình chóp cụt: mép hiên (nửa kích thước hx × hn) ở độ cao y0, bốn góc nhô lên `lift` (mái cong nhẹ ở góc);
 * đỉnh thu về (hx·fx, hn·fn) ở y0 + rise (fn = 0 → nóc một đường).
 */
export function hipTier(mb: MeshBuilder, c: Pt, hx: number, hn: number, y0: number, rise: number, fx: number, fn: number, lift: number, col: string): void {
  const rgb = lin(col);
  const at = (dx: number, dn: number, y: number): V3 => [c[0] + dx, y, -(c[1] + dn)];
  const corners: Pt[] = [[-hx, -hn], [hx, -hn], [hx, hn], [-hx, hn]];
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    const ta: Pt = [a[0] * fx, a[1] * fn];
    const tb: Pt = [b[0] * fx, b[1] * fn];
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const out: V3 = [mid[0], 1.2, -mid[1]];
    const pa = at(a[0], a[1], y0 + lift), pb = at(b[0], b[1], y0 + lift), pm = at(mid[0], mid[1], y0);
    const qa = at(ta[0], ta[1], y0 + rise), qb = at(tb[0], tb[1], y0 + rise);
    tri(mb, pa, pm, qa, rgb, out);
    tri(mb, pm, pb, qb, rgb, out);
    tri(mb, pm, qb, qa, rgb, out);
  }
}

/** Kim tự tháp bốn mặt: đáy nửa cạnh `half` ở y0, đỉnh ở y0 + h. */
export function pyramid(mb: MeshBuilder, c: Pt, y0: number, half: number, h: number, col: string): void {
  hipTier(mb, c, half, half, y0, h, 0, 0, 0, col);
}

/** Cột vuông đỏ. */
export function pillar(mb: MeshBuilder, c: Pt, y0: number, h: number, half = 0.18): void {
  slab(mb, c, y0, half, half, h, TEMPLE_COLORS.pillar);
}
