import type { SimEvent } from '@smtf/shared';
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { SimCommandError } from './sim-client.ts';
import { INITIAL_SIM_STATE, reduceCrash, reduceSimEvent, type SimUiState } from './sim-state.ts';

export interface SimStore extends SimUiState {
  apply(ev: SimEvent): void;
  crash(message: string): void;
  fail(err: unknown): void;   // lỗi phía client (quá thời gian, Worker chết) — không nuốt lỗi
  reset(): void;
}

export type SimStoreApi = StoreApi<SimStore>;

/** Tạo một store mô phỏng độc lập (dùng chung cho màn chính và hai bên của chế độ So sánh). */
export function createSimStore(): SimStoreApi {
  return createStore<SimStore>()((set) => ({
    ...INITIAL_SIM_STATE,
    apply: (ev) => set((s) => reduceSimEvent(s, ev)),
    crash: (message) => set((s) => reduceCrash(s, message)),
    fail: (err) => set({
      lastError: err instanceof SimCommandError
        ? { code: err.code, message: err.message }
        : { code: 'CLIENT', message: err instanceof Error ? err.message : String(err) },
    }),
    reset: () => set({ ...INITIAL_SIM_STATE }),
  }));
}

export const simStore = createSimStore();

export function useSimStore<T>(selector: (s: SimStore) => T): T {
  return useStore(simStore, selector);
}
