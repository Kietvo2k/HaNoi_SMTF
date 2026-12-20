import { createRng, rngNext } from '../engine/rng.ts';
import { bprTime } from './bpr.ts';
import { createExactHeuristic } from './exact-heuristic.ts';
import type { RoutingGraph, TurnPenalties } from './graph.ts';
import { logitPick, logitProbabilities } from './logit.ts';
import { yenKShortest } from './yen.ts';

// Lập kế hoạch đổi đường mỗi chu kỳ 30 s kèm cơ chế chống bầy đàn (spec mục 5.1, ref mục 7).
// Bốn cờ độc lập: logit (xác suất thay vì argmin), shuffle (xáo thứ tự xét), cap (trần 10%),
// virtualLoad (cộng/trừ PCU vào tải ảo ngay trong chu kỳ để xe sau thấy hậu quả của xe trước).
export interface AntiHerding { logit: boolean; shuffle: boolean; cap: boolean; virtualLoad: boolean }

export interface RerouteConfig {
  cycleS: number;
  minGain: number;       // 0,15: đường mới phải rẻ hơn ≥ 15%
  maxShare: number;      // 0,10: trần tỉ lệ xe có app đổi mỗi chu kỳ
  minPerCycle: number;   // sàn 1 xe khi bật cap
  k: number;             // 3 đường ngắn nhất (Yen)
  theta: number;         // 0,05 s⁻¹ (logit)
  cooldownS: number;     // 60 s
  antiHerding: AntiHerding;
  horizonCycles: number; // 8 chu kỳ = 240 s
  closedEdges?: Uint8Array;
}

export const DEFAULT_REROUTE_CONFIG: Readonly<RerouteConfig> = Object.freeze({
  cycleS: 30, minGain: 0.15, maxShare: 0.1, minPerCycle: 1, k: 3, theta: 0.05, cooldownS: 60,
  antiHerding: Object.freeze({ logit: true, shuffle: true, cap: true, virtualLoad: true }),
  horizonCycles: 8,
});

export interface GuidedVehicle {
  id: number;
  pcu: number;
  edge: number;
  route: Int32Array; // các cạnh sau cạnh hiện tại
  destNode: number;
  lastSwitchS: number;
}

export interface RerouteDecision {
  vehicleId: number;
  newRoute: Int32Array;        // bắt đầu bằng cạnh hiện tại, kết thúc ở đích
  oldRoute: Int32Array;        // cạnh hiện tại + phần còn lại của đường cũ
  costNew: number;
  gain: number;
  costOld: number;
  candidateRoutes: Int32Array[];
  candidateCosts: number[];
  probabilities: number[];
  picked: number;
  reason: string;
}

export interface RerouteResult {
  decisions: RerouteDecision[];
  evaluated: number;
  eligible: number;
  capped: number;
  noRoute: number; // số xe đủ điều kiện xét nhưng Yen không tìm được đường tới đích (vd đích bị cô lập)
}

interface Evaluation {
  v: GuidedVehicle;
  forced: boolean;
  oldRoute: Int32Array;
  candidateRoutes: Int32Array[];
  candidateCosts: number[];
  probabilities: number[];
  picked: number;
  oldCost: number;
  costNewSnap: number;
  gainSnap: number;
}

const TURN_NAMES = ['straight', 'right', 'left', 'uturn'] as const;

function mix32(a: number, b: number, c: number): number {
  let h = ((a >>> 0) ^ Math.imul(b | 0, 0x9e3779b1) ^ Math.imul(c | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

const sameRoute = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

function argmin(costs: readonly number[]): number {
  let best = -1;
  for (let i = 0; i < costs.length; i++) {
    if (best < 0 || costs[i]! < costs[best]!) best = i;
  }
  return best;
}

function routeCost(
  g: RoutingGraph, path: ArrayLike<number>, pen: TurnPenalties, costAt: (e: number) => number,
): number {
  let c = 0;
  for (let k = 1; k < path.length; k++) {
    const from = path[k - 1]!;
    const to = path[k]!;
    let turn = -1;
    for (let s = g.succStart[from]!; s < g.succStart[from + 1]!; s++) if (g.succEdge[s] === to) turn = g.succTurn[s]!;
    if (turn < 0) throw new Error(`planReroutes: không có Movement từ cạnh ${from} tới cạnh ${to}`);
    const p = pen[TURN_NAMES[turn]!];
    if (!Number.isFinite(p) || p < 0) throw new Error(`planReroutes: phạt rẽ không hợp lệ: ${p}`);
    c += p + costAt(to);
  }
  return c;
}

const fmt = (x: number, d = 1): string => x.toFixed(d).replace('.', ',');

function makeReason(id: number, forced: boolean, oldCost: number, newCost: number, gain: number, prob: number): string {
  const gainText = gain >= 0 ? `−${fmt(gain * 100)}%` : `+${fmt(-gain * 100)}%`;
  const change = `${fmt(oldCost)} s → ${fmt(newCost)} s (${gainText})`;
  return forced
    ? `Xe ${id} buộc đổi đường (cạnh phía trước bị đóng): ${change}`
    : `Xe ${id} đổi đường: ${change}, P = ${fmt(prob, 3)}`;
}

function shuffleDet(arr: Evaluation[], seed: number, cycleIndex: number): void {
  const rng = createRng(mix32(seed ^ 0x9e3779b9, cycleIndex, 0x51f7));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rngNext(rng) * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
}

function planVehicle(
  g: RoutingGraph, edgeCost: Float64Array, v: GuidedVehicle, nowS: number, seed: number, cycleIndex: number,
  cfg: RerouteConfig, turnPenalty: TurnPenalties, forced: boolean, cache: Map<string, ReturnType<typeof yenKShortest>>,
  exactFor: (destNode: number) => (edge: number) => number,
): Evaluation | 'no-route' | null {
  const oldRoute = new Int32Array(v.route.length + 1);
  oldRoute[0] = v.edge;
  oldRoute.set(v.route, 1);
  const cacheKey = `${v.edge}:${v.destNode}`;
  let paths = cache.get(cacheKey);
  if (paths === undefined) {
    paths = yenKShortest(g, { kind: 'edge', edge: v.edge }, v.destNode, cfg.k, {
      edgeCost, turnPenalty, heuristic: exactFor(v.destNode),
      ...(cfg.closedEdges ? { closedEdges: cfg.closedEdges } : {}),
    });
    cache.set(cacheKey, paths);
  }
  if (paths.length === 0) return 'no-route';
  const candidateRoutes = paths.map((p) => p.path);
  const candidateCosts = paths.map((p) => p.cost);
  const oldCost = routeCost(g, oldRoute, turnPenalty, (e) => edgeCost[e]!);
  if (!forced && !(oldCost > 0)) return null;
  let probabilities: number[];
  let picked: number;
  if (cfg.antiHerding.logit) {
    probabilities = logitProbabilities(candidateCosts, cfg.theta);
    picked = forced ? argmin(candidateCosts) : logitPick(probabilities, rngNext(createRng(mix32(seed, v.id, cycleIndex))));
  } else {
    picked = argmin(candidateCosts);
    probabilities = new Array<number>(candidateCosts.length).fill(0);
    if (picked >= 0) probabilities[picked] = 1;
  }
  if (picked < 0) return null;
  if (sameRoute(candidateRoutes[picked]!, oldRoute)) return null;
  const costNewSnap = candidateCosts[picked]!;
  if (!forced && costNewSnap > (1 - cfg.minGain) * oldCost) return null;
  const gainSnap = oldCost > 0 ? (oldCost - costNewSnap) / oldCost : 0;
  return { v, forced, oldRoute, candidateRoutes, candidateCosts, probabilities, picked, oldCost, costNewSnap, gainSnap };
}

export function planReroutes(
  g: RoutingGraph, edgeCost: Float64Array, edgeLoadPcu: Float64Array,
  vehicles: readonly GuidedVehicle[], nowS: number, cycleIndex: number, seed: number,
  cfg: RerouteConfig, turnPenalty: TurnPenalties,
): RerouteResult {
  const E = g.edgeCount;
  if (edgeCost.length < E || edgeLoadPcu.length < E) throw new Error('planReroutes: mảng chi phí/tải ngắn hơn số cạnh');
  if (!(cfg.cycleS > 0) || !(cfg.minGain >= 0 && cfg.minGain < 1) || !(cfg.maxShare >= 0) || !(cfg.theta >= 0)) {
    throw new Error('planReroutes: cấu hình không hợp lệ');
  }
  const sorted = [...vehicles].sort((a, b) => a.id - b.id);
  const evals: Evaluation[] = [];
  const yenCache = new Map<string, ReturnType<typeof yenKShortest>>();
  const exactFor = createExactHeuristic(g, edgeCost, turnPenalty, cfg.closedEdges);
  let evaluated = 0;
  let eligible = 0;
  let noRoute = 0;

  for (const v of sorted) {
    let forced = false;
    if (cfg.closedEdges) {
      if (cfg.closedEdges[v.edge]) forced = true;
      else for (const e of v.route) if (cfg.closedEdges[e]) { forced = true; break; }
    }
    if (v.route.length === 0) continue;
    if (!forced && nowS - v.lastSwitchS < cfg.cooldownS) continue;
    evaluated++;
    const ev = planVehicle(g, edgeCost, v, nowS, seed, cycleIndex, cfg, turnPenalty, forced, yenCache, exactFor);
    if (ev === 'no-route') noRoute++;
    else if (ev) {
      evals.push(ev);
      eligible++;
    }
  }

  const forcedEvals = evals.filter((e) => e.forced).sort((a, b) => a.v.id - b.v.id);
  const normalEvals = evals.filter((e) => !e.forced);
  if (cfg.antiHerding.shuffle) shuffleDet(normalEvals, seed, cycleIndex);
  else normalEvals.sort((a, b) => b.gainSnap - a.gainSnap || a.v.id - b.v.id);

  const virtual = cfg.antiHerding.virtualLoad;
  const delta = virtual ? new Float64Array(E) : null;
  const loadAt = (e: number, add = 0): number => Math.max(0, edgeLoadPcu[e]! + delta![e]! + add);
  const costAtOld = (e: number): number =>
    delta && delta[e] !== 0 ? bprTime(g.t0[e]!, loadAt(e), g.capacityPcu[e]!) : edgeCost[e]!;

  const capLimit = cfg.antiHerding.cap
    ? (vehicles.length > 0 ? Math.max(cfg.minPerCycle, Math.floor(cfg.maxShare * vehicles.length)) : 0)
    : Infinity;
  let normalDecided = 0;
  let capped = 0;
  const decisions: RerouteDecision[] = [];

  const decide = (ev: Evaluation): void => {
    const { v, forced } = ev;
    const newRoute = ev.candidateRoutes[ev.picked]!;
    let costOld = ev.oldCost;
    let costNew = ev.costNewSnap;
    if (virtual) {
      costOld = routeCost(g, ev.oldRoute, turnPenalty, costAtOld);
      const oldSet = new Set(Array.from(ev.oldRoute));
      const costAtNew = (e: number): number => {
        const add = oldSet.has(e) ? 0 : v.pcu;
        if (add === 0 && delta![e] === 0) return edgeCost[e]!;
        return bprTime(g.t0[e]!, loadAt(e, add), g.capacityPcu[e]!);
      };
      costNew = routeCost(g, newRoute, turnPenalty, costAtNew);
      if (!forced && !(costNew <= (1 - cfg.minGain) * costOld)) return;
      for (const e of ev.oldRoute) delta![e] = delta![e]! - v.pcu;
      for (const e of newRoute) delta![e] = delta![e]! + v.pcu;
    }
    const gain = costOld > 0 ? (costOld - costNew) / costOld : 0;
    decisions.push({
      vehicleId: v.id, newRoute: Int32Array.from(newRoute), oldRoute: ev.oldRoute,
      costOld, costNew, gain, candidateRoutes: ev.candidateRoutes, candidateCosts: ev.candidateCosts,
      probabilities: ev.probabilities, picked: ev.picked,
      reason: makeReason(v.id, forced, costOld, costNew, gain, ev.probabilities[ev.picked] ?? 0),
    });
  };

  for (const ev of forcedEvals) decide(ev);
  for (const ev of normalEvals) {
    if (cfg.antiHerding.cap && normalDecided >= capLimit) {
      capped++;
      continue;
    }
    const before = decisions.length;
    decide(ev);
    if (decisions.length > before) normalDecided++;
  }
  return { decisions, evaluated, eligible, capped, noRoute };
}
