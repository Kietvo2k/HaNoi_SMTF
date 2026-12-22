import type { BannedTurnRule, NetworkData, RoutingReport, SignalMode, SignalView, SimKpi, ViolationRecord } from '@smtf/shared';
import { GatingController, type GatingOptions, type MfdView } from '../control/gating.ts';
import { EmergencyManager, type EmergencyRecord, type EmergencyView } from './emergency.ts';
import { ViolationMonitor } from '../violations/monitor.ts';
import { RecklessBehavior } from '../violations/behavior.ts';
import { DEFAULT_RECKLESS_SHARE } from '../violations/reckless.ts';
import { DecisionLog, type DecisionInput } from '../explain/log.ts';
import { compileDemand, type Demand } from '../demand/demand.ts';
import type { Scenario } from '../demand/scenario.ts';
import { PCU_BY_CLASS, kpiOf, updateKpi } from '../metrics/kpi.ts';
import { buildRoutingGraph } from '../routing/graph.ts';
import type { AntiHerding } from '../routing/reroute.ts';
import { RoutingEngine } from '../routing/routing-engine.ts';
import { StuckDetour } from '../routing/stuck-detour.ts';
import { createSignalRuntime, type SignalRuntime } from '../signals/runtime.ts';
import { buildSignalSystem, type SignalSystem } from '../signals/system.ts';
import { compileNetwork, type SimNetwork } from './network.ts';
import { DT, LIGHT_CLOSED } from './params.ts';
import { prefill } from './prefill.ts';
import { generateArrivals, initArrivals, insertPending } from './spawner.ts';
import { stateHash } from './state-hash.ts';
import { createState, pendingCount, type SimState } from './state.ts';
import { stepSim } from './step.ts';

export interface SimOptions {
  network: NetworkData;
  scenario: Scenario;
  seed: number;
  warmStart?: boolean;
  signalMode?: SignalMode; // M4: mặc định 'fixed' (Webster có làn sóng xanh)
  guidanceShare?: number;
  antiHerding?: boolean;
  antiHerdingFlags?: AntiHerding;
  onRoutingReport?: (report: RoutingReport) => void;
  gating?: GatingOptions; // M5: vùng + k_c + bật/tắt điều tiết
  emergencyPriority?: boolean; // M5: ưu tiên đèn cho cứu thương (mặc định bật)
  recklessShare?: number;      // M5: tỷ lệ xe liều (mặc định 0,02, trong 0..1)
  bannedTurns?: readonly BannedTurnRule[]; // M5: luật cấm rẽ (cho vi phạm rẽ trái cấm)
  explain?: boolean; // M5: bật/tắt ghi nhật ký "vì sao" (mặc định bật; không đổi hash)
}

export interface SimCounters {
  timeS: number; steps: number; active: number; pending: number; spawned: number; arrived: number; avgTripS: number | null;
  kpi: SimKpi;
}

export interface Sim {
  readonly net: SimNetwork;
  readonly demand: Demand;
  readonly signals: SignalSystem;
  readonly state: SimState;
  readonly runtime: SignalRuntime;
  step(n?: number): void;
  /** Nạp sẵn tối đa `count` xe có đủ dest/app như xe sinh thật (gọi onPlace của định tuyến). */
  prefill(count: number): number;
  hash(): string;
  counters(): SimCounters;
  setGuidanceShare(share: number): void;
  setAntiHerding(enabled: boolean): void;
  setEdgeClosed(edgeId: string, closed: boolean): void;
  setSignalMode(mode: SignalMode): void;
  setPhase(node: string, phaseId: string, durationS: number): void;
  signalView(): SignalView;
  readonly gating: GatingController | null;
  setGating(enabled: boolean): void;
  mfdView(): MfdView | null;
  readonly emergencies: EmergencyManager;
  spawnEmergency(fromNode: string, toNode: string): EmergencyRecord;
  setEmergencyPriority(enabled: boolean): void;
  emergencyView(): EmergencyView;
  violations(): readonly ViolationRecord[];
  readonly decisionLog: DecisionLog;
}

export function createSim(o: SimOptions): Sim {
  const bannedTurns = o.bannedTurns ?? [];
  const net = compileNetwork(o.network, { bannedTurns });
  const demand = compileDemand(net, o.scenario);
  const signals = buildSignalSystem(net, demand.movementFlowPcuh);
  const decisionLog = new DecisionLog();
  const sink = o.explain === false ? null : (d: DecisionInput): void => { decisionLog.tryPush(d); };
  const runtime = createSignalRuntime(net, demand.routes, signals, o.signalMode ?? 'fixed', sink ?? undefined);
  const state = createState(net, o.seed, demand.streams.length);
  initArrivals(state, demand);
  const routing = new RoutingEngine(buildRoutingGraph(net.source), demand.routes, demand.closed, o.seed, {
    ...(o.guidanceShare !== undefined ? { guidanceShare: o.guidanceShare } : {}),
    ...(o.antiHerding !== undefined ? { antiHerding: o.antiHerding } : {}),
    ...(o.antiHerdingFlags !== undefined ? { antiHerdingFlags: o.antiHerdingFlags } : {}),
    ...(o.onRoutingReport ? { onReport: o.onRoutingReport } : {}),
    ...(sink ? { onReroute: (info: { vehicleId: number; costOld: number; costNew: number; forced: boolean; timeS: number }) => {
      const gainPct = info.costOld > 0 ? ((info.costOld - info.costNew) / info.costOld) * 100 : 0;
      sink({ kind: 'reroute', code: info.forced ? 'reroute.forced' : 'reroute.accept', simTime: info.timeS, vehicleId: info.vehicleId, choice: info.forced ? 'buộc' : 'đổi', factors: info.forced ? { costOld: info.costOld, costNew: info.costNew } : { costOld: info.costOld, costNew: info.costNew, gainPct } });
    } } : {}),
  });
  const stuck = new StuckDetour(net, demand.routes, routing);
  const emergencies = new EmergencyManager({
    net, graph: routing.graph, routes: demand.routes, closed: routing.closed, runtime,
    priority: o.emergencyPriority ?? true,
    normalCosts: () => routing.normalEdgeCosts(),
    emergencyCosts: () => routing.emergencyEdgeCosts(),
  });
  const reckless = new RecklessBehavior(net, routing.graph, demand.routes, o.seed, o.recklessShare ?? DEFAULT_RECKLESS_SHARE, routing.closed);
  const monitor = new ViolationMonitor(net, bannedTurns);
  const gating = o.gating
    ? new GatingController(net, signals, o.gating.region, o.gating.calibration, o.gating.enabled ?? true, demand.closed)
    : null;
  let gatingRev = -1;
  gating?.setDecisionSink(sink);
  emergencies.setDecisionSink(sink);
  const observer = {
    onCross: (st: SimState, id: number, from: number, to: number, m: number, tp: number, pp: number, pn: number, cls: number): void => {
      gating?.observeCross(from, to, PCU_BY_CLASS[cls]!);
      monitor.onCross(st, id, from, to, m, tp, pp, pn, cls);
    },
    onArrive: (_st: SimState, id: number, timeS: number): void => { emergencies.onArrive(id, timeS); },
  };
  const onPlace = (slot: number): void => {
    routing.onPlace(state, slot);
    reckless.onPlace(state, slot);
  };
  const placePrefill = (count: number): number => prefill(net, state, demand, count, undefined, onPlace);
  if (o.warmStart !== false) placePrefill(o.scenario.warmStartVehicles);
  let hasClosed = false;
  for (let e = 0; e < routing.closed.length; e++) if (routing.closed[e]) { hasClosed = true; break; }

  const stepOnce = (): void => {
    generateArrivals(state, demand, state.time + DT);
    insertPending(net, state, onPlace);
    emergencies.beforeStep(state);
    runtime.update(state);
    monitor.beforeStep(state, signals.moveState);
    let moveState = signals.moveState;
    if (hasClosed) {
      // Cạnh đóng: chặn mọi chuyển động ĐI VÀO cạnh đóng (mã riêng cho bước này, không phải đèn đỏ thật)
      // để xe dừng trước vạch, kể cả khi không còn đường thay thế (noRoute) và kể cả xe liều. Xe đang trên
      // cạnh đóng vẫn ra được; bộ phát hiện vi phạm không tính mã này là đèn đỏ.
      moveState = Uint8Array.from(moveState);
      for (let m = 0; m < net.moveTo.length; m++) if (routing.closed[net.moveTo[m]!]) moveState[m] = LIGHT_CLOSED;
    }
    if (gating) moveState = gating.meters.overlay(moveState, state.time, moveState !== signals.moveState); // M8: đèn điều tiết lối không đèn
    stepSim(net, state, demand.routes, moveState, observer);
    if (gating) {
      gating.afterStep(net, state);
      if (gating.plansRev !== gatingRev) {
        gatingRev = gating.plansRev;
        runtime.setGatingPlans(gating.plansForRuntime.size > 0 ? gating.plansForRuntime : new Map());
      }
    }
    updateKpi(state);
    routing.afterStep(state);
    stuck.afterStep(state);
  };

  return {
    net, demand, signals, state, runtime,
    step(n = 1) {
      if (!Number.isInteger(n) || n < 1) throw new Error(`Số bước phải nguyên ≥ 1, nhận ${n}`);
      for (let k = 0; k < n; k++) stepOnce();
    },
    prefill: placePrefill,
    hash: () => stateHash(state),
    counters: () => ({
      timeS: state.time, steps: state.steps, active: state.store.count, pending: pendingCount(state),
      spawned: state.spawned, arrived: state.arrived, avgTripS: state.arrived > 0 ? state.tripTimeSum / state.arrived : null,
      kpi: kpiOf(state),
    }),
    setGuidanceShare: (share) => routing.setGuidanceShare(state, share),
    setAntiHerding: (enabled) => routing.setAntiHerding(enabled),
    setEdgeClosed(edgeId, closed) {
      const e = net.edgeIndex.get(edgeId);
      if (e === undefined) throw new Error(`Không có cạnh "${edgeId}"`);
      routing.setEdgeClosed(e, closed);
      gating?.setEdgeClosed(net, e, closed);
      hasClosed = false;
      for (let k = 0; k < routing.closed.length; k++) if (routing.closed[k]) { hasClosed = true; break; }
    },
    setSignalMode: (mode) => runtime.setMode(mode),
    setPhase: (node, phaseId, durationS) => runtime.setPhase(node, phaseId, durationS, state.time),
    signalView: () => runtime.view(state),
    gating,
    setGating(enabled) {
      if (!gating) return;
      gating.setEnabled(enabled);
      gatingRev = gating.plansRev;
      runtime.setGatingPlans(enabled ? gating.plansForRuntime : new Map());
    },
    mfdView: () => (gating ? gating.view() : null),
    emergencies,
    spawnEmergency: (fromNode, toNode) => emergencies.spawn(state, fromNode, toNode, state.time),
    setEmergencyPriority: (enabled) => emergencies.setPriority(enabled),
    emergencyView: () => emergencies.view(),
    violations: () => monitor.records,
    decisionLog,
  };
}
