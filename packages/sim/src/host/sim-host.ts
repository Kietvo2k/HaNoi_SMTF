import {
  parseEnvelope, type BannedTurnRule, type NetworkData, type SimCommand, type SimErrorCode, type SimEvent, type SimSpeed,
} from '@smtf/shared';
import type { GatingOptions } from '../control/gating.ts';
import type { Scenario } from '../demand/scenario.ts';
import { totalVehPerHour } from '../demand/scenario.ts';
import { DT } from '../engine/params.ts';
import { createSim, type Sim } from '../engine/sim.ts';
import { writePath, writeSnapshot } from '../engine/snapshot.ts';

// Lõi của sim.worker, không phụ thuộc Worker hay DOM: nhận thông điệp thô, trả sự kiện qua `post`.
// Mọi lệnh đều có đúng một phản hồi `ack` hoặc `error` có mã (spec mục 3.3, 11).
export interface ScenarioEntry { id: string; name: string; network: NetworkData; scenario: Scenario; bannedTurns?: readonly BannedTurnRule[] }
export interface HostClock { now(): number; every(ms: number, fn: () => void): () => void }
export interface HostDeps {
  scenarios: readonly ScenarioEntry[]; post: (ev: SimEvent, transfer: ArrayBuffer[]) => void; clock: HostClock;
  gating?: GatingOptions; recklessShare?: number; emergencyPriority?: boolean;
}
export interface SimHost { handle(raw: unknown): void; dispose(): void }

export const TICK_MS = 100;            // 10 Hz ảnh chụp
export const STATS_EVERY_TICKS = 10;   // thống kê mỗi giây
const MAX_CATCH_UP = 3;                // bù tối đa 3 lần số bước danh định mỗi nhịp

class HostError extends Error {
  readonly code: SimErrorCode;
  constructor(code: SimErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function createSimHost(deps: HostDeps): SimHost {
  let sim: Sim | null = null;
  let seed = 0;
  let speed: SimSpeed = 1;
  let guidanceShare = 0.3;
  let antiHerding = true;
  let stopTimer: (() => void) | null = null;
  let debt = 0;
  let lastTick = 0;
  let tick = 0;
  let win = { wallMs: 0, computeMs: 0, simS: 0 };
  let last = { capacityX: null as number | null, achievedX: null as number | null };
  let sentViolationId = 0;
  let sentDecisionSeq = 0;

  const need = (): Sim => {
    if (!sim) throw new HostError('NO_SCENARIO', 'Chưa nạp kịch bản: gửi setScenario trước');
    return sim;
  };
  const postSnapshot = (s: Sim): void => {
    const buf = writeSnapshot(s.net, s.state);
    const path = writePath(s.net, s.state, s.demand.routes);
    deps.post({ type: 'snapshot', simTimeS: s.state.time, count: s.state.store.count, buf, path }, [buf.buffer as ArrayBuffer, path.buffer as ArrayBuffer]);
  };
  const postStats = (s: Sim): void => {
    const c = s.counters();
    deps.post({ type: 'stats', stats: {
      simTimeS: c.timeS, steps: c.steps, active: c.active, pending: c.pending, spawned: c.spawned, arrived: c.arrived,
      avgTripS: c.avgTripS, capacityX: last.capacityX, achievedX: last.achievedX, speed, running: stopTimer !== null,
      hash: s.hash(), kpi: c.kpi,
    } }, []);
    deps.post({ type: 'signals', view: s.signalView() }, []);
    const vs = s.violations();
    const fresh = vs.filter((r) => Number(r.id.slice(2)) > sentViolationId);
    if (fresh.length > 0) {
      sentViolationId = Number(fresh[fresh.length - 1]!.id.slice(2));
      deps.post({ type: 'violations', items: fresh.map((r) => ({ ...r })) }, []);
    }
    const log = s.decisionLog;
    const decisions = log.since(sentDecisionSeq).map((d) => ({ ...d, factors: { ...d.factors } }));
    sentDecisionSeq = log.lastSeq;
    if (decisions.length > 0 || log.dropped > 0 || log.suppressed > 0) {
      deps.post({ type: 'explain', decisions, nextSeq: log.lastSeq, dropped: log.dropped, suppressed: log.suppressed }, []);
    }
    deps.post({ type: 'mfd', view: s.mfdView() }, []);
    deps.post({ type: 'emergency', view: s.emergencyView() }, []);
  };
  const pause = (): void => {
    stopTimer?.();
    stopTimer = null;
  };
  const onTick = (): void => {
    const s = sim;
    if (!s) return;
    try {
      const now = deps.clock.now();
      const wall = now - lastTick;
      lastTick = now;
      debt += (speed * wall) / 1000;
      const nominal = (speed * TICK_MS) / 1000 / DT;
      const steps = Math.min(Math.floor(debt / DT + 1e-9), Math.ceil(nominal * MAX_CATCH_UP));
      debt = Math.min(debt - steps * DT, DT * Math.max(1, nominal));
      const t0 = deps.clock.now();
      if (steps > 0) {
        s.step(steps);
        postSnapshot(s);
      }
      win.computeMs += deps.clock.now() - t0;
      win.wallMs += wall;
      win.simS += steps * DT;
      if (++tick % STATS_EVERY_TICKS === 0) {
        last = {
          capacityX: win.computeMs > 0 ? (win.simS * 1000) / win.computeMs : null,
          achievedX: win.wallMs > 0 ? (win.simS * 1000) / win.wallMs : null,
        };
        win = { wallMs: 0, computeMs: 0, simS: 0 };
        postStats(s);
      }
    } catch (err) {
      pause();
      postStats(s);
      deps.post({ type: 'error', reqId: null, cmd: null, code: 'INTERNAL', message: `Sim dừng vì lỗi: ${(err as Error).message}` }, []);
    }
  };

  const run = (cmd: SimCommand): void => {
    switch (cmd.type) {
      case 'setScenario': {
        const found = deps.scenarios.find((e) => e.id === cmd.scenarioId);
        if (!found) throw new HostError('UNKNOWN_SCENARIO', `Không có kịch bản "${cmd.scenarioId}"`);
        pause();
        sim = createSim({
          network: found.network, scenario: found.scenario, seed: cmd.seed,
          guidanceShare, antiHerding,
          bannedTurns: found.bannedTurns ?? [],
          ...(deps.gating ? { gating: deps.gating } : {}),
          ...(deps.recklessShare !== undefined ? { recklessShare: deps.recklessShare } : {}),
          ...(deps.emergencyPriority !== undefined ? { emergencyPriority: deps.emergencyPriority } : {}),
          onRoutingReport: (report) => deps.post({ type: 'routing', report }, []),
        });
        sentViolationId = 0;
        sentDecisionSeq = 0;
        seed = cmd.seed;
        last = { capacityX: null, achievedX: null };
        deps.post({ type: 'scenarioLoaded', info: {
          id: found.id, name: found.name, seed, vehiclesPerHour: totalVehPerHour(found.scenario),
          signalControllers: sim.signals.controllers.length, origin: [sim.net.origin[0], sim.net.origin[1]],
        } }, []);
        postSnapshot(sim);
        postStats(sim);
        return;
      }
      case 'play': {
        const s = need();
        if (stopTimer) return;
        lastTick = deps.clock.now();
        debt = 0;
        tick = 0;
        win = { wallMs: 0, computeMs: 0, simS: 0 };
        stopTimer = deps.clock.every(TICK_MS, onTick);
        postStats(s);
        return;
      }
      case 'pause':
        pause();
        if (sim) postStats(sim);
        return;
      case 'step': {
        const s = need();
        if (stopTimer) throw new HostError('NOT_PAUSED', 'Mô phỏng đang chạy: gọi pause trước khi step');
        s.step(cmd.count);
        postSnapshot(s);
        postStats(s);
        return;
      }
      case 'setSpeed':
        speed = cmd.speed;
        if (sim) postStats(sim);
        return;
      case 'closeEdge':
      case 'openEdge': {
        const s = need();
        if (!s.net.edgeIndex.has(cmd.edgeId)) throw new HostError('BAD_ARGUMENT', `Không có cạnh "${cmd.edgeId}"`);
        s.setEdgeClosed(cmd.edgeId, cmd.type === 'closeEdge');
        return;
      }
      case 'setGuidanceShare':
        guidanceShare = cmd.share;
        if (sim) sim.setGuidanceShare(cmd.share);
        return;
      case 'setAntiHerding':
        antiHerding = cmd.enabled;
        if (sim) sim.setAntiHerding(cmd.enabled);
        return;
      case 'setSignalMode': {
        const s = need();
        if (cmd.mode !== 'fixed' && cmd.mode !== 'actuated' && cmd.mode !== 'max-pressure') {
          throw new HostError('BAD_ARGUMENT', `Chế độ đèn không hợp lệ: ${String(cmd.mode)}`);
        }
        s.setSignalMode(cmd.mode);
        postStats(s);
        return;
      }
      case 'setPhase': {
        const s = need();
        try {
          s.setPhase(cmd.node, cmd.phaseId, cmd.durationS);
        } catch (err) {
          throw new HostError('BAD_ARGUMENT', (err as Error).message);
        }
        postStats(s);
        return;
      }
      case 'spawnEmergency': {
        const s = need();
        try {
          s.spawnEmergency(cmd.fromNode, cmd.toNode);
        } catch (err) {
          throw new HostError('BAD_ARGUMENT', (err as Error).message);
        }
        postStats(s);
        return;
      }
      case 'setGating': {
        const s = need();
        if (!s.gating) throw new HostError('BAD_ARGUMENT', 'Không có vùng gating: chưa cấu hình vùng điều tiết');
        s.setGating(cmd.enabled);
        postStats(s);
        return;
      }
      default:
        throw new HostError('NOT_IMPLEMENTED', `Lệnh ${String((cmd as { type?: unknown }).type)} chưa được hỗ trợ`);
    }
  };

  deps.post({ type: 'ready', scenarios: deps.scenarios.map((e) => ({ id: e.id, name: e.name })) }, []);

  return {
    handle(raw) {
      const parsed = parseEnvelope(raw);
      if (!parsed.ok) {
        deps.post({ type: 'error', reqId: parsed.reqId, cmd: parsed.cmd, code: parsed.code, message: parsed.message }, []);
        return;
      }
      const { reqId, cmd } = parsed.env;
      try {
        run(cmd);
        deps.post({ type: 'ack', reqId, cmd: cmd.type }, []);
      } catch (err) {
        const code = err instanceof HostError ? err.code : 'INTERNAL';
        deps.post({ type: 'error', reqId, cmd: cmd.type, code, message: (err as Error).message }, []);
      }
    },
    dispose() {
      pause();
      sim = null;
    },
  };
}
