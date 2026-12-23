import type { CutEdge } from './road-map.ts';
import type { Motion, Seg } from './vehicle-path.ts';

// Khoảng trống tới đuôi xe trước, tính trên chính đường xe được vẽ để hai xe không đè lên nhau.
const LENGTH_M: readonly number[] = [1.9, 4.5, 12];
const WIDTH_M: readonly number[] = [0.7, 1.8, 2.5];
const GAP_M = 0.3;
const lengthOf = (cls: number): number => LENGTH_M[cls] ?? 4.5;
const widthOf = (cls: number): number => WIDTH_M[cls] ?? 1.8;

interface Item { id: number; cls: number; arc: number; lat: number; s: number; on: CutEdge; twin: Item | null }
export interface Obstacles { at: Map<CutEdge, Item[]>; own: Map<number, Item>; moved(id: number, d: number): void }

interface Place { edge: CutEdge | null; arc: number; lat: number }
const HERE: readonly [Place, Place] = [{ edge: null, arc: 0, lat: 0 }, { edge: null, arc: 0, lat: 0 }];

/** Chỗ xe đang đứng, tính theo cung của từng đoạn; xe trên đường cong tính cho cả đoạn vào lẫn đoạn ra. Ghi vào HERE, khỏi cấp phát. */
function locate(segs: readonly Seg[], w: number): void {
  let i = segs.length - 1;
  while (i > 0 && segs[i]!.w - (segs[i]!.link?.total ?? 0) > w) i--;
  const g = segs[i]!;
  const [a, b] = HERE;
  a.edge = g.edge;
  a.arc = g.a0 + w - g.w;
  a.lat = g.lat;
  const p = w < g.w ? segs[i - 1] : undefined;
  b.edge = p ? p.edge : null;
  if (!p) return;
  b.arc = p.a0 + w - p.w;
  b.lat = p.lat;
}

export function obstacles(list: ReadonlyArray<{ id: number; cls: number; m: Motion; s: number; edge: CutEdge }>): Obstacles {
  const at = new Map<CutEdge, Item[]>();
  const own = new Map<number, Item>();
  for (const { id, cls, m, s, edge } of list) {
    locate(m.segs, m.w1);
    let twin: Item | null = null;
    for (const p of HERE) {
      if (!p.edge) continue;
      twin = { id, cls, arc: p.arc, lat: p.lat, s, on: edge, twin };
      const row = at.get(p.edge);
      if (row) row.push(twin);
      else at.set(p.edge, [twin]);
    }
    if (twin) own.set(id, twin);
  }
  return { at, own, moved: (id, d) => { for (let it = own.get(id) ?? null; it; it = it.twin) it.arc += d; } };
}

/** Quãng còn đi được trước khi chạm đuôi xe gần nhất phía trước (m). */
export function room(obs: Obstacles, segs: readonly Seg[], w: number, id: number, cls: number): number {
  let free = Infinity;
  const me = obs.own.get(id);
  const wide = widthOf(cls);
  locate(segs, w);
  for (const p of HERE) {
    const row = p.edge ? obs.at.get(p.edge) : undefined;
    if (!row) continue;
    for (const q of row) {
      if (q.arc < p.arc || q.id === id || (q.arc === p.arc && q.id > id)) continue;
      if (Math.abs(q.lat - p.lat) > (wide + widthOf(q.cls)) / 2 - 0.1) continue;
      if (me && me.on === q.on && me.s > q.s) continue; // trong mô phỏng xe này đã chen lên trước
      free = Math.min(free, q.arc - lengthOf(q.cls) - GAP_M - p.arc);
    }
  }
  return free;
}
