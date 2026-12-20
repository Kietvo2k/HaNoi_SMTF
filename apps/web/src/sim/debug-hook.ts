import type { SimCommand } from '@smtf/shared';
import type { SimUiState } from './sim-state.ts';
import { closedEdgesStore } from './closed-store.ts';
import { simStore } from './store.ts';

// Cửa kiểm thử cho e2e: chỉ bật khi URL có ?debug, để gửi lệnh thô và đọc trạng thái store.
export interface SmtfDebug {
  send(cmd: SimCommand): Promise<void>; state(): SimUiState; closedEdges(): string[]; crashWorker(): void;
}
export interface SmtfMapDebug {
  edgePoint(edgeId: string): { x: number; y: number } | null;
  firstVehicle(): { x: number; y: number; id: number } | null;
}

declare global {
  interface Window { __smtfSim?: SmtfDebug; __smtfMap?: SmtfMapDebug }
}

export function installDebugHook(send: (cmd: SimCommand) => Promise<void>, crashWorker: () => void): () => void {
  if (!new URLSearchParams(window.location.search).has('debug')) return () => {};
  window.__smtfSim = { send, state: () => simStore.getState(), closedEdges: () => Object.keys(closedEdgesStore.getState().closed), crashWorker };
  return () => {
    delete window.__smtfSim;
  };
}
