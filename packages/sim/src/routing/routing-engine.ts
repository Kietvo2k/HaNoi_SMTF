import {
  PCU, VEHICLE_CLASSES,
  type RouteCandidateView, type RoutingDecisionView, type RoutingReport,
} from '@smtf/shared';
import { createRng, rngNext } from '../engine/rng.ts';
import { emergencyEdgeCost } from '../signals/emergency.ts';
import type { SimState } from '../engine/state.ts';
import { astar, makeGeoHeuristic, pathCost } from './astar.ts';
import { fillEdgeCosts } from './bpr.ts';
import { createExactHeuristic } from './exact-heuristic.ts';
import { DEFAULT_TURN_PENALTIES, type RoutingGraph } from './graph.ts';
import { createHolt, DEFAULT_HOLT_PARAMS, holtForecast, holtUpdate, resetHoltEdge, type HoltState } from './holt.ts';
import { logitPick, logitProbabilities } from './logit.ts';
import {
  DEFAULT_REROUTE_CONFIG, planReroutes, type AntiHerding, type GuidedVehicle, type RerouteConfig, type RerouteDecision,
} from './reroute.ts';
import { patchRoute } from './route-ops.ts';
import { addRoute, type RouteTable } from './static-route.ts';
import { yenKShortest, type KPath } from './yen.ts';

// Bộ điều phối dò đường M3 trong engine: chọn tuyến ban đầu cho xe có app (Yen + logit),
// đo mật độ mỗi chu kỳ 30 s → Holt dự báo → BPR → đổi đường (chống bầy đàn), ghi báo cáo hiển thị.
export const ROUTING_CYCLE_STEPS = 60; // 30 s / dt 0,5 s
const PCU_BY_CLS: readonly number[] = VEHICLE_CLASSES.map((c) => PCU[c]);
export interface RoutingOptions {
  guidanceShare?: number;
  antiHerding?: boolean;
  antiHerdingFlags?: AntiHerding;
  onReport?: (report: RoutingReport) => void;
  onReroute?: (info: { vehicleId: number; costOld: number; costNew: number; forced: boolean; timeS: number }) => void;
}

// Spec 5.1: logit và trần 10% là luật của chu kỳ đổi đường; công tắc chống bầy đàn bật/tắt tải ảo.
// (Ref 7.5 để ngỏ việc OFF có bỏ cả trần hay không; ở đây giữ logit + trần, chỉ tắt cơ chế tải ảo.)
const ENGINE_ON: AntiHerding = Object.freeze({ logit: true, shuffle: false, cap: true, virtualLoad: true });
const ENGINE_OFF: AntiHerding = Object.freeze({ logit: true, shuffle: false, cap: true, virtualLoad: false });
function mix32(a: number, b: number, c: number): number {
  let h = ((a >>> 0) ^ Math.imul(b | 0, 0x9e3779b1) ^ Math.imul(c | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
const appScore = (seed: number, id: number): number => mix32(seed, id, 0x4852) / 4294967296;

const sameRoute = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

interface DecisionEntry { d: RerouteDecision; destNode: number }

export class RoutingEngine {
  readonly graph: RoutingGraph;
  readonly closed: Uint8Array;
  private readonly routes: RouteTable;
  private readonly seed: number;
  private readonly holt: HoltState;
  private readonly accum: Float64Array;
  private readonly edgeCost: Float64Array;
  private readonly edgeLoad: Float64Array;
  private readonly forecast: Float64Array;
  private readonly onReport: ((r: RoutingReport) => void) | null;
  private readonly onReroute: ((info: { vehicleId: number; costOld: number; costNew: number; forced: boolean; timeS: number }) => void) | null;
  private readonly initCache = new Map<number, KPath[]>();
  private initHeur: (destNode: number) => (edge: number) => number;
  private closedCount = 0;
  private guidanceShare: number;
  private antiHerding: boolean;
  private flags: AntiHerding;
  private cycleSteps = 0;
  private cycle = 1;
  private avoided = 0;

  constructor(g: RoutingGraph, routes: RouteTable, closed: Uint8Array, seed: number, opts: RoutingOptions = {}) {
    this.graph = g;
    this.routes = routes;
    this.closed = Uint8Array.from(closed);
    for (let e = 0; e < this.closed.length; e++) if (this.closed[e]) this.closedCount++;
    this.seed = seed;
    const E = g.edgeCount;
    this.holt = createHolt(E);
    this.accum = new Float64Array(E);
    this.edgeCost = new Float64Array(E);
    this.edgeLoad = new Float64Array(E);
    this.forecast = new Float64Array(E);
    fillEdgeCosts(g, this.edgeLoad, this.edgeCost); // tải 0 → chi phí chạy tự do t₀
    this.initHeur = createExactHeuristic(this.graph, this.edgeCost, DEFAULT_TURN_PENALTIES, this.closed);
    const share = opts.guidanceShare ?? 0.3;
    if (!(share >= 0 && share <= 1)) throw new Error(`Tỷ lệ xe có app phải trong 0..1, nhận ${share}`);
    this.guidanceShare = share;
    this.antiHerding = opts.antiHerding ?? true;
    this.flags = opts.antiHerdingFlags ?? (this.antiHerding ? ENGINE_ON : ENGINE_OFF);
    this.onReport = opts.onReport ?? null;
    this.onReroute = opts.onReroute ?? null;
  }

  /** Gọi ngay sau khi một xe được đặt vào mạng: gán đích, cờ app và chọn tuyến ban đầu nếu có app. */
  onPlace(st: SimState, slot: number): void {
    const s = st.store;
    const route = this.routes.list[s.route[slot]!]!;
    const dest = this.graph.edgeTo[route.edges[route.edges.length - 1]!]!;
    s.dest[slot] = dest;
    const app = appScore(this.seed, s.id[slot]!) < this.guidanceShare ? 1 : 0;
    s.app[slot] = app;
    s.lastReroute[slot] = -Infinity;
    if (app === 1) this.chooseInitialRoute(st, slot, dest);
  }

  private chooseInitialRoute(st: SimState, slot: number, dest: number): void {
    const s = st.store;
    const route = this.routes.list[s.route[slot]!]!;
    const step = s.step[slot]!;
    const edge = s.edge[slot]!;
    const oldTail = route.edges.slice(step);
    const cacheKey = edge * this.graph.nodeCount + dest;
    let paths = this.initCache.get(cacheKey);
    if (paths === undefined) {
      paths = yenKShortest(this.graph, { kind: 'edge', edge }, dest, DEFAULT_REROUTE_CONFIG.k, {
        edgeCost: this.edgeCost, turnPenalty: DEFAULT_TURN_PENALTIES, closedEdges: this.closed,
        heuristic: this.initHeur(dest),
      });
      this.initCache.set(cacheKey, paths);
    }
    if (paths.length === 0) return;
    const costs = paths.map((p) => p.cost);
    const probs = logitProbabilities(costs, DEFAULT_REROUTE_CONFIG.theta);
    const picked = logitPick(probs, rngNext(createRng(mix32(this.seed, s.id[slot]!, 0))));
    if (picked < 0) return;
    const path = paths[picked]!.path;
    if (sameRoute(path, oldTail)) return;
    const patched = patchRoute(this.graph, route, step, path);
    s.route[slot] = addRoute(this.routes, `init:${s.id[slot]!}`, patched);
  }

  setGuidanceShare(st: SimState, share: number): void {
    if (!(share >= 0 && share <= 1)) throw new Error(`Tỷ lệ xe có app phải trong 0..1, nhận ${share}`);
    this.guidanceShare = share;
    const s = st.store;
    for (let i = 0; i < s.cap; i++) {
      if (s.alive[i]) s.app[i] = appScore(this.seed, s.id[i]!) < share ? 1 : 0;
    }
  }

  setAntiHerding(enabled: boolean): void {
    this.antiHerding = enabled;
    this.flags = enabled ? ENGINE_ON : ENGINE_OFF;
  }

  setEdgeClosed(edge: number, closed: boolean): void {
    if (!Number.isInteger(edge) || edge < 0 || edge >= this.graph.edgeCount) {
      throw new Error(`Không có cạnh chỉ số ${edge}`);
    }
    const before = this.closed[edge] === 1;
    this.closed[edge] = closed ? 1 : 0;
    if (before !== closed) this.closedCount += closed ? 1 : -1;
    if (!closed) resetHoltEdge(this.holt, edge);
    this.initCache.clear();
    this.initHeur = createExactHeuristic(this.graph, this.edgeCost, DEFAULT_TURN_PENALTIES, this.closed);
  }

  /** M5: chi phí cạnh hiện tại cho xe thường (bản sao) để cứu thương so sánh/đi khi tắt ưu tiên. */
  normalEdgeCosts(): Float64Array {
    return this.edgeCost.slice();
  }

  /** M5: chi phí cạnh cho xe cứu thương theo cùng dự báo tải nhưng giảm trọng số kẹt (ω mặc định 0,25). */
  emergencyEdgeCosts(omega = 0.25): Float64Array {
    const out = new Float64Array(this.graph.edgeCount);
    for (let e = 0; e < out.length; e++) {
      const ratio = this.edgeLoad[e]! / this.graph.capacityPcu[e]!;
      out[e] = emergencyEdgeCost(this.graph.t0[e]!, ratio, omega);
    }
    return out;
  }

  /** Gọi sau mỗi bước mô phỏng: cộng PCU theo cạnh; đủ 60 bước thì cập nhật dự báo và xét đổi đường. */
  afterStep(st: SimState): void {
    const s = st.store;
    const accum = this.accum;
    for (let i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      const e = s.edge[i]!;
      if (e < accum.length) accum[e] = accum[e]! + PCU_BY_CLS[s.cls[i]!]!;
    }
    this.cycleSteps++;
    if (st.steps % ROUTING_CYCLE_STEPS !== 0) return;
    this.runCycle(st);
  }

  private runCycle(st: SimState): void {
    const g = this.graph;
    const E = g.edgeCount;
    const s = st.store;
    const sample = new Float64Array(E);
    const steps = Math.max(1, this.cycleSteps);
    for (let e = 0; e < E; e++) {
      sample[e] = this.accum[e]! / steps;
      this.accum[e] = 0;
    }
    this.cycleSteps = 0;
    holtUpdate(this.holt, sample, DEFAULT_HOLT_PARAMS);
    holtForecast(this.holt, DEFAULT_REROUTE_CONFIG.horizonCycles, DEFAULT_HOLT_PARAMS, g.capacityPcu, this.forecast);
    this.edgeLoad.set(this.forecast);
    fillEdgeCosts(g, this.edgeLoad, this.edgeCost);
    this.initCache.clear();
    this.initHeur = createExactHeuristic(g, this.edgeCost, DEFAULT_TURN_PENALTIES, this.closed);

    const slotById = new Map<number, number>();
    const guided: GuidedVehicle[] = [];
    const nonGuidedForced: Array<{ slot: number; entry: DecisionEntry }> = [];
    for (let i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      if (s.emg[i] === 1 || s.reckless[i] !== 0 || s.edge[i]! >= g.edgeCount) continue; // M5: cứu thương/xe liều/cạnh bóng không đổi đường
      const id = s.id[i]!;
      slotById.set(id, i);
      const route = this.routes.list[s.route[i]!]!;
      const step = s.step[i]!;
      if (s.app[i] === 1) {
        guided.push({
          id, pcu: PCU_BY_CLS[s.cls[i]!]!, edge: s.edge[i]!, route: route.edges.subarray(step + 1),
          destNode: s.dest[i]!, lastSwitchS: s.lastReroute[i]!,
        });
      } else if (this.closedCount > 0) {
        const forced = this.forcedDetour(st, i, route, step, s.dest[i]!);
        if (forced) nonGuidedForced.push({ slot: i, entry: { d: forced, destNode: s.dest[i]! } });
      }
    }
    nonGuidedForced.sort((a, b) => a.entry.d.vehicleId - b.entry.d.vehicleId);

    const cfg: RerouteConfig = {
      ...DEFAULT_REROUTE_CONFIG,
      antiHerding: { ...this.flags },
      closedEdges: this.closed,
    };
    const res = planReroutes(g, this.edgeCost, this.edgeLoad, guided, st.time, this.cycle, this.seed, cfg, DEFAULT_TURN_PENALTIES);
    const entries: DecisionEntry[] = [];
    for (const item of nonGuidedForced) {
      this.applyDecision(st, item.slot, item.entry.d, `fr:${this.cycle}:${item.entry.d.vehicleId}`, st.time);
      this.onReroute?.({ vehicleId: item.entry.d.vehicleId, costOld: item.entry.d.costOld, costNew: item.entry.d.costNew, forced: true, timeS: st.time });
      entries.push(item.entry);
      this.avoided++;
    }
    for (const d of res.decisions) {
      const slot = slotById.get(d.vehicleId);
      if (slot === undefined) continue;
      this.applyDecision(st, slot, d, `rr:${this.cycle}:${d.vehicleId}`, st.time);
      const forcedD = Array.from(d.oldRoute).some((x) => this.closed[x]);
      this.onReroute?.({ vehicleId: d.vehicleId, costOld: d.costOld, costNew: d.costNew, forced: forcedD, timeS: st.time });
      entries.push({ d, destNode: s.dest[slot]! });
      this.avoided++;
    }

    let guidedActive = 0;
    for (let i = 0; i < s.cap; i++) if (s.alive[i] && s.app[i] === 1) guidedActive++;
    const report: RoutingReport = {
      simTimeS: st.time, avoided: this.avoided, guidedActive, guidanceShare: this.guidanceShare,
      antiHerding: this.antiHerding, cycle: this.cycle, decisionsThisCycle: entries.length,
      decision: this.buildView(entries),
    };
    this.cycle++;
    this.onReport?.(report);
  }

  private forcedDetour(st: SimState, slot: number, route: { edges: Int32Array }, step: number, dest: number): RerouteDecision | null {
    const s = st.store;
    let forced = false;
    for (let k = step; k < route.edges.length; k++) if (this.closed[route.edges[k]!]) { forced = true; break; }
    if (!forced) return null;
    const oldTail = route.edges.slice(step);
    const edge = s.edge[slot]!;
    const paths = yenKShortest(this.graph, { kind: 'edge', edge }, dest, DEFAULT_REROUTE_CONFIG.k, {
      edgeCost: this.edgeCost, turnPenalty: DEFAULT_TURN_PENALTIES, closedEdges: this.closed,
    });
    if (paths.length === 0 || sameRoute(paths[0]!.path, oldTail)) return null;
    const o = { edgeCost: this.edgeCost, turnPenalty: DEFAULT_TURN_PENALTIES };
    const costOld = pathCost(this.graph, oldTail, o, false);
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

  private applyDecision(st: SimState, slot: number, d: RerouteDecision, key: string, nowS: number): void {
    const s = st.store;
    const oldRoute = this.routes.list[s.route[slot]!]!;
    const patched = patchRoute(this.graph, oldRoute, s.step[slot]!, d.newRoute);
    s.route[slot] = addRoute(this.routes, key, patched);
    s.lastReroute[slot] = nowS;
  }

  private buildView(entries: readonly DecisionEntry[]): RoutingDecisionView | null {
    if (entries.length === 0) return null;
    // Khi có cạnh đóng, ưu tiên hiển thị một quyết định buộc đổi đường; còn lại chọn mức lợi lớn nhất.
    const forced = entries.filter((e) => Array.from(e.d.oldRoute).some((x) => this.closed[x]));
    const pool = forced.length > 0 ? forced : entries;
    let best = pool[0]!;
    for (const e of pool) {
      if (e.d.gain > best.d.gain || (e.d.gain === best.d.gain && e.d.vehicleId < best.d.vehicleId)) best = e;
    }
    const d = best.d;
    const g = this.graph;
    const ids = (p: ArrayLike<number>): string[] => Array.from(p, (e) => g.edgeId[e]!);
    const search = astar(g, { kind: 'edge', edge: d.oldRoute[0]! }, best.destNode, {
      edgeCost: this.edgeCost, turnPenalty: DEFAULT_TURN_PENALTIES, closedEdges: this.closed,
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
}
