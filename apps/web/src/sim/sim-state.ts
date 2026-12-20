import type { DecisionRecord, EmergencyView, MfdView, ScenarioInfo, ScenarioSummary, SignalView, SimEvent, SimStats, ViolationRecord } from '@smtf/shared';

// Trạng thái UI của mô phỏng và hàm chuyển trạng thái thuần (store Zustand chỉ bọc hàm này).
// Ảnh chụp 10 Hz KHÔNG đi qua store để tránh render lại React; chúng vào FramePair riêng.
export type SimStatus = 'starting' | 'ready' | 'running' | 'paused' | 'crashed';

export interface SimUiState {
  status: SimStatus;
  scenarios: ScenarioSummary[];
  scenario: ScenarioInfo | null;
  stats: SimStats | null;
  signals: SignalView | null; // M4: trạng thái đèn cho vòng pha, áp lực, biểu đồ làn sóng xanh
  violations: ViolationRecord[]; // M5: các bản ghi vi phạm đã nhận (mới nhất cuối)
  decisions: DecisionRecord[];   // M5: nhật ký vì sao đã nhận (mới nhất cuối)
  explainMeta: { dropped: number; suppressed: number; nextSeq: number };
  mfd: MfdView | null;           // M5: MFD vùng + gating
  emergency: EmergencyView | null; // M5: xe cứu thương
  lastError: { code: string; message: string } | null;
  crashMessage: string | null;
}

export const INITIAL_SIM_STATE: SimUiState = {
  status: 'starting', scenarios: [], scenario: null, stats: null, signals: null, lastError: null, crashMessage: null,
  violations: [], decisions: [], explainMeta: { dropped: 0, suppressed: 0, nextSeq: 0 }, mfd: null, emergency: null,
};

export function reduceSimEvent(s: SimUiState, ev: SimEvent): SimUiState {
  switch (ev.type) {
    case 'ready':
      return { ...s, status: s.status === 'starting' ? 'ready' : s.status, scenarios: ev.scenarios };
    case 'scenarioLoaded':
      return { ...s, status: 'paused', scenario: ev.info, stats: null, signals: null, lastError: null,
        violations: [], decisions: [], explainMeta: { dropped: 0, suppressed: 0, nextSeq: 0 }, mfd: null, emergency: null };
    case 'stats':
      return { ...s, stats: ev.stats, status: ev.stats.running ? 'running' : 'paused' };
    case 'signals':
      return { ...s, signals: ev.view };
    case 'violations':
      return { ...s, violations: [...s.violations, ...ev.items].slice(-500) };
    case 'explain':
      return { ...s, decisions: [...s.decisions, ...ev.decisions].slice(-300), explainMeta: { dropped: ev.dropped, suppressed: ev.suppressed, nextSeq: ev.nextSeq } };
    case 'mfd':
      return { ...s, mfd: ev.view };
    case 'emergency':
      return { ...s, emergency: ev.view };
    case 'error':
      return { ...s, lastError: { code: ev.code, message: ev.message } };
    case 'ack':
    case 'snapshot':
    case 'routing':
      return s;
  }
}

export function reduceCrash(s: SimUiState, message: string): SimUiState {
  return { ...s, status: 'crashed', crashMessage: message };
}
