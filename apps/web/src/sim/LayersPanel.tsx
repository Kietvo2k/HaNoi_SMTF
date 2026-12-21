import { LAYER_DEFS, layersStore, useLayers, type LayerKey } from './layers-store.ts';
import { routingStore, useRoutingStore } from './routing-store.ts';

// Tab "Lớp hiển thị" (spec mục 6): một chỗ bật/tắt đủ 7 lớp.
// A* và đường ứng viên vẫn nằm ở routing-store (M3) để giữ nguyên hành vi cũ.
type Row = {
  testId: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
};

export function LayersPanel() {
  const vehicles = useLayers((s) => s.vehicles);
  const heat = useLayers((s) => s.heat);
  const gating = useLayers((s) => s.gating);
  const greenWave = useLayers((s) => s.greenWave);
  const violations = useLayers((s) => s.violations);
  const astar = useRoutingStore((s) => s.showAstar);
  const candidates = useRoutingStore((s) => s.showCandidates);

  const layerLabel = (key: LayerKey): string => LAYER_DEFS.find((d) => d.key === key)?.label ?? key;
  const rows: Row[] = [
    { testId: 'layer-vehicles', label: layerLabel('vehicles'), checked: vehicles, onChange: (v) => layersStore.getState().setLayer('vehicles', v) },
    { testId: 'layer-heat', label: layerLabel('heat'), checked: heat, onChange: (v) => layersStore.getState().setLayer('heat', v) },
    { testId: 'layer-astar', label: 'A* đã duyệt', checked: astar, onChange: (v) => routingStore.getState().setLayer('showAstar', v) },
    { testId: 'layer-candidates', label: 'Đường ứng viên, cũ/mới', checked: candidates, onChange: (v) => routingStore.getState().setLayer('showCandidates', v) },
    { testId: 'layer-gating', label: layerLabel('gating'), checked: gating, onChange: (v) => layersStore.getState().setLayer('gating', v) },
    { testId: 'layer-green-wave', label: layerLabel('greenWave'), checked: greenWave, onChange: (v) => layersStore.getState().setLayer('greenWave', v) },
    { testId: 'layer-violations', label: layerLabel('violations'), checked: violations, onChange: (v) => layersStore.getState().setLayer('violations', v) },
  ];

  return (
    <div className="layers-panel" data-testid="layers-panel">
      <h3>Lớp hiển thị</h3>
      <p className="hint">Mặc định chỉ bật xe, nhiệt kẹt và vi phạm.</p>
      <ul className="layer-list">
        {rows.map((r) => (
          <li key={r.testId}>
            <label>
              <input type="checkbox" data-testid={r.testId} checked={r.checked} onChange={(e) => r.onChange(e.target.checked)} />{' '}
              {r.label}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
