import type { Map as MapLibreMap } from 'maplibre-gl';
import { useState } from 'react';
import { CAMERA_PRESETS, type CameraPreset } from './camera-presets.ts';

type Props = { map: MapLibreMap | null };

export function CameraPresets({ map }: Props) {
  const [active, setActive] = useState<string>('overview');

  const select = (p: CameraPreset): void => {
    setActive(p.id);
    map?.flyTo({ center: p.center, zoom: p.zoom, pitch: p.pitch, bearing: p.bearing, duration: 700 });
  };

  return (
    <nav className="camera-presets" data-testid="camera-presets" aria-label="Góc nhìn nhanh 3D">
      {CAMERA_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          data-testid={`camera-preset-${p.id}`}
          aria-pressed={active === p.id}
          onClick={() => select(p)}
        >
          {p.label}
        </button>
      ))}
    </nav>
  );
}
