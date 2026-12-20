import type { NetworkData, RoutingReport, SignalMode, SignalView, SimKpi } from '@smtf/shared';
import { compileDemand, type Demand } from '../demand/demand.ts';
import type { Scenario } from '../demand/scenario.ts';
import { kpiOf, updateKpi } from '../metrics/kpi.ts';
import { buildRoutingGraph } from '../routing/graph.ts';
import type { AntiHerding } from '../routing/reroute.ts';
import { RoutingEngine } from '../routing/routing-engine.ts';
import { createSignalRuntime, type SignalRuntime } from '../signals/runtime.ts';
import { buildSignalSystem, type SignalSystem } from '../signals/system.ts';
import { compileNetwork, type SimNetwork } from './network.ts';
import { DT, LIGHT_RED } from './params.ts';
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
}

export function createSim(o: SimOptions): Sim {
  const net = compileNetwork(o.network);
  const demand = compileDemand(net, o.scenario);
  const signals = buildSignalSystem(net, demand.movementFlowPcuh);
  const runtime = createSignalRuntime(net, demand.routes, signals, o.signalMode ?? 'fixed');
  const state = createState(net, o.seed, demand.streams.length);
  initArrivals(state, demand);
  const routing = new RoutingEngine(buildRoutingGraph(net.source), demand.routes, demand.closed, o.seed, {
    ...(o.guidanceShare !== undefined ? { guidanceShare: o.guidanceShare } : {}),
    ...(o.antiHerding !== undefined ? { antiHerding: o.antiHerding } : {}),
    ...(o.antiHerdingFlags !== undefined ? { antiHerdingFlags: o.antiHerdingFlags } : {}),
    ...(o.onRoutingReport ? { onReport: o.onRoutingReport } : {}),
  });
  const onPlace = (slot: number): void => routing.onPlace(state, slot);
  const placePrefill = (count: number): number => prefill(net, state, demand, count, undefined, onPlace);
  if (o.warmStart !== false) placePrefill(o.scenario.warmStartVehicles);
  let hasClosed = false;
  for (let e = 0; e < routing.closed.length; e++) if (routing.closed[e]) { hasClosed = true; break; }

  const stepOnce = (): void => {
    generateArrivals(state, demand, state.time + DT);
    insertPending(net, state, onPlace);
    runtime.update(state);
    let moveState = signals.moveState;
    if (hasClosed) {
      // Cạnh đóng: chặn mọi chuyển động ĐI VÀO cạnh đóng (đèn đỏ cho riêng bước này) để xe dừng
      // trước vạch, kể cả khi không còn đường thay thế (noRoute). Xe đang trên cạnh đóng vẫn ra được.
      moveState = Uint8Array.from(moveState);
      for (let m = 0; m < net.moveTo.length; m++) if (routing.closed[net.moveTo[m]!]) moveState[m] = LIGHT_RED;
    }
    stepSim(net, state, demand.routes, moveState);
    updateKpi(state);
    routing.afterStep(state);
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
      hasClosed = false;
      for (let k = 0; k < routing.closed.length; k++) if (routing.closed[k]) { hasClosed = true; break; }
    },
    setSignalMode: (mode) => runtime.setMode(mode),
    setPhase: (node, phaseId, durationS) => runtime.setPhase(node, phaseId, durationS, state.time),
    signalView: () => runtime.view(state),
  };
}
