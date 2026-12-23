import { useState } from 'react';
import { LAYER_DEFS, layersStore, useLayers, type LayerKey } from './layers-store.ts';

// Nút "Lớp bản đồ" nằm ngay trên bản đồ, chỉ gồm thứ ai cũng cần. Lớp của riêng AI (đường né kẹt, cửa ngõ, làn sóng xanh)
// bật ở đúng bảng giải thích chúng. Bấm ra ngoài hoặc Esc là đóng.
type Row = {
  testId: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
};

export function MapLayers() {
  const [open, setOpen] = useState(false);
  const vehicles = useLayers((s) => s.vehicles);
  const heat = useLayers((s) => s.heat);
  const violations = useLayers((s) => s.violations);

  const layerLabel = (key: LayerKey): string => LAYER_DEFS.find((d) => d.key === key)?.label ?? key;
  const rows: Row[] = [
    { testId: 'layer-vehicles', label: layerLabel('vehicles'), checked: vehicles, onChange: (v) => layersStore.getState().setLayer('vehicles', v) },
    { testId: 'layer-heat', label: layerLabel('heat'), checked: heat, onChange: (v) => layersStore.getState().setLayer('heat', v) },
    { testId: 'layer-violations', label: layerLabel('violations'), checked: violations, onChange: (v) => layersStore.getState().setLayer('violations', v) },
  ];

  return (
    <div
      className="map-layers"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
    >
      <button type="button" data-testid="layers-toggle" aria-expanded={open} aria-controls="map-layer-list" onClick={() => setOpen(!open)}>Lớp bản đồ</button>
      <ul className="layer-list" id="map-layer-list" data-testid="layers-panel" hidden={!open} tabIndex={-1}>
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
