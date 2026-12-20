import { bearingDeg, turnOf, type Movement, type NetEdge, type NetNode, type Rules, type Turn } from '@smtf/shared';
import type { TurnRestriction } from './restrictions.ts';

const nfc = (s: string): string => s.normalize('NFC');
export const arrivalBearing = (e: NetEdge): number => bearingDeg(e.coords[e.coords.length - 2]!, e.coords[e.coords.length - 1]!);
const departureBearing = (e: NetEdge): number => bearingDeg(e.coords[0]!, e.coords[1]!);

const countWay = (list: readonly NetEdge[], wayId: number): number => list.filter((e) => e.osmWayId === wayId).length;

export function buildMovements(
  nodes: readonly NetNode[], edges: readonly NetEdge[], restrictions: readonly TurnRestriction[], rules: Rules,
): Movement[] {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const outOf = new Map<string, NetEdge[]>();
  const inOf = new Map<string, NetEdge[]>();
  for (const e of edges) {
    outOf.set(e.from, [...(outOf.get(e.from) ?? []), e]);
    inOf.set(e.to, [...(inOf.get(e.to) ?? []), e]);
  }
  const movements: Movement[] = [];
  for (const inE of edges) {
    const node = nodeById.get(inE.to);
    if (!node || node.boundary) continue;
    const outs = outOf.get(inE.to) ?? [];
    // Restriction trỏ tới way không còn trong mạng thì không áp được: bỏ qua thay vì cấm hết.
    const here = restrictions.filter((r) => r.from === inE.osmWayId && r.via === node.osmId && outs.some((e) => e.osmWayId === r.to));
    // Way from/to đi xuyên qua nút via thì có 2 cạnh cùng way: dùng loại rẽ trong tag để chọn đúng cạnh.
    const hit = (r: TurnRestriction, outE: NetEdge, turn: Turn): boolean => r.to === outE.osmWayId
      && (r.turn === null || r.turn === turn || (countWay(outs, r.to) < 2 && countWay(inOf.get(inE.to) ?? [], r.from) < 2));
    const banned = (outE: NetEdge, turn: Turn): boolean => {
      const onlys = here.filter((r) => r.kind === 'only');
      if (onlys.length > 0 && !onlys.some((r) => hit(r, outE, turn))) return true;
      if (here.some((r) => r.kind === 'no' && hit(r, outE, turn))) return true;
      return rules.bannedTurns.some((b) => nfc(b.fromName) === nfc(inE.name) && nfc(b.toName) === nfc(outE.name) && b.turn === turn);
    };
    const candidates = outs.map((outE) => ({ outE, turn: turnOf(arrivalBearing(inE), departureBearing(outE)) }));
    const allowed = candidates.filter((c) => c.turn !== 'uturn' && !banned(c.outE, c.turn));
    const chosen = allowed.length > 0 ? allowed : candidates.filter((c) => c.turn === 'uturn');
    for (const c of chosen) {
      movements.push({ id: `${inE.id}>${c.outE.id}`, node: node.id, fromEdge: inE.id, toEdge: c.outE.id, turn: c.turn });
    }
  }
  return movements;
}
