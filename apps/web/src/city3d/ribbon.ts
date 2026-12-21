import { MeshBuilder } from './mesh-builder.ts';

export type P = [number, number];

/** Chia nhỏ đường gấp khúc để mỗi đoạn không dài quá `maxLen` (cho độ dốc cầu). */
export function densify(pts: readonly P[], maxLen: number): P[] {
  const out: P[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxLen));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/** Vectơ lệch trái miter tại từng đỉnh (đơn vị mét, đã nhân nửa bề rộng); giới hạn nhọn 2×. */
export function miterOffsets(pts: readonly P[], halfW: number): P[] {
  const dirs: P[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = pts[i + 1]![0] - pts[i]![0];
    const dy = pts[i + 1]![1] - pts[i]![1];
    const l = Math.hypot(dx, dy) || 1;
    dirs.push([dx / l, dy / l]);
  }
  return pts.map((_, i) => {
    const d0 = dirs[Math.max(0, i - 1)]!;
    const d1 = dirs[Math.min(dirs.length - 1, i)]!;
    const n0: P = [-d0[1], d0[0]];
    const n1: P = [-d1[1], d1[0]];
    let mx = n0[0] + n1[0];
    let my = n0[1] + n1[1];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-6) return [n1[0] * halfW, n1[1] * halfW] as P;
    mx /= ml; my /= ml;
    const k = Math.min(2, 1 / Math.max(0.5, mx * n0[0] + my * n0[1]));
    return [mx * halfW * k, my * halfW * k] as P;
  });
}

/**
 * Dải rộng 2·halfW quanh đường gấp khúc (toạ độ [x, Bắc]); `lateral` dịch tâm dải sang trái (m);
 * `yAt(i)` cho độ cao từng đỉnh. Pháp tuyến +Y. Trả chỉ số đỉnh trái/phải đầu tiên để gắn thành hộp.
 */
export function addRibbon(mb: MeshBuilder, pts: readonly P[], halfW: number, yAt: (i: number) => number, lateral = 0): void {
  if (pts.length < 2) return;
  const off = miterOffsets(pts, halfW);
  const lat = lateral === 0 ? null : miterOffsets(pts, lateral);
  const L: number[] = [];
  const R: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const c: P = lat ? [pts[i]![0] + lat[i]![0], pts[i]![1] + lat[i]![1]] : pts[i]!;
    const y = yAt(i);
    L.push(mb.vertex(c[0] + off[i]![0], y, -(c[1] + off[i]![1]), 0, 1, 0));
    R.push(mb.vertex(c[0] - off[i]![0], y, -(c[1] - off[i]![1]), 0, 1, 0));
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    mb.tri(L[i]!, R[i]!, L[i + 1]!);
    mb.tri(R[i]!, R[i + 1]!, L[i + 1]!);
  }
}

/** Nắp tròn (quạt 8 cạnh) bịt khe ở đầu/cuối dải. */
export function addDisc(mb: MeshBuilder, c: P, r: number, y: number): void {
  const centre = mb.vertex(c[0], y, -c[1], 0, 1, 0);
  const ids: number[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    ids.push(mb.vertex(c[0] + Math.cos(a) * r, y, -(c[1] + Math.sin(a) * r), 0, 1, 0));
  }
  for (let k = 0; k < 8; k++) mb.tri(centre, ids[k]!, ids[(k + 1) % 8]!);
}
