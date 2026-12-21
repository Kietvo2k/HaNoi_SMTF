import { beforeEach, describe, expect, it } from 'vitest';
import { INITIAL_LAYERS, LAYER_DEFS, layersStore } from './layers-store.ts';

beforeEach(() => {
  layersStore.setState(INITIAL_LAYERS);
});

describe('lớp hiển thị M6', () => {
  it('mặc định chỉ bật xe, nhiệt kẹt và vi phạm (spec mục 6)', () => {
    expect(layersStore.getState()).toMatchObject({
      vehicles: true, heat: true, violations: true,
      gating: false, greenWave: false,
    });
    expect(LAYER_DEFS.map((d) => d.key)).toEqual(['vehicles', 'heat', 'gating', 'greenWave', 'violations']);
  });

  it('nhãn lớp Gating thống nhất trong LAYER_DEFS', () => {
    expect(LAYER_DEFS.find((d) => d.key === 'gating')?.label).toBe('Gating (vùng điều tiết)');
  });

  it('bật/tắt từng lớp và reset về mặc định', () => {
    layersStore.getState().setLayer('gating', true);
    layersStore.getState().setLayer('vehicles', false);
    expect(layersStore.getState()).toMatchObject({ gating: true, vehicles: false });
    layersStore.getState().reset();
    expect(layersStore.getState()).toMatchObject({ gating: false, vehicles: true, heat: true, violations: true });
  });
});
