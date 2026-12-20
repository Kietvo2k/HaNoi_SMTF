import { PCU_BY_CLASS } from '../metrics/kpi.ts';
import type { RoutingGraph } from '../routing/graph.ts';
import { DEFAULT_TURN_PENALTIES } from '../routing/graph.ts';
import { astar, makeGeoHeuristic } from '../routing/astar.ts';
import { routeFromPath } from '../routing/route-ops.ts';
import { addRoute, type RouteTable } from '../routing/static-route.ts';
import type { SignalRuntime } from '../signals/runtime.ts';
import {
  EMERGENCY_HOLD_EXTRA_S, EMERGENCY_LOOKAHEAD_NODES, EMERGENCY_MAX_HOLD_S, EMERGENCY_MIN_SPEED_MPS,
  preemptionThresholdS, shouldRequest,
} from '../signals/emergency.ts';
import { LIGHT_RED, LIGHT_YELLOW } from './params.ts';
import type { SimNetwork } from './network.ts';
import { bestSlotAt, createSlotPick, placeVehicle } from './spawner.ts';
import { CLASS_PARAMS, CLS_CAR } from './params.ts';
import type { SimState } from './state.ts';
import type { DecisionInput } from '../explain/log.ts';

export interface EmergencyRecord {
  vehicleId: number; fromNode: string; toNode: string;
  spawnTimeS: number; placedTimeS: number | null;
  arrivalS: number | null; travelS: number | null;
  estNoPriorityS: number; estPriorityS: number;
  stoppedAtRed: boolean;
}
export interface EmergencyPreemption { controllerId: string; nodeId: string; vehicleId: number; etaS: number; tauS: number }
export interface EmergencyView {
  priorityEnabled: boolean;
  activeIds: number[];
  preemptions: EmergencyPreemption[];
  latest: EmergencyRecord | null;
  records: EmergencyRecord[];
}
export interface EmergencyDeps {
  net: SimNetwork; graph: RoutingGraph; routes: RouteTable; closed: Uint8Array;
  runtime: SignalRuntime; priority: boolean;
  normalCosts(): Float64Array; emergencyCosts(): Float64Array;
}

interface Active { rec: EmergencyRecord; slot: number; queued: boolean; routeId: number }
interface Candidate { rec: EmergencyRecord; ci: number; gi: number; nodeId: string; phaseId: string; etaS: number; tauS: number }

const MAX_RECORDS = 20;
const pick = createSlotPick();

// Quản lý xe cứu thương (spec 5.4, ref 3): dò đường A* với chi phí riêng, chuyển xanh trước 1–2 nút
// kèm xả hàng chờ, giữ tối đa 30 s mỗi nút, đo thời gian đến (có/không ưu tiên cùng seed ở bench).
export class EmergencyManager {
  private readonly d: EmergencyDeps;
  private priority: boolean;
  private readonly active = new Map<number, Active>();
  private readonly records: EmergencyRecord[] = [];
  private readonly holdStart = new Map<string, number>();
  private preemptions: EmergencyPreemption[] = [];
  private sink: ((d: DecisionInput) => void) | null = null;
  private prevPreemptKeys = new Set<string>();
  private readonly phaseNode = new Map<string, string>();

  constructor(d: EmergencyDeps) {
    this.d = d;
    this.priority = d.priority;
    for (const p of d.net.source.phases) this.phaseNode.set(p.id, p.node);
  }

  get priorityEnabled(): boolean { return this.priority; }
  setDecisionSink(fn: ((d: DecisionInput) => void) | null): void { this.sink = fn; }
  setPriority(enabled: boolean): void {
    this.priority = enabled;
    if (!enabled) this.preemptions = [];
  }

  /** Gọi lệnh spawnEmergency: lập tuyến A* (chi phí cứu thương nếu bật ưu tiên), xếp vào cửa fromNode. */
  spawn(st: SimState, fromNode: string, toNode: string, nowS = st.time): EmergencyRecord {
    const gi = this.d.net.nodeIndex.get(fromNode);
    const di = this.d.net.nodeIndex.get(toNode);
    if (gi === undefined) throw new Error(`Không có nút nguồn "${fromNode}"`);
    if (di === undefined) throw new Error(`Không có nút đích "${toNode}"`);
    if (fromNode === toNode) throw new Error('Nút nguồn và nút đích của xe cứu thương phải khác nhau');
    const g = this.d.graph;
    const normal = this.d.normalCosts();
    const emg = this.d.emergencyCosts();
    const opts = { turnPenalty: DEFAULT_TURN_PENALTIES, closedEdges: this.d.closed, heuristic: makeGeoHeuristic(g, di) };
    const rNormal = astar(g, { kind: 'node', node: gi }, di, { ...opts, edgeCost: normal });
    const rEmg = astar(g, { kind: 'node', node: gi }, di, { ...opts, edgeCost: emg });
    if (!rNormal.found || !rEmg.found) throw new Error(`Không có đường cho xe cứu thương từ ${fromNode} đến ${toNode}`);
    const chosen = this.priority ? rEmg : rNormal;
    const route = routeFromPath(g, chosen.path);
    const id = st.nextId++;
    const routeId = addRoute(this.d.routes, `emg:${id}`, route);
    const rec: EmergencyRecord = {
      vehicleId: id, fromNode, toNode, spawnTimeS: nowS, placedTimeS: null, arrivalS: null, travelS: null,
      estNoPriorityS: rNormal.cost, estPriorityS: rEmg.cost, stoppedAtRed: false,
    };
    this.records.push(rec);
    if (this.records.length > MAX_RECORDS) this.records.shift();
    this.sink?.({ kind: 'emergency', code: 'emergency.spawn', simTime: nowS, vehicleId: id, choice: `${fromNode} → ${toNode}`, factors: { estPriorityS: rEmg.cost, estNoPriorityS: rNormal.cost } });
    const act: Active = { rec, slot: -1, queued: true, routeId };
    this.active.set(id, act);
    this.tryPlace(st, act);
    return rec;
  }

  private tryPlace(st: SimState, a: Active): void {
    if (!a.queued) return;
    const sn = this.d.net;
    const route = this.d.routes.list[a.routeId]!;
    const edge = route.edges[0]!;
    const p = CLASS_PARAMS[CLS_CAR]!;
    bestSlotAt(sn, st, edge, CLS_CAR, 0, pick);
    if (pick.ahead < p.s0 + 0.5) return;
    const v0f = 1.05;
    const v0 = sn.edgeSpeed[edge]! * p.speedFactor * v0f;
    const speed = pick.leader < 0 ? v0 : Math.min(v0, st.store.speed[pick.leader]!);
    const slot = placeVehicle(st, {
      id: a.rec.vehicleId, cls: CLS_CAR, route: a.routeId, step: 0, edge, lane: pick.lane, sub: pick.sub,
      pos: 0, speed, v0f, spawnT: a.rec.spawnTimeS, dest: sn.nodeIndex.get(a.rec.toNode)!, emg: 1,
    });
    st.spawned++;
    a.slot = slot;
    a.queued = false;
    a.rec.placedTimeS = st.time;
  }

  /** Observer khi xe rời mạng: ghi thời điểm đến của xe cứu thương. */
  onArrive(id: number, timeS: number): void {
    const a = this.active.get(id);
    if (!a) return;
    a.rec.arrivalS = timeS;
    a.rec.travelS = timeS - a.rec.spawnTimeS;
    this.active.delete(id);
    for (const k of [...this.holdStart.keys()]) if (k.startsWith(`${id}:`)) this.holdStart.delete(k);
  }

  /** Trước mỗi bước: thử đặt xe đang chờ, rồi phát yêu cầu chuyển xanh trước cho các xe đang chạy. */
  beforeStep(st: SimState): void {
    for (const a of this.active.values()) {
      if (a.queued) this.tryPlace(st, a);
      else this.checkRedStop(st, a);
    }
    if (!this.priority) { this.preemptions = []; return; }
    const cands: Candidate[] = [];
    const seenByActive = new Map<number, Set<number>>();
    for (const a of this.active.values()) {
      if (a.queued) continue;
      const cand = this.candidates(st, a);
      if (!cand) continue;
      const set = new Set<number>();
      for (const c of cand.cands) { cands.push(c); set.add(c.ci); }
      seenByActive.set(a.rec.vehicleId, set);
    }
    for (const id of this.active.keys()) {
      const keep = seenByActive.get(id) ?? new Set<number>();
      for (const k of [...this.holdStart.keys()]) {
        if (!k.startsWith(`${id}:`)) continue;
        const ci = Number(k.slice(k.indexOf(':') + 1));
        if (!keep.has(ci)) this.holdStart.delete(k);
      }
    }
    cands.sort((x, y) => x.etaS - y.etaS || x.rec.vehicleId - y.rec.vehicleId);
    const usedCtrl = new Set<number>();
    const applied: EmergencyPreemption[] = [];
    const appliedKeys = new Set<string>();
    for (const c of cands) {
      if (usedCtrl.has(c.ci)) continue;
      const key = `${c.rec.vehicleId}:${c.ci}`;
      if (!this.holdStart.has(key)) this.holdStart.set(key, st.time);
      const remain = EMERGENCY_MAX_HOLD_S - (st.time - this.holdStart.get(key)!);
      if (remain <= 0.5) continue;
      usedCtrl.add(c.ci);
      const duration = Math.max(0.5, Math.min(c.etaS + EMERGENCY_HOLD_EXTRA_S + 0.5, remain));
      this.d.runtime.setPhase(c.nodeId, c.phaseId, duration, st.time, true);
      applied.push({ controllerId: this.d.runtime.system.controllers[c.ci]!.id, nodeId: c.nodeId, vehicleId: c.rec.vehicleId, etaS: c.etaS, tauS: c.tauS });
      if (!this.prevPreemptKeys.has(key)) {
        this.sink?.({ kind: 'emergency', code: 'emergency.request', simTime: st.time, nodeId: c.nodeId, vehicleId: c.rec.vehicleId, choice: String.fromCharCode(65 + c.gi), factors: { etaS: c.etaS, tauS: c.tauS } });
      }
      appliedKeys.add(key);
    }
    this.preemptions = applied;
    this.prevPreemptKeys = appliedKeys;
  }

  private checkRedStop(st: SimState, a: Active): void {
    const s = st.store;
    if (a.slot < 0 || s.alive[a.slot] !== 1 || s.id[a.slot] !== a.rec.vehicleId) return;
    if (!(s.speed[a.slot]! < 0.5)) return;
    const route = this.d.routes.list[s.route[a.slot]!]!;
    const step = s.step[a.slot]!;
    if (step >= route.moves.length) return;
    const light = this.d.runtime.system.moveState[route.moves[step]!]!;
    if (light === LIGHT_RED || light === LIGHT_YELLOW) a.rec.stoppedAtRed = true;
  }

  private candidates(st: SimState, a: Active): { cands: Candidate[] } | null {
    const s = st.store;
    if (a.slot < 0 || s.alive[a.slot] !== 1 || s.id[a.slot] !== a.rec.vehicleId) return null;
    const sn = this.d.net;
    const route = this.d.routes.list[s.route[a.slot]!]!;
    const step = s.step[a.slot]!;
    const pos = s.pos[a.slot]!;
    const speed = s.speed[a.slot]!;
    const va = Math.max(speed, EMERGENCY_MIN_SPEED_MPS);
    const sys = this.d.runtime.system;
    const out: Candidate[] = [];
    let dist = sn.edgeLength[route.edges[step]!]! - pos;
    for (let k = step; k < route.edges.length - 1 && out.length < EMERGENCY_LOOKAHEAD_NODES; k++) {
      const e = route.edges[k]!;
      if (k > step) dist += sn.edgeLength[e]!;
      const move = route.moves[k]!;
      const ci = sys.moveCtrl[move]!;
      if (ci < 0) continue;
      const gi = sys.moveGroup[move]!;
      const group = sys.controllers[ci]!.groups[gi]!;
      const phaseId = group[0]!;
      const nodeId = this.phaseNode.get(phaseId);
      if (nodeId === undefined) continue;
      let queue = 0;
      for (let i = 0; i < s.cap; i++) {
        if (!s.alive[i] || s.edge[i] !== e) continue;
        const r = this.d.routes.list[s.route[i]!]!;
        if (r.moves[s.step[i]!] === move) queue += PCU_BY_CLASS[s.cls[i]!]!;
      }
      const etaS = dist / va;
      const tauS = preemptionThresholdS(queue, sn.edgeLanes[e]!);
      if (shouldRequest(etaS, tauS)) out.push({ rec: a.rec, ci, gi, nodeId, phaseId, etaS, tauS });
    }
    return out.length > 0 ? { cands: out } : null;
  }

  view(): EmergencyView {
    const latest = this.records.length > 0 ? this.records[this.records.length - 1]! : null;
    return {
      priorityEnabled: this.priority,
      activeIds: [...this.active.keys()],
      preemptions: this.preemptions.map((p) => ({ ...p })),
      latest: latest ? { ...latest } : null,
      records: this.records.map((r) => ({ ...r })),
    };
  }

  recordByVehicle(id: number): EmergencyRecord | null {
    const r = this.records.find((x) => x.vehicleId === id);
    return r ? { ...r } : null;
  }
}
