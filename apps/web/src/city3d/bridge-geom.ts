import { addBeam, type RGB, type V3 } from './box.ts';
import type { MeshBuilder } from './mesh-builder.ts';
import { densify, miterOffsets, type P } from './ribbon.ts';

// Hình học cầu thuần hàm (có test): mẫu dọc tim cầu, bản mặt dày, lan can, trụ, giàn thép.
// Toạ độ vào/ra theo [x, Bắc]; trong cảnh z = −Bắc.
export interface DeckSample {
  x: number;
  /** Toạ độ Bắc. */
  n: number;
  /** Cao độ mặt đường. */
  y: number;
  /** Chiều dài cung từ đầu cầu. */
  s: number;
  /** Pháp tuyến đơn vị bên trái hướng đi, trong mặt phẳng [x, Bắc]. */
  nx: number;
  ny: number;
  /** Vectơ lệch trái miter đã nhân nửa bề rộng 1 m (nhân với bề rộng thật khi dùng). */
  mx: number;
  my: number;
}

export function sampleDeck(pts: readonly P[], yAt: (x: number, n: number) => number, step = 12): DeckSample[] {
  const d = densify(pts, step);
  const miter = miterOffsets(d, 1);
  const out: DeckSample[] = [];
  let s = 0;
  for (let i = 0; i < d.length; i++) {
    if (i > 0) s += Math.hypot(d[i]![0] - d[i - 1]![0], d[i]![1] - d[i - 1]![1]);
    const a = d[Math.max(0, i - 1)]!;
    const b = d[Math.min(d.length - 1, i + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    out.push({
      x: d[i]![0], n: d[i]![1], y: yAt(d[i]![0], d[i]![1]), s,
      nx: -(b[1] - a[1]) / l, ny: (b[0] - a[0]) / l, mx: miter[i]![0], my: miter[i]![1],
    });
  }
  return out;
}

/** Điểm nội suy tại chiều dài cung `s` (kẹp vào hai đầu). */
export function pointAtS(samples: readonly DeckSample[], s: number): DeckSample {
  const last = samples.length - 1;
  if (s <= samples[0]!.s) return samples[0]!;
  if (s >= samples[last]!.s) return samples[last]!;
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.s <= s) lo = mid;
    else hi = mid;
  }
  const a = samples[lo]!;
  const b = samples[hi]!;
  const t = (s - a.s) / (b.s - a.s);
  const l = Math.hypot(a.nx + (b.nx - a.nx) * t, a.ny + (b.ny - a.ny) * t) || 1;
  return {
    x: a.x + (b.x - a.x) * t, n: a.n + (b.n - a.n) * t, y: a.y + (b.y - a.y) * t, s,
    nx: (a.nx + (b.nx - a.nx) * t) / l, ny: (a.ny + (b.ny - a.ny) * t) / l,
    mx: a.mx + (b.mx - a.mx) * t, my: a.my + (b.my - a.my) * t,
  };
}

/** Vị trí trụ: cứ `spacing` m một trụ (giữa các khoảng), chỉ nơi `pierOk` (trên nước) và mặt cầu cao ≥ `minY`. */
export function pierStations(samples: readonly DeckSample[], spacing: number, pierOk: (x: number, n: number) => boolean, minY: number): DeckSample[] {
  const total = samples.at(-1)?.s ?? 0;
  const out: DeckSample[] = [];
  for (let s = spacing / 2; s < total; s += spacing) {
    const p = pointAtS(samples, s);
    if (p.y >= minY && pierOk(p.x, p.n)) out.push(p);
  }
  return out;
}

export type TrussKind = 'bottom' | 'top' | 'vertical' | 'diagonal';
export interface TrussMember { kind: TrussKind; u0: number; v0: number; u1: number; v1: number }

/** Giàn một nhịp dài `len`: cánh dưới thẳng, cánh trên vòm từ h0 (đầu nhịp) lên h1 (giữa nhịp), thanh đứng ở mọi mắt, chéo xen kẽ. */
export function trussMembers(len: number, spec: { panel: number; h0: number; h1: number }): TrussMember[] {
  const panels = Math.max(1, Math.round(len / spec.panel));
  const du = len / panels;
  const h = (u: number): number => spec.h0 + (spec.h1 - spec.h0) * Math.sin((Math.PI * u) / len);
  const out: TrussMember[] = [];
  for (let k = 0; k <= panels; k++) out.push({ kind: 'vertical', u0: k * du, v0: 0, u1: k * du, v1: h(k * du) });
  for (let k = 0; k < panels; k++) {
    const a = k * du;
    const b = (k + 1) * du;
    out.push({ kind: 'bottom', u0: a, v0: 0, u1: b, v1: 0 });
    out.push({ kind: 'top', u0: a, v0: h(a), u1: b, v1: h(b) });
    out.push(k % 2 === 0 ? { kind: 'diagonal', u0: a, v0: 0, u1: b, v1: h(b) } : { kind: 'diagonal', u0: a, v0: h(a), u1: b, v1: 0 });
  }
  return out;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Mặt phẳng 4 đỉnh, pháp tuyến tính từ hình học và lật cho khớp hướng `out`. */
function quad(mb: MeshBuilder, p: [V3, V3, V3, V3], out: V3): void {
  let n = cross(sub(p[1], p[0]), sub(p[3], p[0]));
  const l = Math.hypot(...n) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l];
  const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
  if (flip) n = [-n[0], -n[1], -n[2]];
  const ids = p.map((q) => mb.vertex(q[0], q[1], q[2], n[0], n[1], n[2]));
  if (flip) { mb.tri(ids[0]!, ids[2]!, ids[1]!); mb.tri(ids[0]!, ids[3]!, ids[2]!); } else { mb.tri(ids[0]!, ids[1]!, ids[2]!); mb.tri(ids[0]!, ids[2]!, ids[3]!); }
}

const at = (s: DeckSample, off: number, y: number): V3 => [s.x + s.mx * off, y, -(s.n + s.my * off)];

/**
 * Bản mặt cầu có độ dày: mặt trên đúng cao độ, mặt dưới thấp hơn `thick`, hai mặt bên (dưới hẹp lại theo `taper`) và hai đầu.
 * Nơi `wall(x, n)` đúng (không phải sông) bản hạ xuống mặt đất thành tường chắn đặc (dốc dẫn/cầu cạn) thay vì trụ.
 */
export function addSlab(
  mb: MeshBuilder, samples: readonly DeckSample[], half: number, thick: number, taper: number, wall: (x: number, n: number) => boolean,
): void {
  const bottom = (s: DeckSample): number => (wall(s.x, s.n) ? 0 : Math.max(0, s.y - thick));
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    const ya = bottom(a);
    const yb = bottom(b);
    const bh = (s: DeckSample, yb0: number): number => (yb0 <= 0.001 ? half : half * taper);
    const [ha, hb] = [bh(a, ya), bh(b, yb)];
    quad(mb, [at(a, half, a.y), at(a, -half, a.y), at(b, -half, b.y), at(b, half, b.y)], [0, 1, 0]);
    quad(mb, [at(a, ha, ya), at(a, -ha, ya), at(b, -hb, yb), at(b, hb, yb)], [0, -1, 0]);
    const lft: V3 = [(a.nx + b.nx) / 2, 0, -(a.ny + b.ny) / 2];
    quad(mb, [at(a, half, a.y), at(b, half, b.y), at(b, hb, yb), at(a, ha, ya)], lft);
    quad(mb, [at(a, -half, a.y), at(b, -half, b.y), at(b, -hb, yb), at(a, -ha, ya)], [-lft[0], 0, -lft[2]]);
  }
  const first = samples[0]!;
  const last = samples.at(-1)!;
  for (const [s, dir] of [[first, -1], [last, 1]] as const) {
    const y0 = bottom(s);
    const h0 = y0 <= 0.001 ? half : half * taper;
    quad(mb, [at(s, half, s.y), at(s, -half, s.y), at(s, -h0, y0), at(s, h0, y0)], [dir * s.ny, 0, dir * s.nx]);
  }
}

/** Lan can hai bên (tại độ lệch ±offset): cột mỗi `every` m, hai thanh ngang liên tục (trên và giữa). */
export function addRailing(mb: MeshBuilder, samples: readonly DeckSample[], offset: number, every: number, height: number, col: RGB = [1, 1, 1]): void {
  const total = samples.at(-1)?.s ?? 0;
  for (const side of [1, -1]) {
    const pos = (s: DeckSample, y: number): V3 => [s.x + s.nx * offset * side, y, -(s.n + s.ny * offset * side)];
    for (let s = 0; s <= total + 1e-6; s += every) {
      const p = pointAtS(samples, s);
      addBeam(mb, pos(p, p.y), pos(p, p.y + height), 0.12, 0.12, col);
    }
    for (let i = 0; i + 1 < samples.length; i++) {
      const a = samples[i]!;
      const b = samples[i + 1]!;
      addBeam(mb, pos(a, a.y + height - 0.05), pos(b, b.y + height - 0.05), 0.1, 0.1, col);
      addBeam(mb, pos(a, a.y + height * 0.5), pos(b, b.y + height * 0.5), 0.07, 0.07, col);
    }
  }
}
