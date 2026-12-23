import { cornerSpeed } from '@smtf/sim';
import { STOP_SETBACK_M, type CutEdge } from './road-map.ts';

// Hình học đường xe chạy: thân làn (song song tim đường) và đường cong nối làn này sang làn kia qua nút.
const SMOOTH_M = 4;     // bo chỗ gập của tim đường trên đoạn ±4 m
const LINK_PAST_M = 2;  // đường cong kết thúc sau mép nút phía ra
const JOINT_M = 6;      // chỗ nối hai đoạn không phải giao lộ
const LOOK_M = 5;       // cùng cách đo góc rẽ với mô phỏng
const EASE = 1.1;       // xe vẽ được nhanh hơn tốc độ rẽ của mô phỏng 10% để khỏi tụt dần
const STEPS = 12;

export interface PathPoint { x: number; y: number; h: number }
type P2 = { x: number; y: number };
/** `from` là độ lệch ngang lúc vào đường cong, để biết khi nào phải dựng lại. */
export interface Link { c: readonly number[]; len: Float64Array; total: number; vMax: number; from: number }

const A: P2 = { x: 0, y: 0 };
const B: P2 = { x: 0, y: 0 };
const Q: PathPoint = { x: 0, y: 0, h: 0 };

/** Cung bắt đầu và kết thúc phần thân làn; ngoài hai mốc này xe đi trên đường cong nối. */
export function bodyStart(e: CutEdge): number {
  return Math.min(e.length * 0.25, e.s0 > 0 ? e.s0 + STOP_SETBACK_M + LINK_PAST_M : JOINT_M);
}
export function bodyEnd(e: CutEdge): number {
  return Math.max(e.length * 0.75, e.length - (e.s1 > 0 ? e.s1 + STOP_SETBACK_M : JOINT_M));
}

/** Điểm trên tim đường, kéo thẳng ra ngoài hai đầu. */
export function centre(e: CutEdge, s: number, out: P2): void {
  const n = e.pts.length;
  let k = 1;
  while (k < n - 1 && e.cum[k]! < s) k++;
  const a = e.pts[k - 1]!;
  const b = e.pts[k]!;
  const t = (s - e.cum[k - 1]!) / (e.cum[k]! - e.cum[k - 1]! || 1);
  out.x = a[0] + (b[0] - a[0]) * t;
  out.y = a[1] + (b[1] - a[1]) * t;
}

export function onLane(e: CutEdge, arc: number, lat: number, out: PathPoint): void {
  centre(e, arc - SMOOTH_M, A);
  centre(e, arc + SMOOTH_M, B);
  const h = Math.atan2(B.y - A.y, B.x - A.x);
  const [mx, my] = [(A.x + B.x) / 4, (A.y + B.y) / 4];
  centre(e, arc, A);
  out.x = mx + A.x / 2 + Math.sin(h) * lat;
  out.y = my + A.y / 2 - Math.cos(h) * lat;
  out.h = h;
}

/** Độ lệch ngang (dương là bên phải) của điểm (x, y) so với tim đường tại cung `s`. */
export function offsetFrom(e: CutEdge, s: number, x: number, y: number): number {
  centre(e, s, A);
  centre(e, s - 0.01, B);
  const l = Math.sqrt((A.x - B.x) ** 2 + (A.y - B.y) ** 2) || 1;
  return ((x - A.x) * (A.y - B.y) - (y - A.y) * (A.x - B.x)) / l;
}

function bezier(c: readonly number[], u: number, out: PathPoint): void {
  const w = 1 - u;
  const [a, b, d, e] = [w * w * w, 3 * w * w * u, 3 * w * u * u, u * u * u];
  out.x = a * c[0]! + b * c[2]! + d * c[4]! + e * c[6]!;
  out.y = a * c[1]! + b * c[3]! + d * c[5]! + e * c[7]!;
  const dx = w * w * (c[2]! - c[0]!) + 2 * w * u * (c[4]! - c[2]!) + u * u * (c[6]! - c[4]!);
  const dy = w * w * (c[3]! - c[1]!) + 2 * w * u * (c[5]! - c[3]!) + u * u * (c[7]! - c[5]!);
  if (dx * dx + dy * dy > 1e-12) out.h = Math.atan2(dy, dx);
}

function pointOf(e: CutEdge, s: number): [number, number] {
  centre(e, Math.max(0, s), A);
  return [A.x, A.y];
}

export interface Bend { arc: number; vMax: number }
const bendsOf = new WeakMap<CutEdge, Bend[]>();

/** Những chỗ gập giữa đoạn đường cần giảm tốc. */
export function bends(e: CutEdge): readonly Bend[] {
  const hit = bendsOf.get(e);
  if (hit) return hit;
  const out: Bend[] = [];
  for (let k = 1; k < e.pts.length - 1; k++) {
    const arc = e.cum[k]!;
    const vMax = EASE * cornerSpeed(pointOf(e, arc - LOOK_M), pointOf(e, arc), pointOf(e, Math.min(e.length, arc + LOOK_M)));
    if (vMax !== Infinity) out.push({ arc, vMax });
  }
  bendsOf.set(e, out);
  return out;
}

/** Đường cong từ cuối thân làn `a` sang đầu thân làn `b`, kèm tốc độ tối đa để ôm cua êm. */
export function makeLink(a: CutEdge, latA: number, b: CutEdge, latB: number): Link {
  onLane(a, bodyEnd(a), latA, Q);
  const s = { ...Q };
  onLane(b, bodyStart(b), latB, Q);
  const k = Math.hypot(Q.x - s.x, Q.y - s.y) * 0.38;
  const c = [s.x, s.y, s.x + Math.cos(s.h) * k, s.y + Math.sin(s.h) * k, Q.x - Math.cos(Q.h) * k, Q.y - Math.sin(Q.h) * k, Q.x, Q.y];
  const len = new Float64Array(STEPS + 1);
  let [px, py] = [s.x, s.y];
  for (let i = 1; i <= STEPS; i++) {
    bezier(c, i / STEPS, Q);
    len[i] = len[i - 1]! + Math.sqrt((Q.x - px) ** 2 + (Q.y - py) ** 2);
    [px, py] = [Q.x, Q.y];
  }
  const total = Math.max(0.01, len[STEPS]!);
  const vMax = EASE * cornerSpeed(pointOf(a, a.length - LOOK_M), pointOf(a, a.length), pointOf(b, Math.min(LOOK_M, b.length)));
  return { c, len, total, vMax, from: latA };
}

export function onLink(l: Link, d: number, out: PathPoint): void {
  const want = Math.max(0, Math.min(l.total, d));
  let i = 1;
  while (i < STEPS && l.len[i]! < want) i++;
  bezier(l.c, Math.min(1, (i - 1 + (want - l.len[i - 1]!) / (l.len[i]! - l.len[i - 1]! || 1)) / STEPS), out);
}
