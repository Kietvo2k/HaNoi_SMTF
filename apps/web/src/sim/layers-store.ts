import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

// Trạng thái bật/tắt các lớp hiển thị trên bản đồ (spec mục 6).
// Mặc định chỉ bật xe và mức kẹt để bản đồ đỡ rối; các lớp khác bật khi cần.
export type LayerKey = 'vehicles' | 'heat' | 'gating' | 'greenWave' | 'violations';

export interface LayerDef { key: LayerKey; label: string }

/** Thứ tự hiển thị trong tab "Lớp hiển thị" (A* và đường ứng viên do routing-store giữ). */
export const LAYER_DEFS: readonly LayerDef[] = Object.freeze([
  { key: 'vehicles', label: 'Xe' },
  { key: 'heat', label: 'Mức kẹt trên đường' },
  { key: 'gating', label: 'Vùng điều phối' },
  { key: 'greenWave', label: 'Làn sóng xanh' },
  { key: 'violations', label: 'Chấm vi phạm' },
]);

export type LayerState = Record<LayerKey, boolean>;

export const INITIAL_LAYERS: LayerState = Object.freeze({
  vehicles: true,
  heat: true,
  gating: false,
  greenWave: false,
  violations: false,
});

export interface LayersStore extends LayerState {
  setLayer(key: LayerKey, value: boolean): void;
  reset(): void;
}

export const layersStore = createStore<LayersStore>()((set) => ({
  ...INITIAL_LAYERS,
  setLayer: (key, value) => set({ [key]: value } as Pick<LayerState, LayerKey>),
  reset: () => set({ ...INITIAL_LAYERS }),
}));

export function useLayers<T>(selector: (s: LayersStore) => T): T {
  return useStore(layersStore, selector);
}
