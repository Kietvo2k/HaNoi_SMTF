import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

// Tập cạnh đang bị chặn do người dùng (chuột phải hoặc nút ở bảng đoạn đang chọn).
// Host tạo sim mới khi setScenario nên tập này được xoá khi nhận scenarioLoaded (useSim).
export interface ClosedEdgesState {
  closed: Record<string, true>;
  setClosed(edgeId: string, closed: boolean): void;
  reset(): void;
}

export const closedEdgesStore = createStore<ClosedEdgesState>()((set) => ({
  closed: {},
  setClosed: (edgeId, closed) => set((s) => {
    if (closed === Boolean(s.closed[edgeId])) return s;
    const next = { ...s.closed };
    if (closed) next[edgeId] = true;
    else delete next[edgeId];
    return { closed: next };
  }),
  reset: () => set({ closed: {} }),
}));

export function useClosedEdges<T>(selector: (s: ClosedEdgesState) => T): T {
  return useStore(closedEdgesStore, selector);
}
