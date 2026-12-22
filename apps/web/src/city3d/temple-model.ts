import type { MeshBuilder } from './mesh-builder.ts';
import { hipTier, pillar, pyramid, slab, TEMPLE_COLORS as C, type Pt } from './temple-parts.ts';

// Cụm Ngọc Sơn dựng tay: đền thấp một tầng thân + hai tầng mái ngói đỏ sẫm, cổng Đắc Nguyệt lâu đầu cầu Thê Húc,
// đình Trấn Ba ở đầu bắc đảo; Tháp Bút và Đài Nghiên ở bờ đông. Vị trí tính theo hộp bao vòng đảo nên bám dữ liệu.
export const PEN_TIERS = 5;
/** Cao độ nóc đền chính (m) — nhãn neo cao hơn ~3 m. */
export const HALL_TOP_M = 6.9;
/** Đài Nghiên đứng trên lối đi đầu cầu, lệch so với Tháp Bút (m, [Đông, Bắc]). */
export const INK_STAND_OFFSET: Pt = [-20.5, 3.5];

function bbox(ring: readonly number[]): { x0: number; x1: number; n0: number; n1: number } {
  let x0 = Infinity, x1 = -Infinity, n0 = Infinity, n1 = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    x0 = Math.min(x0, ring[i]!); x1 = Math.max(x1, ring[i]!);
    n0 = Math.min(n0, ring[i + 1]!); n1 = Math.max(n1, ring[i + 1]!);
  }
  return { x0, x1, n0, n1 };
}

/** Đền chính: nền đá, thân vàng nhạt cột đỏ, hai tầng mái (cao nóc ~6,9 m). */
function mainHall(mb: MeshBuilder, c: Pt): void {
  slab(mb, c, 0, 6.8, 4.8, 0.5, C.plinth);
  slab(mb, c, 0.5, 6.3, 4.2, 3.0, C.wall);
  for (let k = 0; k < 6; k++) {
    const n = c[1] - 3.6 + k * 1.44;
    pillar(mb, [c[0] + 6.45, n], 0.5, 3.0, 0.2);
  }
  slab(mb, [c[0] + 6.35, c[1]], 0.5, 0.06, 1.3, 2.3, C.door);
  hipTier(mb, c, 7.6, 5.4, 3.5, 1.5, 0.62, 0.5, 0.42, C.roof);
  slab(mb, c, 5.0, 4.6, 2.7, 0.9, C.wallDeep);
  hipTier(mb, c, 5.7, 3.7, 5.9, 1.0, 0.4, 0, 0.35, C.roof);
}

/** Đắc Nguyệt lâu: cổng hai tầng mái nhỏ đầu cầu. */
function moonGate(mb: MeshBuilder, c: Pt): void {
  slab(mb, c, 0, 2.5, 3.0, 0.35, C.plinth);
  slab(mb, c, 0.35, 2.0, 2.4, 2.4, C.wall);
  slab(mb, [c[0] + 2.05, c[1]], 0.35, 0.06, 0.9, 1.9, C.door);
  hipTier(mb, c, 3.2, 3.7, 2.75, 1.0, 0.55, 0.45, 0.35, C.roof);
  slab(mb, c, 3.75, 1.5, 1.4, 0.7, C.wallDeep);
  hipTier(mb, c, 2.5, 2.4, 4.45, 0.8, 0.3, 0, 0.3, C.roof);
}

/** Đình Trấn Ba: bốn cột, sàn đá, một tầng mái. */
function pavilion(mb: MeshBuilder, c: Pt): void {
  slab(mb, c, 0, 2.2, 2.2, 0.4, C.plinth);
  for (const [dx, dn] of [[-1.7, -1.7], [1.7, -1.7], [1.7, 1.7], [-1.7, 1.7]] as const) pillar(mb, [c[0] + dx, c[1] + dn], 0.4, 2.6, 0.17);
  hipTier(mb, c, 3.0, 3.0, 3.0, 1.7, 0.14, 0.14, 0.4, C.roof);
}

/** Tâm đền chính trên đảo (m, [Đông, Bắc]). */
export function hallCenter(island: readonly number[]): Pt {
  const b = bbox(island);
  return [b.x0 + (b.x1 - b.x0) * 0.395, b.n0 + (b.n1 - b.n0) * 0.613];
}

/** Toàn bộ công trình trên đảo Ngọc (đỉnh cao nhất ≤ 8 m). */
export function addIslandTemple(mb: MeshBuilder, island: readonly number[]): void {
  const b = bbox(island);
  const w = b.x1 - b.x0;
  const h = b.n1 - b.n0;
  slab(mb, [b.x0 + w * 0.564, b.n0 + h * 0.594], 0, w * 0.307, h * 0.145, 0.14, C.yard);
  mainHall(mb, hallCenter(island));
  moonGate(mb, [b.x0 + w * 0.837, b.n0 + h * 0.767]);
  pavilion(mb, [b.x0 + w * 0.586, b.n0 + h * 0.178]);
}

/** Tháp Bút: đế, năm tầng đá thon thu dần, tấm chữ, đỉnh bút nhọn (cao ~9,1 m). */
export function addPenTower(mb: MeshBuilder, at: Pt): void {
  slab(mb, at, 0, 1.5, 1.5, 0.6, C.plinth);
  let y = 0.6;
  for (let k = 0; k < PEN_TIERS; k++) {
    const half = 1.05 - k * 0.1;
    slab(mb, at, y, half, half, 1.4, C.stone);
    if (k >= 1 && k <= 3) slab(mb, [at[0] + half, at[1]], y + 0.35, 0.03, 0.28, 0.7, C.plate);
    slab(mb, at, y + 1.4, half + 0.14, half + 0.14, 0.12, C.stoneDark);
    y += 1.52;
  }
  pyramid(mb, at, y, 0.5, 0.9, C.stone);
}

/** Đài Nghiên: cổng hai trụ đá, trên cùng nghiên mực và hình quả đào. */
export function addInkStand(mb: MeshBuilder, at: Pt): void {
  slab(mb, at, 0, 0.9, 2.0, 0.3, C.plinth);
  slab(mb, [at[0], at[1] - 1.3], 0.3, 0.3, 0.3, 2.4, C.stone);
  slab(mb, [at[0], at[1] + 1.3], 0.3, 0.3, 0.3, 2.4, C.stone);
  slab(mb, at, 2.7, 0.4, 1.8, 0.4, C.stoneDark);
  slab(mb, at, 3.1, 0.45, 0.8, 0.3, C.stone);
  slab(mb, at, 3.4, 0.2, 0.2, 0.4, C.stoneDark);
}
