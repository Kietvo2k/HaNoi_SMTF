import type { Turn } from '@smtf/shared';
import type { OsmRelation } from './osm.ts';

export interface TurnRestriction { from: number; via: number; to: number; kind: 'no' | 'only'; turn: Turn | null }

const TURN_OF_TAG: Readonly<Record<string, Turn>> = { left_turn: 'left', right_turn: 'right', straight_on: 'straight', u_turn: 'uturn' };

// Chỉ đọc restriction có via là node; via là way bỏ qua (ghi trong PLAN.md).
export function parseRestrictions(relations: readonly OsmRelation[]): TurnRestriction[] {
  const out: TurnRestriction[] = [];
  for (const r of relations) {
    const tag = r.tags?.restriction ?? '';
    if (r.tags?.type !== 'restriction' || tag === '') continue;
    const from = r.members.find((m) => m.role === 'from' && m.type === 'way');
    const via = r.members.find((m) => m.role === 'via' && m.type === 'node');
    const to = r.members.find((m) => m.role === 'to' && m.type === 'way');
    if (!from || !via || !to) continue;
    const kind = tag.startsWith('only_') ? 'only' : 'no';
    out.push({ from: from.ref, via: via.ref, to: to.ref, kind, turn: TURN_OF_TAG[tag.replace(/^(no|only)_/, '')] ?? null });
  }
  return out;
}
