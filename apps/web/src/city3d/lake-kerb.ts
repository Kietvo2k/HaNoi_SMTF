import type { CityPoly } from './city-types.ts';
import type { MeshBuilder } from './mesh-builder.ts';
import { isRiverPoly } from './river.ts';
import { addRibbon, miterOffsets, type P } from './ribbon.ts';
import { bankStyle } from './water-look.ts';

// Kè đá quanh hồ: dải phẳng rộng `kerbWidthM` ngay phía nước của mỗi vòng bờ (vòng ngoài và đảo), cao hơn mặt nước, có thành đứng.
export const KERB_TOP_Y = 0.24;
const WATER_Y = 0.0;

const area = (r: readonly number[]): number => {
  let s = 0;
  const n = r.length / 2;
  for (let i = 0; i < n; i++) s += r[i * 2]! * r[((i + 1) % n) * 2 + 1]! - r[((i + 1) % n) * 2]! * r[i * 2 + 1]!;
  return s / 2;
};

function addRing(mb: MeshBuilder, ring: readonly number[], isHole: boolean, width: number): void {
  const n = ring.length / 2;
  if (n < 3) return;
  const pts: P[] = [];
  for (let i = 0; i <= n; i++) pts.push([ring[(i % n) * 2]!, ring[(i % n) * 2 + 1]!]);
  // Phía nước: vòng ngoài → trong; lỗ (đảo) → ra ngoài lỗ. Vòng ngược kim đồng hồ có phần trong ở bên trái.
  const left = area(ring) > 0 !== isHole;
  const side = left ? 1 : -1;
  addRibbon(mb, pts, width / 2, () => KERB_TOP_Y, (side * width) / 2);
  // Thành đứng phía nước (pháp tuyến hướng ra nước).
  const off = miterOffsets(pts, side * width);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const oa = off[i]!, ob = off[i + 1]!;
    const ax = a[0] + oa[0], ay = a[1] + oa[1], bx = b[0] + ob[0], by = b[1] + ob[1];
    const dx = bx - ax, dy = by - ay;
    const l = Math.hypot(dx, dy) || 1;
    // Hướng ra nước = hướng của vectơ lệch miter.
    const nx = oa[0] + ob[0], ny = oa[1] + ob[1];
    const ln = Math.hypot(nx, ny) || 1;
    const v0 = mb.vertex(ax, WATER_Y, -ay, nx / ln, 0, -ny / ln);
    const v1 = mb.vertex(bx, WATER_Y, -by, nx / ln, 0, -ny / ln);
    const v2 = mb.vertex(bx, KERB_TOP_Y, -by, nx / ln, 0, -ny / ln);
    const v3 = mb.vertex(ax, KERB_TOP_Y, -ay, nx / ln, 0, -ny / ln);
    // Chiều quấn để mặt trước quay ra nước: (v1−v0)×(v3−v0) cùng hướng pháp tuyến.
    if (dx * ny / l - dy * nx / l > 0) { mb.tri(v0, v1, v2); mb.tri(v0, v2, v3); } else { mb.tri(v0, v2, v1); mb.tri(v0, v3, v2); }
  }
}

/** Dựng kè cho mọi mặt nước không phải sông. */
export function addLakeKerb(mb: MeshBuilder, water: readonly CityPoly[]): void {
  const w = bankStyle('lake').kerbWidthM;
  for (const poly of water) {
    if (isRiverPoly(poly)) continue;
    poly.p.forEach((ring, k) => addRing(mb, ring, k > 0, w));
  }
}
