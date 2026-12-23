import type { RouteTable } from '../routing/static-route.ts';
import { SNAPSHOT_STRIDE } from '@smtf/shared';
import type { EdgeGeometry, SimNetwork } from './network.ts';
import { CLS_MOTORBIKE, LANE_WIDTH_M } from './params.ts';
import type { SimState } from './state.ts';

const pt = new Float64Array(3);

/** Điểm cách đầu hình học s mét (kẹp vào [0, dài]); out = [x, y, hướng rad]. */
export function pointAlong(g: EdgeGeometry, s: number, out: Float64Array): void {
  const n = g.cum.length;
  const total = g.cum[n - 1]!;
  const d = Math.min(Math.max(s, 0), total);
  let k = 1;
  while (k < n - 1 && g.cum[k]! < d) k++;
  const x0 = g.xs[k - 1]!;
  const y0 = g.ys[k - 1]!;
  const seg = g.cum[k]! - g.cum[k - 1]!;
  const t = seg > 0 ? (d - g.cum[k - 1]!) / seg : 0;
  const dx = g.xs[k]! - x0;
  const dy = g.ys[k]! - y0;
  out[0] = x0 + t * dx;
  out[1] = y0 + t * dy;
  out[2] = Math.atan2(dy, dx);
}

/**
 * Ảnh chụp cho lớp vẽ: mỗi xe SNAPSHOT_STRIDE số [id, x, y, hướng, mã loại xe, tốc độ] theo thứ tự slot.
 * Xe lệch sang phải tim đường theo số làn (đi bên phải); xe máy lệch thêm theo nửa làn.
 */
export function writeSnapshot(sn: SimNetwork, st: SimState): Float32Array {
  const s = st.store;
  const buf = new Float32Array(s.count * SNAPSHOT_STRIDE);
  let k = 0;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    const e = s.edge[i]!;
    const g = sn.geom[e]!;
    const total = g.cum[g.cum.length - 1]!;
    pointAlong(g, (s.pos[i]! / sn.edgeLength[e]!) * total, pt);
    const laneInEdge = s.lane[i]! - sn.edgeLaneStart[e]!;
    const center = sn.edgeTwoWay[e] ? 0 : sn.edgeLanes[e]! / 2;
    const half = s.cls[i] === CLS_MOTORBIKE ? (s.sub[i] === 0 ? -0.25 : 0.25) : 0;
    const offset = (laneInEdge + 0.5 - center + half) * LANE_WIDTH_M;
    const h = pt[2]!;
    buf[k++] = s.id[i]!;
    buf[k++] = pt[0]! + Math.sin(h) * offset; // pháp tuyến bên phải của hướng (cos h, sin h) là (sin h, −cos h)
    buf[k++] = pt[1]! - Math.cos(h) * offset;
    buf[k++] = h;
    buf[k++] = s.cls[i]!;
    buf[k++] = s.speed[i]!;
  }
  return buf;
}

export const PATH_STRIDE = 3;

/** Mỗi xe [chỉ số cạnh, mét dọc hình học cạnh, cạnh kế tiếp hoặc −1], cùng thứ tự với writeSnapshot, để lớp vẽ biết xe ở đâu và sắp rẽ đi đâu. */
export function writePath(sn: SimNetwork, st: SimState, routes: RouteTable): Float32Array {
  const s = st.store;
  const out = new Float32Array(s.count * PATH_STRIDE);
  let k = 0;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    const e = s.edge[i]!;
    const cum = sn.geom[e]!.cum;
    out[k++] = e;
    out[k++] = (s.pos[i]! / sn.edgeLength[e]!) * cum[cum.length - 1]!;
    out[k++] = routes.list[s.route[i]!]!.edges[s.step[i]! + 1] ?? -1;
  }
  return out;
}
