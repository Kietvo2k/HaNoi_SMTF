import type { EdgeGeometry } from './network.ts';

// Xe phải chậm lại khi rẽ: bán kính quay suy từ góc rẽ, tốc độ suy từ gia tốc ngang người lái chịu được.
export const LATERAL_ACC = 3;          // m/s²
export const TURN_DECEL = 2;           // giảm tốc thoải mái trước khúc cua, m/s²
const LOOK_M = 5;                      // lấy hướng cách điểm rẽ 5 m để bỏ qua chỗ gập vụn của dữ liệu bản đồ
const RIGHT_TANGENT_M = 6;             // rẽ phải ôm sát góc, rẽ trái vòng rộng hơn
const LEFT_TANGENT_M = 10;
const MIN_TURN_MS = 2.5;
const IGNORE_RAD = 0.26;               // dưới 15° coi như đi thẳng

/** Điểm phải chậm lại trên một cạnh: cách đầu cạnh `pos` mét, tốc độ tối đa `v`. */
export interface SlowPoint { pos: number; v: number }

function at(g: EdgeGeometry, s: number): [number, number] {
  const n = g.cum.length;
  let k = 1;
  while (k < n - 1 && g.cum[k]! < s) k++;
  const seg = g.cum[k]! - g.cum[k - 1]! || 1;
  const t = Math.max(0, Math.min(1, (s - g.cum[k - 1]!) / seg));
  return [g.xs[k - 1]! + (g.xs[k]! - g.xs[k - 1]!) * t, g.ys[k - 1]! + (g.ys[k]! - g.ys[k - 1]!) * t];
}

/** Tốc độ tối đa khi đi a → b → c (đổi hướng tại b); Infinity nếu gần như thẳng. */
export function cornerSpeed(a: readonly [number, number], b: readonly [number, number], c: readonly [number, number]): number {
  const h0 = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const h1 = Math.atan2(c[1] - b[1], c[0] - b[0]);
  const turn = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); // dương là rẽ trái
  if (Math.abs(turn) < IGNORE_RAD) return Infinity;
  const radius = (turn > 0 ? LEFT_TANGENT_M : RIGHT_TANGENT_M) / Math.tan(Math.min(Math.abs(turn), 3) / 2);
  return Math.max(MIN_TURN_MS, Math.sqrt(LATERAL_ACC * radius));
}

const total = (g: EdgeGeometry): number => g.cum[g.cum.length - 1]!;

/** Tốc độ qua nút của từng chuyển động. */
export function movementSpeeds(geom: readonly EdgeGeometry[], from: Int32Array, to: Int32Array): Float64Array {
  return Float64Array.from(from, (f, m) => {
    const a = geom[f]!;
    const b = geom[to[m]!]!;
    return cornerSpeed(at(a, total(a) - LOOK_M), at(a, total(a)), at(b, LOOK_M));
  });
}

/** Chỗ gập gắt giữa cạnh, vị trí quy về chiều dài mô phỏng của cạnh. */
export function edgeBends(g: EdgeGeometry, lengthM: number): SlowPoint[] {
  const out: SlowPoint[] = [];
  for (let k = 1; k < g.cum.length - 1; k++) {
    const s = g.cum[k]!;
    const v = cornerSpeed(at(g, s - LOOK_M), at(g, s), at(g, s + LOOK_M));
    if (v !== Infinity) out.push({ pos: (s / total(g)) * lengthM, v });
  }
  return out;
}

/** Tốc độ mong muốn sau khi xét mọi khúc cua phía trước trên cạnh và lượt rẽ ở cuối cạnh. */
export function slowForTurns(v0: number, pos: number, bends: readonly SlowPoint[], toLine: number, turnV: number): number {
  let v = v0;
  if (turnV < v) v = Math.min(v, Math.sqrt(turnV * turnV + 2 * TURN_DECEL * Math.max(0, toLine)));
  for (const b of bends) if (b.pos >= pos && b.v < v) v = Math.min(v, Math.sqrt(b.v * b.v + 2 * TURN_DECEL * (b.pos - pos)));
  return v;
}
