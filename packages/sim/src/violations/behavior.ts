import type { RoutingGraph } from '../routing/graph.ts';
import { DEFAULT_TURN_PENALTIES } from '../routing/graph.ts';
import { astar, makeGeoHeuristic } from '../routing/astar.ts';
import { addRoute, type Route, type RouteTable } from '../routing/static-route.ts';
import { CLS_BUS } from '../engine/params.ts';
import type { SimNetwork } from '../engine/network.ts';
import type { SimState } from '../engine/state.ts';
import { isReckless, recklessKind, RECKLESS_BANNED_LEFT, RECKLESS_WRONG_WAY } from './reckless.ts';

// Hành vi của xe liều (spec 5.5): gán loại theo băm (seed, id) khi đặt xe vào mạng; với đi sai chiều
// và rẽ trái cấm, sửa tuyến để xe đi qua cạnh bóng / chuyển động rẽ trái cấm một lần rồi trở lại.
export class RecklessBehavior {
  private readonly sn: SimNetwork;
  private readonly graph: RoutingGraph;
  private readonly routes: RouteTable;
  private readonly seed: number;
  private readonly share: number;
  private readonly closed: Uint8Array | undefined;
  private readonly sourceMoveIds: Set<string>;

  constructor(sn: SimNetwork, graph: RoutingGraph, routes: RouteTable, seed: number, share: number,
    closed?: Uint8Array) {
    if (!Number.isFinite(share) || share < 0 || share > 1) throw new Error(`Tỷ lệ xe liều phải trong 0..1, nhận ${share}`);
    this.sn = sn;
    this.graph = graph;
    this.routes = routes;
    this.seed = seed;
    this.share = share;
    this.closed = closed;
    this.sourceMoveIds = new Set(sn.source.movements.map((m) => m.id));
  }

  onPlace(st: SimState, slot: number): void {
    const s = st.store;
    const id = s.id[slot]!;
    const cls = s.cls[slot]!;
    if (s.emg[slot] === 1 || cls === CLS_BUS || !isReckless(this.seed, id, this.share)) {
      s.reckless[slot] = 0;
      return;
    }
    const kind = recklessKind(this.seed, id);
    s.reckless[slot] = kind;
    if (kind === RECKLESS_WRONG_WAY) this.patchWrongWay(st, slot, id);
    else if (kind === RECKLESS_BANNED_LEFT) this.patchBannedLeft(st, slot, id);
  }

  private moveIndex(a: number, b: number): number {
    return this.sn.movementIndex.get(`${this.sn.edgeIds[a]!}>${this.sn.edgeIds[b]!}`) ?? -1;
  }

  private routeFromEdges(edges: readonly number[]): Route | null {
    const moves = new Int32Array(Math.max(0, edges.length - 1));
    for (let k = 1; k < edges.length; k++) {
      const m = this.moveIndex(edges[k - 1]!, edges[k]!);
      if (m < 0) return null;
      moves[k - 1] = m;
    }
    return { edges: Int32Array.from(edges), moves };
  }

  private patchWrongWay(st: SimState, slot: number, id: number): void {
    const s = st.store;
    const route = this.routes.list[s.route[slot]!]!;
    const edges = Array.from(route.edges);
    const cur = s.step[slot]!;
    const E0 = this.sn.source.edges.length;
    for (let k = cur; k < edges.length; k++) {
      const a = edges[k]!;
      const nodeTo = this.sn.edgeTo[a]!;
      for (let w = 0; w < E0; w++) {
        const sh = this.sn.edgeShadow[w]!;
        if (sh < 0 || this.sn.edgeTo[w] !== nodeTo) continue;
        if (k + 1 < edges.length) {
          const b = edges[k + 1]!;
          if (this.moveIndex(w, b) < 0) continue;
        }
        const next = [...edges.slice(0, k + 1), sh, w, ...edges.slice(k + 1)];
        const built = this.routeFromEdges(next);
        if (!built) continue;
        s.route[slot] = addRoute(this.routes, `reckless:${id}`, built);
        return;
      }
    }
  }

  private patchBannedLeft(st: SimState, slot: number, id: number): void {
    const s = st.store;
    const route = this.routes.list[s.route[slot]!]!;
    const edges = Array.from(route.edges);
    const cur = s.step[slot]!;
    const dest = s.dest[slot]!;
    if (dest < 0) return;
    const g = this.graph;
    for (let k = cur; k < edges.length; k++) {
      const a = edges[k]!;
      for (const m of this.sn.outMoves[a]!) {
        if (this.sn.moveTurn[m] !== 'left') continue;
        const mid = this.sn.movementIds[m]!;
        if (this.sourceMoveIds.has(mid)) continue; // rẽ trái bình thường, không phải chuyển động cấm tổng hợp
        const b2 = this.sn.moveTo[m]!;
        if (this.sn.shadowReal[b2]! >= 0) continue;
        if (b2 >= g.edgeCount) continue;
        const res = astar(g, { kind: 'edge', edge: b2 }, dest, {
          edgeCost: g.t0, turnPenalty: DEFAULT_TURN_PENALTIES,
          ...(this.closed ? { closedEdges: this.closed } : {}),
          heuristic: makeGeoHeuristic(g, dest),
        });
        if (!res.found) continue;
        const next = [...edges.slice(0, k + 1), ...Array.from(res.path)];
        const built = this.routeFromEdges(next);
        if (!built) continue;
        s.route[slot] = addRoute(this.routes, `reckless:${id}`, built);
        return;
      }
    }
  }
}
