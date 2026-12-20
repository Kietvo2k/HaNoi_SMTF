import type { RouteCandidateView, RoutingDecisionView } from '@smtf/shared';
import { astar, makeGeoHeuristic } from './astar.ts';
import { DEFAULT_TURN_PENALTIES, type RoutingGraph } from './graph.ts';
import type { RerouteDecision } from './reroute.ts';

export interface DecisionEntry { d: RerouteDecision; destNode: number }

/** Dựng lớp hiển thị đại diện một quyết định đổi đường (A* đã duyệt, ứng viên, đường cũ/mới, lý do). */
export function buildRoutingView(
  entries: readonly DecisionEntry[], g: RoutingGraph, edgeCost: Float64Array, closed: Uint8Array,
): RoutingDecisionView | null {
  if (entries.length === 0) return null;
  // Khi có cạnh đóng, ưu tiên hiển thị một quyết định buộc đổi đường; còn lại chọn mức lợi lớn nhất.
  const forced = entries.filter((e) => Array.from(e.d.oldRoute).some((x) => closed[x]));
  const pool = forced.length > 0 ? forced : entries;
  let best = pool[0]!;
  for (const e of pool) {
    if (e.d.gain > best.d.gain || (e.d.gain === best.d.gain && e.d.vehicleId < best.d.vehicleId)) best = e;
  }
  const d = best.d;
  const ids = (p: ArrayLike<number>): string[] => Array.from(p, (e) => g.edgeId[e]!);
  const search = astar(g, { kind: 'edge', edge: d.oldRoute[0]! }, best.destNode, {
    edgeCost, turnPenalty: DEFAULT_TURN_PENALTIES, closedEdges: closed,
    heuristic: makeGeoHeuristic(g, best.destNode),
  });
  const candidates: RouteCandidateView[] = d.candidateRoutes.map((p, k) => ({
    edgeIds: ids(p), costS: d.candidateCosts[k]!, probability: d.probabilities[k]!, picked: k === d.picked,
  }));
  return {
    vehicleId: d.vehicleId, oldEdgeIds: ids(d.oldRoute), newEdgeIds: ids(d.newRoute), candidates,
    expandedEdgeIds: ids(search.expanded), costOldS: d.costOld, costNewS: d.costNew, gain: d.gain, reason: d.reason,
  };
}
