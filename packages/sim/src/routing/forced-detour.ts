import type { SimState } from '../engine/state.ts';
import { pathCost } from './astar.ts';
import { DEFAULT_TURN_PENALTIES, type RoutingGraph } from './graph.ts';
import { logitProbabilities } from './logit.ts';
import { DEFAULT_REROUTE_CONFIG, type RerouteDecision } from './reroute.ts';
import type { KPath } from './yen.ts';

// Xe không dùng app nhưng tuyến phía trước có cạnh đóng: tìm lại tuyến ngay trong chu kỳ đổi đường.
// Dùng chung heuristic chính xác và bộ đệm Yen của RoutingEngine (kPathsFor).
export interface ForcedDetourDeps {
  graph: RoutingGraph;
  edgeCost: Float64Array;
  closed: Uint8Array;
  kPathsFor: (edge: number, dest: number) => KPath[];
}

const sameRoute = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

export function forcedDetourFor(
  st: SimState, slot: number, route: { edges: Int32Array }, step: number, dest: number, deps: ForcedDetourDeps,
): RerouteDecision | 'no-route' | null {
  const s = st.store;
  let forced = false;
  for (let k = step; k < route.edges.length; k++) if (deps.closed[route.edges[k]!]) { forced = true; break; }
  if (!forced) return null;
  const oldTail = route.edges.slice(step);
  const edge = s.edge[slot]!;
  const paths = deps.kPathsFor(edge, dest);
  if (paths.length === 0) return 'no-route';
  if (sameRoute(paths[0]!.path, oldTail)) return null;
  const o = { edgeCost: deps.edgeCost, turnPenalty: DEFAULT_TURN_PENALTIES };
  const costOld = pathCost(deps.graph, oldTail, o, false);
  const costNew = paths[0]!.cost;
  const gain = costOld > 0 ? (costOld - costNew) / costOld : 0;
  const candidateRoutes = paths.map((p) => Int32Array.from(p.path));
  const candidateCosts = paths.map((p) => p.cost);
  return {
    vehicleId: s.id[slot]!, newRoute: Int32Array.from(paths[0]!.path), oldRoute: oldTail, costOld, costNew, gain,
    candidateRoutes, candidateCosts, probabilities: logitProbabilities(candidateCosts, DEFAULT_REROUTE_CONFIG.theta), picked: 0,
    reason: `Xe ${s.id[slot]} buộc đổi đường (cạnh phía trước bị đóng): ${costOld.toFixed(1)} s → ${costNew.toFixed(1)} s`,
  };
}
