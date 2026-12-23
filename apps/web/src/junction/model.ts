import { SNAPSHOT_STRIDE, type NetworkData, type SignalControllerView, type SignalMode } from '@smtf/shared';
import { MAX_PRESSURE_MIN_GREEN_S } from '@smtf/sim';
import { edgeAt, type RoadMap } from '../city3d/road-map.ts';
import type { Frame } from '../sim/frames.ts';
import { fmtSo } from '../sim/format.ts';
import { nodeDisplayName, normalizeStreetName } from '../sim/node-label.ts';

// Mô hình một giao lộ để người dùng bấm vào xem: các hướng vào, số xe đang tới và đang chờ, lý do đèn đang như vậy.
export interface Approach { edgeId: string; street: string; from: string; dir: readonly [number, number] }
export interface Junction { id: string; name: string; nodes: readonly string[]; x: number; y: number; signal: boolean; approaches: readonly Approach[] }
export interface ApproachCount { total: number; waiting: number; byClass: [number, number, number] }

export const WATCH_M = 80;         // camera đếm xe trong 80 m trước vạch
const UNNAMED = 'Đường chưa có tên';
const WAIT_SPEED_MS = 0.8;
const COMPASS = ['Đông', 'Đông Bắc', 'Bắc', 'Tây Bắc', 'Tây', 'Tây Nam', 'Nam', 'Đông Nam'] as const;

export function compass(dx: number, dy: number): string {
  return COMPASS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8]!;
}

/** Mọi giao lộ xem được: mỗi bộ điều khiển đèn là một giao lộ, cộng các ngã ba, ngã tư không đèn. */
export function buildJunctions(
  net: NetworkData, roads: RoadMap, toLocal: (lon: number, lat: number) => readonly [number, number],
  controllers: ReadonlyArray<{ id: string; nodes: readonly string[] }>,
): Junction[] {
  const nodeById = new Map(net.nodes.map((n) => [n.id, n]));
  const neighbours = new Map<string, Set<string>>();
  for (const e of net.edges) {
    for (const [a, b] of [[e.from, e.to], [e.to, e.from]] as const) neighbours.set(a, (neighbours.get(a) ?? new Set()).add(b));
  }
  const controlled = new Set(controllers.flatMap((c) => c.nodes));
  const groups = [
    ...controllers.map((c) => ({ id: c.id, nodes: c.nodes, signal: true })),
    ...net.nodes
      .filter((n) => !n.boundary && !controlled.has(n.id) && (neighbours.get(n.id)?.size ?? 0) >= 3)
      .map((n) => ({ id: n.id, nodes: [n.id], signal: false })),
  ];
  const used = new Map<string, number>();
  const list = groups.map((g): Junction => {
    const pts = g.nodes.map((id) => nodeById.get(id)!).map((n) => toLocal(n.lon, n.lat));
    const x = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const inside = new Set(g.nodes);
    const approaches = net.edges.filter((e) => inside.has(e.to) && !inside.has(e.from)).flatMap((e): Approach[] => {
      const ce = roads.byId.get(e.id);
      if (!ce) return [];
      const p = edgeAt(ce, Math.max(0, ce.length - 30));
      const l = Math.hypot(p.x - x, p.y - y) || 1;
      const dir = [(p.x - x) / l, (p.y - y) / l] as const;
      return [{ edgeId: e.id, street: normalizeStreetName(e.name) || UNNAMED, from: compass(dir[0], dir[1]), dir }];
    });
    return { id: g.id, name: crossingName(net, g.nodes, approaches), nodes: g.nodes, x, y, signal: g.signal, approaches };
  });
  // Hai phố có thể cắt nhau nhiều chỗ: đánh số cho khỏi lẫn trong danh sách chọn.
  return list.map((j) => {
    const n = (used.get(j.name) ?? 0) + 1;
    used.set(j.name, n);
    return n === 1 ? j : { ...j, name: `${j.name} (${n})` };
  });
}

/** Tên giao lộ là hai phố cắt nhau: phố đầu tiên và phố có tên khác, gần vuông góc với nó nhất. */
function crossingName(net: NetworkData, nodes: readonly string[], approaches: readonly Approach[]): string {
  const named = approaches.filter((a) => a.street !== UNNAMED);
  const a = named[0];
  const cross = a && named.filter((b) => b.street !== a.street)
    .sort((p, q) => Math.abs(p.dir[0] * a.dir[0] + p.dir[1] * a.dir[1]) - Math.abs(q.dir[0] * a.dir[0] + q.dir[1] * a.dir[1]))[0];
  if (a && cross) return `${a.street} – ${cross.street}`;
  const all = [...new Set(nodes.flatMap((id) => nodeDisplayName(net, id).split(' × ')))].filter((n) => !n.startsWith('Nút giao'));
  return all.slice(0, 2).join(' – ') || 'Giao lộ chưa có tên';
}

/** Gọi `visit` cho mỗi xe đang tới nút (trên cạnh vào, trong WATCH_M trước vạch). Bộ đếm và khung camera cùng dùng hàm này. */
function eachApproaching(
  j: Junction, roads: RoadMap, frame: Pick<Frame, 'buf' | 'count'>, visit: (edgeId: string, offset: number, distM: number) => void,
): void {
  const edges = new Set(j.approaches.map((a) => a.edgeId));
  for (let k = 0; k < frame.count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    const x = frame.buf[o + 1]!;
    const y = frame.buf[o + 2]!;
    if (Math.abs(x - j.x) > 160 || Math.abs(y - j.y) > 160) continue;
    const hit = roads.locate(x, y, frame.buf[o + 3]!);
    if (!hit || !edges.has(hit.edge.id)) continue;
    const distM = Math.max(0, hit.edge.length - hit.s);
    if (distM <= WATCH_M) visit(hit.edge.id, o, distM);
  }
}

export interface Incoming { id: number; cls: number; speedMs: number; edgeId: string; distM: number }

/** Các xe đang chạy vào nút, gần vạch nhất đứng trước. */
export function incomingVehicles(j: Junction, roads: RoadMap, frame: Pick<Frame, 'buf' | 'count'>): Incoming[] {
  const out: Incoming[] = [];
  eachApproaching(j, roads, frame, (edgeId, o, distM) => {
    out.push({ id: frame.buf[o]!, cls: frame.buf[o + 4]!, speedMs: frame.buf[o + 5]!, edgeId, distM });
  });
  return out.sort((a, b) => a.distM - b.distM);
}

/** Đếm xe trên từng hướng vào từ ảnh chụp của mô phỏng (vị trí gốc, chưa dời theo vạch). */
export function countApproaches(j: Junction, roads: RoadMap, frame: Pick<Frame, 'buf' | 'count'>): Map<string, ApproachCount> {
  const out = new Map<string, ApproachCount>(j.approaches.map((a) => [a.edgeId, { total: 0, waiting: 0, byClass: [0, 0, 0] }]));
  eachApproaching(j, roads, frame, (edgeId, o) => {
    const c = out.get(edgeId)!;
    c.total++;
    if (frame.buf[o + 5]! < WAIT_SPEED_MS) c.waiting++;
    const cls = frame.buf[o + 4]!;
    if (cls === 0 || cls === 1 || cls === 2) c.byClass[cls]++;
  });
  return out;
}

/** Giao lộ có đèn đang đông xe nhất; chưa có ảnh chụp nào thì lấy giao lộ đầu danh sách. */
export function busiestJunction(js: readonly Junction[], roads: RoadMap, frame: Pick<Frame, 'buf' | 'count'> | null): Junction | null {
  let best = js[0] ?? null;
  let most = -1;
  for (const j of frame ? js : []) {
    if (!j.signal) continue;
    let n = 0;
    for (const c of countApproaches(j, roads, frame!).values()) n += c.total;
    if (n > most) { most = n; best = j; }
  }
  return best;
}

/** Tên phố được đi trong một nhóm pha. */
export function phaseStreets(net: NetworkData, phaseIds: readonly string[]): string {
  const ids = new Set(phaseIds);
  const moves = new Set(net.phases.filter((p) => ids.has(p.id)).flatMap((p) => p.movements));
  const edges = new Set(net.movements.filter((m) => moves.has(m.id)).map((m) => m.fromEdge));
  const names = new Set(net.edges.filter((e) => edges.has(e.id)).map((e) => normalizeStreetName(e.name)).filter((n) => n !== ''));
  return [...names].join(', ') || 'hướng chưa có tên phố';
}

/** Tiêu đề nói đúng ai đang điều khiển đèn: chỉ chế độ áp lực mới là AI quyết định. */
export function whoDecides(mode: SignalMode, c: Pick<SignalControllerView, 'manualRemainingS'>): string {
  if (c.manualRemainingS !== null) return 'Bạn đang điều khiển';
  return mode === 'max-pressure' ? 'AI đang quyết định' : mode === 'actuated' ? 'Đèn cảm ứng đang chạy' : 'Đèn chạy hẹn giờ';
}

const MIN_GREEN_NOTE = ` Mỗi lượt phải xanh ít nhất ${MAX_PRESSURE_MIN_GREEN_S} giây mới được đổi.`;

/** Một câu nói vì sao đèn đang như vậy, dựng từ chính số liệu bộ chọn pha dùng. */
export function explainNow(mode: SignalMode, c: SignalControllerView, streets: readonly string[]): string {
  if (c.manualRemainingS !== null) return `Bạn đang giữ xanh hướng này, còn ${fmtSo(c.manualRemainingS)} giây. Hết giờ thì trả lại cho máy.`;
  const g = c.groups[c.activeGroup];
  const name = streets[c.activeGroup] ?? '';
  if (!g) return 'Chưa có dữ liệu đèn.';
  if (g.state === 1) return `Đang chuyển đèn, ${name} sắp hết lượt.`;
  if (g.state === 0) return 'Đang dọn nút: mọi hướng cùng đỏ để xe trong nút đi hết.';
  if (mode === 'fixed') return `${name} đang được đi. Đèn đổi theo giờ đặt sẵn, không nhìn lượng xe.`;
  if (mode === 'actuated') return `${name} đang được đi. Đèn giữ xanh khi còn xe tới, hết xe thì đổi.`;
  const others = c.groups.map((o, i) => ({ p: o.pressure, i })).filter((o) => o.i !== c.activeGroup);
  if (others.length === 0) return `${name} đang được đi.`;
  const top = others.reduce((a, b) => (b.p > a.p ? b : a));
  const gap = Math.round((g.pressure - top.p) * 10);
  const cmp = gap === 0 ? 'ngang với' : gap > 0 ? 'cao hơn' : 'nay đã thấp hơn';
  return `${name} đang được đi: áp lực ${fmtSo(g.pressure, 1)}, ${cmp} ${streets[top.i] ?? 'hướng kia'} (${fmtSo(top.p, 1)}).${gap < 0 ? MIN_GREEN_NOTE : ''}`;
}
