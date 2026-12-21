import type { MeshBuilder } from './mesh-builder.ts';

export type V3 = [number, number, number];
export type RGB = readonly [number, number, number];

/**
 * Hộp có hướng: tâm `c`, ba trục đơn vị trực giao `ex, ey, ez` (tay phải: ex × ey = ez), nửa kích thước `h`.
 * 24 đỉnh (pháp tuyến riêng từng mặt), 12 tam giác, mặt ngoài quay ra ngoài.
 */
export function addBox(mb: MeshBuilder, c: V3, ex: V3, ey: V3, ez: V3, h: V3, col: RGB = [1, 1, 1], win = 0): void {
  const axes = [ex, ey, ez];
  for (let a = 0; a < 3; a++) {
    for (const sign of [1, -1]) {
      const n = axes[a]!;
      const u = axes[(a + 1) % 3]!;
      const v = axes[(a + 2) % 3]!;
      const hn = h[a]!, hu = h[(a + 1) % 3]!, hv = h[(a + 2) % 3]!;
      const corner = (su: number, sv: number): number => mb.vertex(
        c[0] + sign * n[0] * hn + su * u[0] * hu + sv * v[0] * hv,
        c[1] + sign * n[1] * hn + su * u[1] * hu + sv * v[1] * hv,
        c[2] + sign * n[2] * hn + su * u[2] * hu + sv * v[2] * hv,
        sign * n[0], sign * n[1], sign * n[2], col[0], col[1], col[2], 0, 0, win,
      );
      const i0 = corner(-1, -1), i1 = corner(1, -1), i2 = corner(1, 1), i3 = corner(-1, 1);
      // (u × v) = n khi a chẵn theo vòng hoán vị; sign < 0 đảo chiều
      if (sign > 0) { mb.tri(i0, i1, i2); mb.tri(i0, i2, i3); } else { mb.tri(i0, i2, i1); mb.tri(i0, i3, i2); }
    }
  }
}

/** Thanh hộp nối hai điểm `a`→`b`: bề rộng `w` (ngang), bề cao `h` (theo hướng "lên" gần +Y). */
export function addBeam(mb: MeshBuilder, a: V3, b: V3, w: number, h: number, col: RGB = [1, 1, 1]): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return;
  const ex: V3 = [dx / len, dy / len, dz / len];
  // trục "lên": +Y bỏ thành phần dọc theo thanh; thanh gần thẳng đứng thì dùng +X
  let ref: V3 = [0, 1, 0];
  if (Math.abs(ex[1]) > 0.98) ref = [1, 0, 0];
  const d = ref[0] * ex[0] + ref[1] * ex[1] + ref[2] * ex[2];
  let ey: V3 = [ref[0] - d * ex[0], ref[1] - d * ex[1], ref[2] - d * ex[2]];
  const l = Math.hypot(...ey);
  ey = [ey[0] / l, ey[1] / l, ey[2] / l];
  const ez: V3 = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]];
  addBox(mb, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], ex, ey, ez, [len / 2, h / 2, w / 2], col);
}
