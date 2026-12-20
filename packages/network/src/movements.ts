import { bearingDeg, turnOf, type Movement, type NetEdge, type NetNode, type Rules, type Turn } from '@smtf/shared';
import type { TurnRestriction } from './restrictions.ts';

const nfc = (s: string): string => s.normalize('NFC');
export const arrivalBearing = (e: NetEdge): number => bearingDeg(e.coords[e.coords.length - 2]!, e.coords[e.coords.length - 1]!);
const departureBearing = (e: NetEdge): number => bearingDeg(e.coords[0]!, e.coords[1]!);

export function buildMovements(
  nodes: readonly NetNode[], edges: readonly NetEdge[], restrictions: readonly TurnRestriction[], rules: Rules,
): Movement[] {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const outOf = new Map<string, NetEdge[]>();
  for (const e of edges) outOf.set(e.from, [...(outOf.get(e.from) ?? []), e]);
  const banned = (inE: NetEdge, outE: NetEdge, via: number, turn: Turn): boolean => {
    const onlys = restrictions.filter((r) => r.kind === 'only' && r.from === inE.osmWayId && r.via === via);
    if (onlys.length > 0 && !onlys.some((r) => r.to === outE.osmWayId)) return true;
    if (restrictions.some((r) => r.kind === 'no' && r.from === inE.osmWayId && r.via === via && r.to === outE.osmWayId)) return true;
    return rules.bannedTurns.some((b) => nfc(b.fromName) === nfc(inE.name) && nfc(b.toName) === nfc(outE.name) && b.turn === turn);
  };

  const movements: Movement[] = [];
  for (const inE of edges) {
    const node = nodeById.get(inE.to);
    if (!node || node.boundary) continue;
    const candidates = (outOf.get(inE.to) ?? []).map((outE) => ({ outE, turn: turnOf(arrivalBearing(inE), departureBearing(outE)) }));
    const allowed = candidates.filter((c) => c.turn !== 'uturn' && !banned(inE, c.outE, node.osmId, c.turn));
    const chosen = allowed.length > 0 ? allowed : candidates.filter((c) => c.turn === 'uturn');
    for (const c of chosen) {
      movements.push({ id: `${inE.id}>${c.outE.id}`, node: node.id, fromEdge: inE.id, toEdge: c.outE.id, turn: c.turn });
    }
  }
  return movements;
}
