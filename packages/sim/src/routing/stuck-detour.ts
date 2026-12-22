import { downstreamSpace, createDownstream } from '../engine/downstream.ts';
import type { SimNetwork } from '../engine/network.ts';
import { CLASS_PARAMS } from '../engine/params.ts';
import type { SimState } from '../engine/state.ts';
import { DEFAULT_TURN_PENALTIES } from './graph.ts';
import { patchRoute } from './route-ops.ts';
import type { RoutingEngine } from './routing-engine.ts';
import { addRoute, type RouteTable } from './static-route.ts';

// Gỡ khoá chết (gridlock): các phố kín chờ nhau thành vòng thì không xe đầu hàng nào vào được phố kế tiếp và cả
// mạng đứng vĩnh viễn. Ngoài đời tài xế đợi lâu sẽ rẽ sang phố còn chỗ. Xe đầu làn bị phố kế tiếp kín chỗ liên tục
// STUCK_AFTER_S giây thì đổi sang nhánh còn chỗ có đường tới đích rẻ nhất. Không nhánh nào còn chỗ thì đợi tiếp.
// Hằng số chốt trước khi đo; đèn đỏ không tính là kẹt vì chỉ xét chỗ trống ở phố kế tiếp.
export const STUCK_AFTER_S = 60;
export const STUCK_CHECK_STEPS = 20; // 10 s
const NEAR_LINE_M = 5;

export class StuckDetour {
  private readonly ds = createDownstream();
  private since = new Map<number, { edge: number; t: number }>(); // theo id xe
  detours = 0;
  private readonly sn: SimNetwork;
  private readonly routes: RouteTable;
  private readonly routing: RoutingEngine;

  constructor(sn: SimNetwork, routes: RouteTable, routing: RoutingEngine) {
    this.sn = sn;
    this.routes = routes;
    this.routing = routing;
  }

  afterStep(st: SimState): void {
    if (st.steps % STUCK_CHECK_STEPS !== 0) return;
    const s = st.store;
    const next = new Map<number, { edge: number; t: number }>();
    for (const lane of st.lanes) {
      const a = lane[lane.length - 1];
      if (a === undefined) continue;
      this.check(st, a, next);
      const b = lane[lane.length - 2]; // xe máy đầu hàng ở nửa làn còn lại
      if (b !== undefined && s.sub[a]! >= 0 && s.sub[b]! >= 0 && s.sub[a] !== s.sub[b]) this.check(st, b, next);
    }
    this.since = next;
  }

  private hasRoom(st: SimState, edge: number, cls: number): boolean {
    downstreamSpace(this.sn, st, edge, cls, this.ds);
    const p = CLASS_PARAMS[cls]!;
    return this.ds.space >= p.lengthM + p.s0;
  }

  private check(st: SimState, i: number, next: Map<number, { edge: number; t: number }>): void {
    const s = st.store;
    const g = this.routing.graph;
    const edge = s.edge[i]!;
    if (s.emg[i] === 1 || s.reckless[i] !== 0 || edge >= g.edgeCount || s.speed[i]! > 0.1) return;
    if (this.sn.edgeLength[edge]! - s.pos[i]! > NEAR_LINE_M) return;
    const route = this.routes.list[s.route[i]!]!;
    const step = s.step[i]!;
    if (step >= route.edges.length - 1) return;
    const planned = route.edges[step + 1]!;
    const cls = s.cls[i]!;
    if (this.hasRoom(st, planned, cls)) return;
    const id = s.id[i]!;
    const old = this.since.get(id);
    const t = old !== undefined && old.edge === edge ? old.t : st.time;
    if (st.time - t < STUCK_AFTER_S) {
      next.set(id, { edge, t });
      return;
    }
    let best: Int32Array | null = null;
    let bestCost = Infinity;
    for (let k = g.succStart[edge]!; k < g.succStart[edge + 1]!; k++) {
      const alt = g.succEdge[k]!;
      if (alt === planned || this.routing.closed[alt] || !this.hasRoom(st, alt, cls)) continue;
      const p = this.routing.pathsFrom(alt, s.dest[i]!)[0];
      if (p === undefined) continue;
      const cost = p.cost + DEFAULT_TURN_PENALTIES[this.sn.moveTurn[g.succMove[k]!]!];
      if (cost < bestCost) {
        bestCost = cost;
        best = Int32Array.from([edge, ...Array.from(p.path)]);
      }
    }
    if (best === null) {
      next.set(id, { edge, t });
      return;
    }
    s.route[i] = addRoute(this.routes, `rr:kẹt:${st.steps}:${id}`, patchRoute(g, route, step, best));
    s.lastReroute[i] = st.time;
    this.detours++;
  }
}
