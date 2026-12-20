import type { SimCommand } from '@smtf/shared';
import type { SimUiState } from './sim-state.ts';
import { simStore } from './store.ts';

// Cửa kiểm thử cho e2e: chỉ bật khi URL có ?debug, để gửi lệnh thô và đọc trạng thái store.
export interface SmtfDebug { send(cmd: SimCommand): Promise<void>; state(): SimUiState; crashWorker(): void }

declare global {
  interface Window { __smtfSim?: SmtfDebug }
}

export function installDebugHook(send: (cmd: SimCommand) => Promise<void>, crashWorker: () => void): () => void {
  if (!new URLSearchParams(window.location.search).has('debug')) return () => {};
  window.__smtfSim = { send, state: () => simStore.getState(), crashWorker };
  return () => {
    delete window.__smtfSim;
  };
}
