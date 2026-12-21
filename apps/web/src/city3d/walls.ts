import type { MeshBuilder } from './mesh-builder.ts';

// Tường nhà: UV theo mét để cửa sổ đúng nhịp 3,0 m × tầng 3,2 m.
export const BAY_W_M = 3.0;
export const FLOOR_H_M = 3.2;
export type P = [number, number];

/**
 * Tường quanh một vòng (ngoài CCW, lỗ CW): pháp tuyến hướng ra khỏi phần đặc.
 * `win` mã hoá cửa sổ: 0 = trơn; k + s (k = 1 thường, 2 cửa chớp, 3 kính; s ∈ [0,05, 0,9) = hạt giống ánh sáng đêm).
 */
export function addWalls(
  mb: MeshBuilder, ring: readonly P[], y0: number, y1: number,
  col: readonly [number, number, number], win: number, uOff: number,
): void {
  let u = uOff;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0];
    const dn = b[1] - a[1];
    const len = Math.hypot(dx, dn);
    if (len < 0.05) continue;
    const nx = dn / len;
    const nz = dx / len;
    const v0 = mb.vertex(a[0], y0, -a[1], nx, 0, nz, col[0], col[1], col[2], u, y0, win);
    const v1 = mb.vertex(b[0], y0, -b[1], nx, 0, nz, col[0], col[1], col[2], u + len, y0, win);
    const v2 = mb.vertex(b[0], y1, -b[1], nx, 0, nz, col[0], col[1], col[2], u + len, y1, win);
    const v3 = mb.vertex(a[0], y1, -a[1], nx, 0, nz, col[0], col[1], col[2], u, y1, win);
    mb.tri(v0, v1, v2);
    mb.tri(v0, v2, v3);
    u += len;
  }
}
