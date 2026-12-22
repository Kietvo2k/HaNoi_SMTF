import type { DecisionInput } from '../explain/log.ts';
import type { GatingConfig, GatingState, GatingStepResult } from './pi.ts';

/** Ghi nhật ký "vì sao" cho một chu kỳ gating (bật/tắt/cập nhật/kẹp); trả giá trị u đã ghi gần nhất. */
export function logGatingDecision(
  sink: (d: DecisionInput) => void, cfg: GatingConfig, prev: GatingState, res: GatingStepResult,
  kAvg: number, simTime: number, lastLoggedU: number | null,
): number | null {
  let logged = lastLoggedU;
  if (!prev.active && res.state.active) {
    sink({ kind: 'gating', code: 'gating.on', simTime, choice: 'on', factors: { k: kAvg, threshold: cfg.on * cfg.kc } });
    logged = res.state.u;
  } else if (prev.active && !res.state.active) {
    sink({ kind: 'gating', code: 'gating.off', simTime, choice: 'off', factors: { k: kAvg, threshold: cfg.off * cfg.kc } });
    logged = null;
  } else if (res.state.active) {
    if (logged === null || Math.abs(res.state.u - logged) > 0.1 * Math.max(1, Math.abs(logged))) {
      sink({ kind: 'gating', code: 'gating.update', simTime, choice: 'update', factors: { u: res.state.u, k: kAvg, kc: cfg.kc } });
      logged = res.state.u;
    }
  }
  if (res.state.active) {
    for (const ce of res.clampEvents) {
      sink({ kind: 'gating', code: ce.bound === 'min' ? 'gating.clamp' : 'gating.clamp.max', simTime, nodeId: ce.nodeId, choice: 'clamp', factors: { applied: ce.applied, raw: ce.raw } });
    }
  }
  return logged;
}
