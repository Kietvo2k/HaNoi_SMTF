import { SNAPSHOT_STRIDE } from '@smtf/shared';
import type { Frame } from '../sim/frames.ts';
import { STOP_SETBACK_M, type CutEdge, type RoadMap } from './road-map.ts';

// Đường đi khi vẽ: mỗi xe là một điểm chạy dọc làn của đoạn đường (cung `arc`, lệch phải `lat`). Sang đoạn mới thì đi
// theo đường cong nối điểm cuối làn cũ với làn mới; đổi làn thì lệch dần. Nhờ vậy xe không bao giờ nhảy cóc.
// Mô phỏng cho xe dừng ở đúng tâm nút, còn khi vẽ phải dừng sau vạch, nên điểm vẽ đi sau điểm mô phỏng một khoảng `lag`.
// Khoảng này chỉ tăng giảm dần dọc đoạn đường, không bù một lần lúc qua nút.
const SMOOTH_M = 2.5;            // lấy hướng trên đoạn ±2,5 m để chỗ gập của tim đường không làm xe giật
const LINK_PAST_M = 2;           // đường cong kết thúc sau mép nút phía ra
const LANE_RATE_MS = 1.6;        // đổi làn khi đang chạy: khoảng 2 giây một làn
const LANE_RATE_STOPPED_MS = 0.2;
const CATCH_UP = 0.35;           // khi bù khoảng tụt, xe vẽ nhanh hơn mô phỏng tối đa 35%
const FALL_BACK = 0.6;
const RESET_S = 6;               // hai ảnh cách nhau quá lâu (vừa tua) thì đặt lại, không nối

interface Link { x: number; y: number; hx: number; hy: number; from: number }
export interface Track { edge: Array<CutEdge | null>; arc: Float64Array; lat: Float64Array; from: Float64Array; to: Float64Array; link: Array<Link | null> }
export interface PathPoint { x: number; y: number; h: number }

/** Khoảng tụt ở cuối đoạn: đủ để dừng sau vạch, nhưng không đổi nhanh quá mức cho phép trên đoạn ngắn. */
const lagAtEnd = (e: CutEdge, lag0: number): number =>
  Math.min(lag0 + FALL_BACK * e.length, Math.max(lag0 - CATCH_UP * e.length, e.s1 + STOP_SETBACK_M));

const A = { x: 0, y: 0 };
const B = { x: 0, y: 0 };

/** Điểm trên tim đường, kéo thẳng ra ngoài hai đầu. */
function centre(e: CutEdge, s: number, out: { x: number; y: number }): void {
  const n = e.pts.length;
  let k = 1;
  while (k < n - 1 && e.cum[k]! < s) k++;
  const a = e.pts[k - 1]!;
  const b = e.pts[k]!;
  const t = (s - e.cum[k - 1]!) / (e.cum[k]! - e.cum[k - 1]! || 1);
  out.x = a[0] + (b[0] - a[0]) * t;
  out.y = a[1] + (b[1] - a[1]) * t;
}

function onLane(e: CutEdge, arc: number, lat: number, out: PathPoint): void {
  centre(e, arc - SMOOTH_M, A);
  centre(e, arc + SMOOTH_M, B);
  const h = Math.atan2(B.y - A.y, B.x - A.x);
  centre(e, arc, A);
  out.x = A.x + Math.sin(h) * lat;
  out.y = A.y - Math.cos(h) * lat;
  out.h = h;
}

/** Vị trí và hướng của xe tại cung `arc`; đang trong đường cong nối thì đi theo đường cong. */
export function pathPoint(e: CutEdge, arc: number, lat: number, link: Link | null, out: PathPoint): void {
  const to = e.s0 + STOP_SETBACK_M + LINK_PAST_M;
  if (!link || arc >= to) {
    onLane(e, arc, lat, out);
    return;
  }
  onLane(e, to, lat, out);
  const k = Math.hypot(out.x - link.x, out.y - link.y) * 0.36;
  const ex = Math.cos(out.h);
  const ey = Math.sin(out.h);
  const c: Curve = [link.x, link.y, link.x + link.hx * k, link.y + link.hy * k, out.x - ex * k, out.y - ey * k, out.x, out.y];
  bezier(c, evenParam(c, Math.max(0, (arc - link.from) / (to - link.from))), out);
}

type Curve = readonly [number, number, number, number, number, number, number, number];

function bezier(c: Curve, u: number, out: PathPoint): void {
  const w = 1 - u;
  const [a, b, d, e] = [w * w * w, 3 * w * w * u, 3 * w * u * u, u * u * u];
  out.x = a * c[0] + b * c[2] + d * c[4] + e * c[6];
  out.y = a * c[1] + b * c[3] + d * c[5] + e * c[7];
  const dx = w * w * (c[2] - c[0]) + 2 * w * u * (c[4] - c[2]) + u * u * (c[6] - c[4]);
  const dy = w * w * (c[3] - c[1]) + 2 * w * u * (c[5] - c[3]) + u * u * (c[7] - c[5]);
  if (Math.hypot(dx, dy) > 1e-6) out.h = Math.atan2(dy, dx);
}

const STEPS = 10;
const LEN = new Float64Array(STEPS + 1);
const Q: PathPoint = { x: 0, y: 0, h: 0 };

/** Tham số Bezier ứng với tỉ lệ quãng đường `share`, để xe chạy đều trong khúc cua. */
function evenParam(c: Curve, share: number): number {
  let [px, py] = [c[0], c[1]];
  for (let i = 1; i <= STEPS; i++) {
    bezier(c, i / STEPS, Q);
    LEN[i] = LEN[i - 1]! + Math.hypot(Q.x - px, Q.y - py);
    [px, py] = [Q.x, Q.y];
  }
  const want = share * LEN[STEPS]!;
  let i = 1;
  while (i < STEPS && LEN[i]! < want) i++;
  return Math.min(1, (i - 1 + (want - LEN[i - 1]!) / (LEN[i]! - LEN[i - 1]! || 1)) / STEPS);
}

const PT: PathPoint = { x: 0, y: 0, h: 0 };

/** Đặt mọi xe của ảnh `f` lên đường đi, nối tiếp từ ảnh liền trước. */
export function trackFrame(f: Frame, map: RoadMap, before: { frame: Frame; track: Track } | null): Track {
  const n = f.count;
  const t: Track = {
    edge: new Array<CutEdge | null>(n).fill(null), arc: new Float64Array(n), lat: new Float64Array(n), from: new Float64Array(n), to: new Float64Array(n), link: new Array<Link | null>(n).fill(null),
  };
  const dt = before ? f.simTimeS - before.frame.simTimeS : 0;
  const joined = before !== null && dt > 0 && dt <= RESET_S;
  for (let k = 0; k < n; k++) {
    const o = k * SNAPSHOT_STRIDE;
    const x = f.buf[o + 1]!;
    const y = f.buf[o + 2]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const j = joined ? before.frame.index.get(f.buf[o]!) : undefined;
    const was = j === undefined ? null : before!.track.edge[j]!;
    let e: CutEdge | null;
    let s: number;
    if (f.path) {
      const i = f.path[k * 2]!;
      e = map.edges[i] ?? map.shadows[i - map.edges.length] ?? null;
      s = f.path[k * 2 + 1]!;
    } else {
      const hit = map.locate(x, y, f.buf[o + 3]!, was?.id);
      e = hit?.edge ?? null;
      s = hit?.s ?? 0;
    }
    if (!e) continue;
    centre(e, s, A);
    centre(e, s - 0.01, B);
    const l = Math.hypot(A.x - B.x, A.y - B.y) || 1;
    const lat = ((x - A.x) * (A.y - B.y) - (y - A.y) * (A.x - B.x)) / l;
    const place = (lag0: number): void => {
      const lag1 = lagAtEnd(e, lag0);
      t.from[k] = -lag0;
      t.to[k] = e.length - lag1;
      t.arc[k] = s - lag0 - (s / (e.length || 1)) * (lag1 - lag0);
    };
    t.edge[k] = e;
    t.lat[k] = lat;
    if (j === undefined || !was) {
      place(e.s0 + STOP_SETBACK_M);
      continue;
    }
    const prev = before!.track;
    if (was === e) {
      place(-prev.from[j]!);
      const v = f.buf[o + 5]!;
      const step = Math.min(LANE_RATE_MS, LANE_RATE_STOPPED_MS + 0.3 * (Number.isFinite(v) ? v : 0)) * dt;
      t.lat[k] = prev.lat[j]! + Math.max(-step, Math.min(step, lat - prev.lat[j]!));
      t.link[k] = prev.link[j]!;
      continue;
    }
    place(was.length - prev.to[j]!);
    pathPoint(was, prev.to[j]!, prev.lat[j]!, prev.link[j]!, PT);
    t.link[k] = { x: PT.x, y: PT.y, hx: Math.cos(PT.h), hy: Math.sin(PT.h), from: t.from[k]! };
  }
  return t;
}

/** Quãng đường đã đi sau tỉ lệ `t` của nhịp, khớp vận tốc hai đầu nên tốc độ đổi êm và không lùi. */
export function easeTravel(total: number, v0: number, v1: number, dt: number, t: number): number {
  if (total <= 0) return total * t;
  const m0 = Math.min(3 * total, Math.max(0, v0 * dt));
  const m1 = Math.min(3 * total, Math.max(0, v1 * dt));
  const t2 = t * t;
  const t3 = t2 * t;
  return (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * total + (t3 - t2) * m1;
}
