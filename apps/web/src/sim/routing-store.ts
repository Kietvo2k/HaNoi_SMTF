import type { RoutingReport } from '@smtf/shared';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

// Trạng thái UI của lớp dò đường M3: báo cáo mới nhất từ Worker + công tắc hiển thị lớp.
// Báo cáo đến mỗi chu kỳ 30 s mô phỏng nên đi qua store là đủ nhẹ.
export type RoutingLayerKey = 'showAstar' | 'showCandidates';

export interface RoutingUiState {
  report: RoutingReport | null;
  showAstar: boolean;
  showCandidates: boolean;
}

export const INITIAL_ROUTING_STATE: RoutingUiState = {
  report: null, showAstar: false, showCandidates: false,
};

export interface RoutingStore extends RoutingUiState {
  apply(report: RoutingReport): void;
  setLayer(key: RoutingLayerKey, value: boolean): void;
  reset(): void;
}

export const routingStore = createStore<RoutingStore>()((set) => ({
  ...INITIAL_ROUTING_STATE,
  apply: (report) => set({ report }),
  setLayer: (key, value) => set({ [key]: value } as Pick<RoutingUiState, RoutingLayerKey>),
  // Nạp kịch bản mới thì xoá báo cáo cũ, giữ lựa chọn lớp hiển thị của người dùng.
  reset: () => set((s) => ({ ...INITIAL_ROUTING_STATE, showAstar: s.showAstar, showCandidates: s.showCandidates })),
}));

export function useRoutingStore<T>(selector: (s: RoutingStore) => T): T {
  return useStore(routingStore, selector);
}
