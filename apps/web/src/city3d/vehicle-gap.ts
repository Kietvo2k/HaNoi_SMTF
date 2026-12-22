import type { CutEdge } from './road-map.ts';
import type { Motion, Seg } from './vehicle-path.ts';

// Khoảng trống tới đuôi xe trước, tính trên chính đường xe được vẽ để hai xe không đè lên nhau.
const LENGTH_M: Readonly<Record<number, number>> = { 0: 1.9, 1: 4.5, 2: 12 };
const WIDTH_M: Readonly<Record<number, number>> = { 0: 0.7, 1: 1.8, 2: 2.5 };
const GAP_M = 0.3;
const lengthOf = (cls: number): number => LENGTH_M[cls] ?? 4.5;
const widthOf = (cls: number): number => WIDTH_M[cls] ?? 1.8;

interface Item { id: number; cls: number; arc: number; lat: number; s: number; on: CutEdge }
export interface Obstacles { at: Map<CutEdge, Item[]>; simAt: Map<number, { s: number; on: CutEdge }>; moved(id: number, d: number): void }

/** Chỗ xe đang đứng, tính theo cung của từng đoạn; xe trên đường cong tính cho cả đoạn vào lẫn đoạn ra. */
function places(segs: readonly Seg[], w: number): Array<{ edge: CutEdge; arc: number; lat: number }> {
  let i = segs.length - 1;
  while (i > 0 && segs[i]!.w - (segs[i]!.link?.total ?? 0) > w) i--;
  const g = segs[i]!;
  const here = [{ edge: g.edge, arc: g.a0 + w - g.w, lat: g.lat }];
  const p = segs[i - 1];
  if (w < g.w && p) here.push({ edge: p.edge, arc: p.a0 + w - p.w, lat: p.lat });
  return here;
}

export function obstacles(list: ReadonlyArray<{ id: number; cls: number; m: Motion; s: number; edge: CutEdge }>): Obstacles {
  const at = new Map<CutEdge, Item[]>();
  const own = new Map<number, Item[]>();
  const simAt = new Map<number, { s: number; on: CutEdge }>();
  for (const { id, cls, m, s, edge } of list) {
    simAt.set(id, { s, on: edge });
    const mine: Item[] = [];
    for (const p of places(m.segs, m.w1)) {
      const it: Item = { id, cls, arc: p.arc, lat: p.lat, s, on: edge };
      mine.push(it);
      const row = at.get(p.edge);
      if (row) row.push(it);
      else at.set(p.edge, [it]);
    }
    own.set(id, mine);
  }
  return { at, simAt, moved: (id, d) => { for (const it of own.get(id) ?? []) it.arc += d; } };
}

/** Quãng còn đi được trước khi chạm đuôi xe gần nhất phía trước (m). */
export function room(obs: Obstacles, segs: readonly Seg[], w: number, id: number, cls: number): number {
  let free = Infinity;
  const me = obs.simAt.get(id);
  for (const p of places(segs, w)) {
    for (const q of obs.at.get(p.edge) ?? []) {
      if (q.id === id || q.arc < p.arc || (q.arc === p.arc && q.id > id)) continue;
      if (Math.abs(q.lat - p.lat) > (widthOf(cls) + widthOf(q.cls)) / 2 - 0.1) continue;
      if (me && me.on === q.on && me.s > q.s) continue; // trong mô phỏng xe này đã chen lên trước
      free = Math.min(free, q.arc - lengthOf(q.cls) - GAP_M - p.arc);
    }
  }
  return free;
}
