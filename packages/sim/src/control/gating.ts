import { PCU_BY_CLASS } from '../metrics/kpi.ts';
import { regionCapacity, regionDensity, regionFlow, type RegionEdge } from '../metrics/mfd.ts';
import type { SimNetwork } from '../engine/network.ts';
import type { SimState } from '../engine/state.ts';
import type { SignalSystem } from '../signals/system.ts';
import { DT, SAT_FLOW_PCU_PER_LANE_H } from '../engine/params.ts';
import type { DecisionInput } from '../explain/log.ts';
import { createGatingState, gatingStep, type GatingConfig, type GatingState } from './pi.ts';

// Vùng điều tiết + bộ điều khiển gating bám vào sim: đo k/q mỗi bước, chốt PI mỗi chu kỳ 60 s,
// dựng kế hoạch xanh mới cho các bộ điều khiển cửa ngõ (áp ở ranh giới chu kỳ đèn ở runtime).
export interface GatingGatewayData { nodeId: string; inboundEdgeIds: string[] }
export interface GatingRegionData {
  regionEdgeIds: string[]; gateways: GatingGatewayData[];
  method?: string; centerLonLat?: [number, number]; radiusM?: number;
}
export interface MfdCalibration {
  kc: number; method: string; qMax?: number; binWidth?: number; sourceSeeds?: number[]; generatedBy?: string;
}
export interface GatingOptions { region: GatingRegionData; calibration: MfdCalibration; enabled?: boolean }
export interface MfdHistoryPoint { t: number; k: number; q: number }
export interface MfdView {
  k: number; q: number; kc: number; active: boolean; enabled: boolean;
  u: number; uMin: number; uMax: number; areaKm: number; method: string;
  gatewayNodeIds: string[]; greenByNode: Record<string, number> | null;
  history: MfdHistoryPoint[];
}

const SAT = SAT_FLOW_PCU_PER_LANE_H / 3600; // 0,5 PCU/s/làn
const TC_S = 60;
const G_MIN = 7;
const HISTORY_MAX = 120;
const SAMPLE_EVERY_STEPS = 60; // 30 s sim một điểm đồ thị
const LOSS_PER_GROUP = 4;      // vàng 3 s + đỏ toàn phần 1 s

interface GatewayBinding {
  nodeId: string; inboundEdges: number[]; controllerId: string; groupIndex: number;
  lanes: number; cycleS: number;
}

export class GatingController {
  readonly config: GatingConfig;
  readonly gatewayNodeIds: string[];
  readonly areaKm: number;
  readonly calibration: MfdCalibration;
  private readonly signals: SignalSystem;
  private readonly regionMask: Uint8Array;
  private readonly regionEdges: RegionEdge[];
  private readonly gateways: GatewayBinding[];
  private readonly inboundOwner: Map<number, string>;
  private state: GatingState = createGatingState();
  private enabled: boolean;
  private inflow = new Map<string, number>();
  private sumK = 0;
  private sumQ = 0;
  private periodSteps = 0;
  private curK = 0;
  private curQ = 0;
  private green: Map<string, number> | null = null;
  private plans: Map<string, number[]> = new Map();
  private history: MfdHistoryPoint[] = [];
  private lastDecisionK = 0;
  private lastDecisionQ = 0;
  private decisionCount = 0;
  private closedCount = 0;
  private plansRevision = 0;
  private sink: ((d: DecisionInput) => void) | null = null;
  private lastLoggedU: number | null = null;

  constructor(sn: SimNetwork, signals: SignalSystem, region: GatingRegionData, cal: MfdCalibration, enabled: boolean,
    closed: Uint8Array) {
    if (!Number.isFinite(cal.kc) || !(cal.kc > 0)) throw new Error(`gating: k_c không hợp lệ: ${cal.kc}`);
    if (typeof cal.method !== 'string' || cal.method === '') throw new Error('gating: thiếu phương pháp ước lượng k_c');
    this.signals = signals;
    const E = sn.edgeIds.length;
    this.regionMask = new Uint8Array(E);
    this.regionEdges = [];
    for (const id of region.regionEdgeIds) {
      const e = sn.edgeIndex.get(id);
      if (e === undefined) throw new Error(`gating: cạnh vùng "${id}" không có trong mạng`);
      if (this.regionMask[e] === 1) throw new Error(`gating: cạnh vùng "${id}" bị trùng`);
      this.regionMask[e] = 1;
      if (closed[e]) this.closedCount++;
      this.regionEdges.push({ id, lengthKm: sn.edgeLength[e]! / 1000, lanes: sn.edgeLanes[e]!, open: !closed[e] });
    }
    this.areaKm = regionCapacity(this.regionEdges);
    this.gateways = [];
    this.inboundOwner = new Map();
    for (const gw of region.gateways) {
      const nodeIdx = sn.nodeIndex.get(gw.nodeId);
      if (nodeIdx === undefined) throw new Error(`gating: nút cửa ngõ "${gw.nodeId}" không có trong mạng`);
      if (gw.inboundEdgeIds.length === 0) throw new Error(`gating: cửa ngõ "${gw.nodeId}" không có cạnh vào`);
      if (sn.source.nodes[nodeIdx]!.signal !== true) throw new Error(`gating: cửa ngõ "${gw.nodeId}" không có đèn`);
      let lanes = 0;
      let controllerId = '';
      let groupIndex = -1;
      const inbound: number[] = [];
      for (const eid of gw.inboundEdgeIds) {
        const e = sn.edgeIndex.get(eid);
        if (e === undefined) throw new Error(`gating: cạnh vào "${eid}" của cửa ngõ "${gw.nodeId}" không có`);
        if (this.regionMask[e] === 1) throw new Error(`gating: cạnh vào "${eid}" của cửa ngõ "${gw.nodeId}" nằm trong vùng`);
        if (sn.edgeTo[e] !== nodeIdx) throw new Error(`gating: cạnh vào "${eid}" không tới cửa ngõ "${gw.nodeId}"`);
        if (this.inboundOwner.has(e)) throw new Error(`gating: cạnh vào "${eid}" bị gán cho hai cửa ngõ`);
        inbound.push(e);
        lanes += sn.edgeLanes[e]!;
        let found = false;
        for (const m of sn.outMoves[e]!) {
          const ci = signals.moveCtrl[m]!;
          const gi = signals.moveGroup[m]!;
          if (ci < 0 || gi < 0) continue;
          const cid = signals.controllers[ci]!.id;
          if (controllerId === '') { controllerId = cid; groupIndex = gi; }
          if (cid !== controllerId || gi !== groupIndex) throw new Error(`gating: cửa ngõ "${gw.nodeId}" trải trên nhiều pha`);
          found = true;
          break;
        }
        if (!found) throw new Error(`gating: cạnh vào "${eid}" của cửa ngõ "${gw.nodeId}" không thuộc pha đèn nào`);
        this.inboundOwner.set(e, gw.nodeId);
      }
      const ci = signals.controllers.findIndex((c) => c.id === controllerId);
      if (ci < 0) throw new Error(`gating: không tìm thấy bộ điều khiển "${controllerId}"`);
      const cycleS = signals.plans[ci]!.cycleS;
      this.gateways.push({ nodeId: gw.nodeId, inboundEdges: inbound, controllerId, groupIndex, lanes, cycleS });
    }
    const gws = this.gateways.map((g) => {
      const nGroups = signals.controllers.find((c) => c.id === g.controllerId)!.groups.length;
      const gCapRaw = g.cycleS - G_MIN * (nGroups - 1) - nGroups * LOSS_PER_GROUP;
      return { nodeId: g.nodeId, cycleS: g.cycleS, lanes: g.lanes, gMin: G_MIN, gCap: Math.max(G_MIN, gCapRaw) };
    });
    const uMin = gws.reduce((s, g) => s + (SAT * g.lanes * g.gMin * TC_S) / g.cycleS, 0);
    const uMax = gws.reduce((s, g) => s + (SAT * g.lanes * g.gCap * TC_S) / g.cycleS, 0);
    this.config = {
      kc: cal.kc, kP: 0.5 * this.areaKm, kI: 0.05 * this.areaKm, uMin, uMax, on: 0.7, off: 0.6, gateways: gws,
    };
    this.gatewayNodeIds = this.gateways.map((g) => g.nodeId);
    this.calibration = cal;
    this.enabled = enabled;
  }

  get active(): boolean { return this.state.active; }
  get enabledFlag(): boolean { return this.enabled; }
  get greenByNode(): ReadonlyMap<string, number> | null { return this.green; }
  get currentState(): GatingState { return this.state; }
  get plansForRuntime(): ReadonlyMap<string, number[]> { return this.plans; }
  get plansRev(): number { return this.plansRevision; }
  get decisions(): number { return this.decisionCount; }
  setDecisionSink(fn: ((d: DecisionInput) => void) | null): void { this.sink = fn; }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.state = createGatingState();
      this.green = null;
      this.plans = new Map();
      this.plansRevision++;
      this.lastLoggedU = null;
    }
  }

  setEdgeClosed(sn: SimNetwork, edgeIdx: number, closed: boolean): void {
    if (this.regionMask[edgeIdx] !== 1) return;
    const id = sn.edgeIds[edgeIdx]!;
    for (const e of this.regionEdges) if (e.id === id && e.open === closed) {
      e.open = !closed;
      this.closedCount += closed ? 1 : -1;
    }
  }

  /** Gọi từ observer khi một xe qua nút: cộng lưu lượng vào của cửa ngõ nếu đi từ cạnh vào vào vùng. */
  observeCross(fromEdge: number, toEdge: number, pcu: number): void {
    if (this.regionMask[toEdge] !== 1 || this.regionMask[fromEdge] === 1) return;
    const owner = this.inboundOwner.get(fromEdge);
    if (owner === undefined) return;
    this.inflow.set(owner, (this.inflow.get(owner) ?? 0) + pcu);
  }

  /** Đo mật độ/lưu lượng sau mỗi bước; chốt PI và dựng kế hoạch xanh mỗi 120 bước (60 s). */
  afterStep(sn: SimNetwork, st: SimState): void {
    const s = st.store;
    const pcu = new Map<string, number>();
    const flowNum = new Map<string, number>();
    for (let i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      const e = s.edge[i]!;
      if (this.regionMask[e] !== 1) continue;
      const id = sn.edgeIds[e]!;
      const p = PCU_BY_CLASS[s.cls[i]!]!;
      const v = s.speed[i]! * 3.6;
      pcu.set(id, (pcu.get(id) ?? 0) + p);
      flowNum.set(id, (flowNum.get(id) ?? 0) + p * v);
    }
    const vel = new Map<string, number>();
    for (const [id, num] of flowNum) {
      const p = pcu.get(id)!;
      vel.set(id, p > 0 ? num / p : 0);
    }
    try {
      this.curK = this.closedCount >= this.regionEdges.length ? 0 : regionDensity(pcu, this.regionEdges);
      this.curQ = this.closedCount >= this.regionEdges.length ? 0 : regionFlow(pcu, vel, this.regionEdges);
    } catch {
      this.curK = 0;
      this.curQ = 0;
    }
    this.sumK += this.curK;
    this.sumQ += this.curQ;
    this.periodSteps++;
    if (st.steps % SAMPLE_EVERY_STEPS === 0) this.pushHistory(st.time, this.curK, this.curQ);
    if (st.steps % Math.round(TC_S / DT) !== 0) return;
    const kAvg = this.sumK / Math.max(1, this.periodSteps);
    const qAvg = this.sumQ / Math.max(1, this.periodSteps);
    this.sumK = 0;
    this.sumQ = 0;
    this.periodSteps = 0;
    this.lastDecisionK = kAvg;
    this.lastDecisionQ = qAvg;
    if (!this.enabled) {
      this.green = null;
      this.plans = new Map();
      this.inflow.clear();
      return;
    }
    const prevActive = this.state.active;
    const res = gatingStep(this.config, this.state, { k: kAvg, inflowByNode: this.inflow, simTime: st.time });
    const sink = this.sink;
    if (sink) {
      if (!prevActive && res.state.active) {
        sink({ kind: 'gating', code: 'gating.on', simTime: st.time, choice: 'on', factors: { k: kAvg, threshold: this.config.on * this.config.kc } });
        this.lastLoggedU = res.state.u;
      } else if (prevActive && !res.state.active) {
        sink({ kind: 'gating', code: 'gating.off', simTime: st.time, choice: 'off', factors: { k: kAvg, threshold: this.config.off * this.config.kc } });
        this.lastLoggedU = null;
      } else if (res.state.active) {
        if (this.lastLoggedU === null || Math.abs(res.state.u - this.lastLoggedU) > 0.1 * Math.max(1, Math.abs(this.lastLoggedU))) {
          sink({ kind: 'gating', code: 'gating.update', simTime: st.time, choice: 'update', factors: { u: res.state.u, k: kAvg, kc: this.config.kc } });
          this.lastLoggedU = res.state.u;
        }
      }
      if (res.state.active) {
        for (const ce of res.clampEvents) {
          sink({ kind: 'gating', code: ce.bound === 'min' ? 'gating.clamp' : 'gating.clamp.max', simTime: st.time, nodeId: ce.nodeId, choice: 'clamp', factors: { applied: ce.applied, raw: ce.raw } });
        }
      }
    }
    this.state = res.state;
    this.green = res.greenByNode ? new Map(res.greenByNode) : null;
    this.inflow.clear();
    this.decisionCount++;
    this.pushHistory(st.time, kAvg, qAvg);
    this.plans = this.green ? this.buildPlans(this.green) : new Map();
    this.plansRevision++;
  }

  private buildPlans(greens: ReadonlyMap<string, number>): Map<string, number[]> {
    const out = new Map<string, number[]>();
    for (const g of this.gateways) {
      const gi = greens.get(g.nodeId);
      if (gi === undefined) continue;
      const ctrl = this.signals.controllers.find((c) => c.id === g.controllerId)!;
      const n = ctrl.groups.length;
      const arr = new Array<number>(n).fill(0);
      if (n === 1) arr[0] = Math.max(1, g.cycleS);
      else {
        const rest = Math.max(G_MIN, (g.cycleS - n * LOSS_PER_GROUP - gi) / (n - 1));
        for (let k = 0; k < n; k++) arr[k] = k === g.groupIndex ? gi : rest;
      }
      out.set(g.controllerId, arr);
    }
    return out;
  }

  private pushHistory(t: number, k: number, q: number): void {
    this.history.push({ t, k, q });
    if (this.history.length > HISTORY_MAX) this.history.splice(0, this.history.length - HISTORY_MAX);
  }

  greenOf(nodeId: string): number | null { return this.green?.get(nodeId) ?? null; }
  lastMeasured(): { k: number; q: number } { return { k: this.lastDecisionK, q: this.lastDecisionQ }; }

  view(): MfdView {
    const greenRecord: Record<string, number> | null = this.green
      ? Object.fromEntries(this.green.entries()) : null;
    return {
      k: this.curK, q: this.curQ, kc: this.config.kc, active: this.state.active, enabled: this.enabled,
      u: this.state.u, uMin: this.config.uMin, uMax: this.config.uMax, areaKm: this.areaKm,
      method: this.calibration.method, gatewayNodeIds: [...this.gatewayNodeIds], greenByNode: greenRecord,
      history: this.history.map((p) => ({ ...p })),
    };
  }
}
