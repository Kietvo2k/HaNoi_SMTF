import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

// Trạng thái bật/tắt các lớp hiển thị trên bản đồ (spec mục 6).
// Mặc định chỉ bật xe, nhiệt kẹt và vi phạm; A*, đường ứng viên, gating, làn sóng xanh tắt.
export type LayerKey = 'vehicles' | 'heat' | 'gating' | 'greenWave' | 'violations';

export interface LayerDef { key: LayerKey; label: string }

/** Thứ tự hiển thị trong tab "Lớp hiển thị" (A* và đường ứng viên do routing-store giữ). */
export const LAYER_DEFS: readonly LayerDef[] = Object.freeze([
  { key: 'vehicles', label: 'Xe' },
  { key: 'heat', label: 'Nhiệt kẹt' },
  { key: 'gating', label: 'Gating (vùng điều tiết)' },
  { key: 'greenWave', label: 'Làn sóng xanh' },
  { key: 'violations', label: 'Vi phạm' },
]);

export type LayerState = Record<LayerKey, boolean>;

export const INITIAL_LAYERS: LayerState = Object.freeze({
  vehicles: true,
  heat: true,
  gating: false,
  greenWave: false,
  violations: true,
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
