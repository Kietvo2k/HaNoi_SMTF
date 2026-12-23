import { SNAPSHOT_STRIDE } from '@smtf/shared';
import type { Frame } from '../sim/frames.ts';
import { bends, bodyEnd, bodyStart, makeLink, offsetFrom, onLane, onLink, type Link, type PathPoint } from './lane-curve.ts';
import type { CutEdge, RoadMap } from './road-map.ts';
import { obstacles, room, type Obstacles } from './vehicle-gap.ts';

// Xe khi vẽ là một tài xế bám theo xe trong mô phỏng. Mô phỏng coi giao lộ là một điểm: xe dừng đúng tâm nút và rẽ không giảm tốc.
// Lớp vẽ cho xe dừng sau vạch, phanh trước khi rẽ, ôm cua chậm rồi đuổi kịp dần; gia tốc luôn trong mức xe thật làm được.
const BLEND_M = 45;       // khoảng chuyển giữa chạy sát mô phỏng và chạy tụt sau để dừng đúng vạch
const ACC = 2.6;
const DEC = 4;
const DEC_TURN = 2.5;
const FOLLOW_S = 1.1;     // thời gian bù sai lệch với mô phỏng
const LOST_M = 70;        // tụt xa hơn thì coi như vừa tua, đặt lại
const RESET_S = 6;
const BEND_M = 5;
const DEC_HARD = 6;       // phanh gấp vì xe khác chen vào
const LANE_SLOPE = 0.16;  // đổi làn: lệch ngang tối đa 0,16 m mỗi mét đi tới
const LANE_EASE_M = 10;   // lệch chậm dần khi gần tới làn mới
const LANE_STEER = 0.06;  // mỗi nhịp chỉ đánh lái thêm chừng này
const LANE_KEEP = 1e-3;   // lệch dưới 1 cm thì giữ làn, dùng lại đường cong đã dựng
const SIDE_M = 0.6;       // không lấn sang nửa đường bên kia

/** Một đoạn đường trên hành trình: thân làn từ mốc `w`, đường cong `link` nằm ngay trước nó. */
export interface Seg { edge: CutEdge; a0: number; a1: number; w: number; lat: number; latWas: number; slope: number; slopeWas: number; link: Link | null }
/** Chuyển động của một xe trong một nhịp: từ (w0, v0) tới (w1, v1) với gia tốc đều. `at` là đoạn mô phỏng đang ở. */
export interface Motion { segs: readonly Seg[]; at: number; w0: number; v0: number; w1: number; v1: number; goal: number; ahead: number }
export type Track = Array<Motion | null>;

const RELINK_M = 35;      // còn xa nút thì chưa cần dựng lại đường cong theo làn đang đổi
const LANE_SHIFT_M = 6;
const SQUEEZE_M = 30;
const P: PathPoint = { x: 0, y: 0, h: 0 };

const segEnd = (g: Seg): number => g.w + g.a1 - g.a0;
const linkStart = (g: Seg): number => g.w - (g.link?.total ?? 0);
const smooth = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

function firstSeg(edge: CutEdge, lat: number): Seg {
  return { edge, a0: bodyStart(edge), a1: bodyEnd(edge), w: 0, lat, latWas: lat, slope: 0, slopeWas: 0, link: null };
}
/** Đi thẳng qua nút thì giữ nguyên vệt bánh, sang bên kia mới chuyển dần vào làn; rẽ thì vào thẳng làn mới. */
function nextSeg(g: Seg, edge: CutEdge, laneLat: number): Seg {
  let lat = laneLat;
  let link = makeLink(g.edge, g.lat, edge, lat);
  if (link.vMax === Infinity) {
    onLane(g.edge, g.a1, g.lat, P);
    const [x, y] = [P.x, P.y];
    const h = P.h;
    onLane(edge, bodyStart(edge), 0, P);
    const d = Math.hypot(P.x - x, P.y - y);
    const straight = offsetFrom(edge, bodyStart(edge), x + Math.cos(h) * d, y + Math.sin(h) * d);
    lat = Math.max(Math.min(laneLat, SIDE_M), laneLat - LANE_SHIFT_M, Math.min(laneLat + LANE_SHIFT_M, straight));
    link = makeLink(g.edge, g.lat, edge, lat);
  }
  return { edge, a0: bodyStart(edge), a1: bodyEnd(edge), w: segEnd(g) + link.total, lat, latWas: lat, slope: 0, slopeWas: 0, link };
}

/** Đổi vị trí mô phỏng (cung `s` trên đoạn `i`, có thể âm) sang mốc hành trình. */
function toPath(segs: readonly Seg[], i: number, s: number): number {
  const g = segs[i]!;
  if (s >= g.a0) return g.w + Math.min(s, g.a1) - g.a0;
  const p = segs[i - 1];
  if (!p || !g.link) return g.w + s - g.a0;
  const before = p.edge.length - p.a1; // phần nút thuộc đoạn trước
  if (s >= -before) return linkStart(g) + ((s + before) / (before + g.a0 || 1)) * g.link.total;
  return toPath(segs, i - 1, p.edge.length + s);
}

/** Đích bám theo: sát mô phỏng giữa đoạn, tụt dần để tới vạch dừng đúng lúc mô phỏng tới tâm nút. */
function goalOf(segs: readonly Seg[], i: number, s: number): number {
  const e = segs[i]!.edge;
  const out = e.length - segs[i]!.a1;
  const p = segs[i - 1];
  const into = p ? p.edge.length - p.a1 : 0;
  const r = Math.min(BLEND_M, e.length);
  const lag = into * (1 - smooth(s / (r || 1))) + out * smooth((s - e.length + r) / (r || 1));
  return toPath(segs, i, s - lag);
}

/** Tốc độ cao nhất ở cuối nhịp để vẫn kịp phanh trước mọi khúc cua phía trước. */
function turnLimit(segs: readonly Seg[], w: number): number {
  let v = Infinity;
  for (const g of segs) {
    for (const b of bends(g.edge)) {
      const d = g.w + b.arc - g.a0 - w;
      if (d > -BEND_M) v = Math.min(v, Math.sqrt(b.vMax ** 2 + 2 * DEC_TURN * Math.max(0, d - BEND_M)));
    }
    if (!g.link || g.link.vMax === Infinity || w >= g.w) continue;
    const d = Math.max(0, linkStart(g) - w);
    v = Math.min(v, Math.sqrt(g.link.vMax ** 2 + 2 * DEC_TURN * d));
  }
  return v;
}

function simEdge(map: RoadMap, i: number | undefined): CutEdge | null {
  return i === undefined || i < 0 ? null : map.edges[i] ?? map.shadows[i - map.edges.length] ?? null;
}

interface Now { edge: CutEdge; s: number; lat: number; v: number; next: CutEdge | null }

function readSim(f: Frame, k: number, map: RoadMap, hint: string | undefined): Now | null {
  const o = k * SNAPSHOT_STRIDE;
  const x = f.buf[o + 1]!;
  const y = f.buf[o + 2]!;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  let edge: CutEdge | null;
  let s: number;
  if (f.path) {
    edge = simEdge(map, f.path[k * 3]);
    s = f.path[k * 3 + 1]!;
  } else {
    const hit = map.locate(x, y, f.buf[o + 3]!, hint);
    edge = hit?.edge ?? null;
    s = hit?.s ?? 0;
  }
  if (!edge) return null;
  const v = f.buf[o + 5]!;
  return { edge, s, lat: offsetFrom(edge, s, x, y), v: Number.isFinite(v) ? v : 0, next: f.path ? simEdge(map, f.path[k * 3 + 2]) : null };
}

/** Phần lớn nhịp không có gì đổi: xe giữ làn, còn trên đoạn cũ, đoạn sắp tới như đã nối. Khi đó dùng lại nguyên hành trình. */
function unchanged(m: Motion, n: Now): boolean {
  const g = m.segs[m.at]!;
  const p = m.segs[m.at + 1];
  return g.edge === n.edge && g.slope === 0 && g.slopeWas === 0 && g.lat === g.latWas && Math.abs(n.lat - g.lat) < LANE_KEEP * LANE_EASE_M
    && segEnd(m.segs[0]!) > m.w1 - 1 && (n.next ? p?.edge === n.next && !!p.link && Math.abs(p.link.from - g.lat) < 0.01 : !p);
}

/** Hành trình tới lúc này: bỏ đoạn đã qua, thêm đoạn mới, nối sẵn đoạn sắp tới để biết trước khúc cua. */
function extend(m: Motion, n: Now): { segs: Seg[]; at: number } {
  if (unchanged(m, n)) return { segs: m.segs as Seg[], at: m.at };
  let segs = m.segs.slice(0, m.at + 1);
  const old = segs[m.at]!;
  if (old.edge !== n.edge) {
    const planned = m.segs[m.at + 1];
    segs.push(planned?.edge === n.edge && m.w1 > linkStart(planned) ? planned : nextSeg(old, n.edge, n.lat));
  }
  let at = segs.length - 1;
  const g = segs[at]!;
  // Đổi làn bằng cách đánh lái từ từ: độ xiên đổi dần nên xe không trượt ngang, không lắc đầu.
  const go = m.w1 - Math.max(m.w0, g.w);
  if (go > 0 || g.slope !== g.slopeWas || g.lat !== g.latWas) {
    const want = Math.max(-LANE_SLOPE, Math.min(LANE_SLOPE, (n.lat - g.lat) / LANE_EASE_M));
    const slope = g.slope + Math.max(-LANE_STEER, Math.min(LANE_STEER, want - g.slope));
    const still = Math.abs(slope) < LANE_KEEP && g.slope === 0 && g.slopeWas === 0 && g.lat === g.latWas;
    if (!still) segs[at] = { ...g, latWas: g.lat, slopeWas: g.slope, slope: Math.abs(slope) < LANE_KEEP ? 0 : slope };
  }
  const drop = segs.findIndex((q) => segEnd(q) > m.w1 - 1);
  if (drop > 0) { segs = segs.slice(drop); at -= drop; }
  if (n.next) {
    const planned = m.segs[m.at + 1];
    const last = segs[at]!;
    segs.push(planned?.edge === n.next && planned.link && last.edge === old.edge && (Math.abs(planned.link.from - last.lat) < 0.01 || linkStart(planned) - m.w1 > RELINK_M) ? planned : nextSeg(last, n.next, last.lat));
  }
  return { segs, at };
}

/** Xe mới hiện ra: coi như vừa chạy đều tới chỗ này. */
function begin(n: Now, dt: number): Motion {
  const segs = [firstSeg(n.edge, n.lat)];
  if (n.next) segs.push(nextSeg(segs[0]!, n.next, n.lat));
  const w = goalOf(segs, 0, n.s);
  return { segs, at: 0, w0: w - n.v * dt, v0: n.v, w1: w, v1: n.v, goal: w, ahead: n.s };
}

function drive(m: Motion, n: Now, dt: number, obs: Obstacles, id: number, cls: number): Motion {
  const { segs, at } = extend(m, n);
  const goal = goalOf(segs, at, n.s);
  const w0 = m.w1;
  const v0 = m.v1;
  if (Math.abs(goal - w0) > LOST_M) return begin(n, dt);
  const vg = Math.max(0, (goal - m.goal) / dt);
  let v1 = vg + (goal - w0 - ((v0 + vg) / 2) * dt) / FOLLOW_S;
  v1 = Math.max(v0 - DEC * dt, Math.min(v0 + ACC * dt, v1, turnLimit(segs, w0 + v0 * dt)));
  // Đuổi kịp mô phỏng thì chỉ nhanh hơn chút ít, không phóng.
  v1 = Math.min(v1, Math.max(n.v, vg) * 1.2 + 1.5);
  // Giữ khoảng cách với đuôi xe trước, phanh gấp tới mức xe thật phanh được.
  const gap = Math.max(0, room(obs, segs, w0, id, cls));
  v1 = Math.max(Math.min(v1, Math.sqrt(2 * DEC * gap)), v0 - DEC_HARD * dt, 0);
  let go = ((v0 + v1) / 2) * dt;
  // Vạch dừng thì không vượt, trừ khi mô phỏng đang chạy và nhịp sau đã qua nút: khi đó đi thẳng luôn, khỏi phanh hờ.
  const crossing = n.v > 2 && n.edge.length - n.s < n.v * dt;
  const line = crossing ? Infinity : Math.max(0, segEnd(segs[at]!) - w0);
  v1 = Math.min(v1, Math.sqrt(n.v * n.v + 2 * DEC * line));
  if (go > line) { go = line; v1 = Math.max(0, Math.min(v1, (2 * go) / dt - v0)); }
  else go = ((v0 + v1) / 2) * dt;
  const g = segs[at]!;
  if (g.slope !== 0 || g.slopeWas !== 0) segs[at] = { ...g, lat: g.lat + ((g.slope + g.slopeWas) / 2) * Math.max(0, w0 + go - Math.max(w0, g.w)) };
  return { segs, at, w0, v0, w1: w0 + go, v1, goal, ahead: n.s };
}

/** Lái mọi xe thêm một nhịp tới ảnh `f`, xe đi trước tính trước. */
export function trackFrame(f: Frame, map: RoadMap, before: { frame: Frame; track: Track } | null): Track {
  const track: Track = new Array<Motion | null>(f.count).fill(null);
  const dt = before ? f.simTimeS - before.frame.simTimeS : 0;
  const joined = before !== null && dt > 0 && dt <= RESET_S;
  const moving: Array<{ k: number; m: Motion; n: Now; fresh: boolean; left: number }> = [];
  for (let k = 0; k < f.count; k++) {
    const j = joined ? before.frame.index.get(f.buf[k * SNAPSHOT_STRIDE]!) : undefined;
    const m = j === undefined ? null : before!.track[j]!;
    const n = readSim(f, k, map, m?.segs[m.at]!.edge.id);
    if (!n) continue;
    const now = m ?? begin(n, joined ? dt : 0);
    moving.push({ k, m: now, n, fresh: !m, left: segEnd(now.segs[now.at]!) - now.w1 });
  }
  moving.sort((a, b) => a.left - b.left);
  const obs = obstacles(moving.map(({ k, m, n }) => ({ id: f.buf[k * SNAPSHOT_STRIDE]!, cls: f.buf[k * SNAPSHOT_STRIDE + 4]!, m, s: n.s, edge: n.edge })));
  for (const { k, m, n, fresh } of moving) {
    const o = k * SNAPSHOT_STRIDE;
    if (fresh) {
      // Xe vừa hiện ra (mới vào khu, vừa tua): lùi lại nếu chỗ đó đã có đuôi xe trước.
      const back = Math.min(0, Math.max(-SQUEEZE_M, room(obs, m.segs, m.w1, f.buf[o]!, f.buf[o + 4]!)));
      obs.moved(f.buf[o]!, back);
      track[k] = { ...m, w0: m.w0 + back, w1: m.w1 + back };
      continue;
    }
    const next = drive(m, n, dt, obs, f.buf[o]!, f.buf[o + 4]!);
    obs.moved(f.buf[o]!, next.w1 - m.w1);
    track[k] = next;
  }
  return track;
}

/** Vị trí, hướng và tốc độ của xe sau tỉ lệ `t` của nhịp dài `dt`; trả tốc độ. */
export function motionAt(m: Motion, dt: number, t: number, out: PathPoint): number {
  const total = m.w1 - m.w0;
  // Dừng hẳn giữa nhịp: phanh đều rồi đứng yên, không nhích tới cuối nhịp.
  const span = m.v1 === 0 && m.v0 > 0 ? Math.min(dt, (2 * total) / m.v0) : dt;
  const x = Math.min(1, span > 0 ? (t * dt) / span : 1);
  const w = m.w0 + (m.v0 * x + ((m.v1 - m.v0) * x * x) / 2) * span;
  let i = m.segs.length - 1;
  while (i > 0 && linkStart(m.segs[i]!) > w) i--;
  const g = m.segs[i]!;
  if (g.link && w < g.w) onLink(g.link, w - linkStart(g), out);
  else {
    const u = total > 0.01 ? (w - m.w0) / total : 1;
    const slope = g.slopeWas + (g.slope - g.slopeWas) * u;
    onLane(g.edge, g.a0 + w - g.w, g.latWas + ((g.slopeWas + slope) / 2) * (w - Math.max(m.w0, g.w)), out);
    out.h -= Math.atan(slope);
  }
  return m.v0 + (m.v1 - m.v0) * x;
}
