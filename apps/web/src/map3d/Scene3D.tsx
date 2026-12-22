import type { Basemap, NetworkData, SignalView } from '@smtf/shared';
import type { CustomLayerInterface, Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Smtf3dDebug } from '../sim/debug-hook.ts';
import type { FramePair } from '../sim/frames.ts';
import { CameraPresets } from './CameraPresets.tsx';
import type { Live3DState } from './scene-types.ts';

// Cảnh 3D (M7): nạp three.js lười bằng import() chỉ khi bật; tắt thì gỡ lớp, trả camera + lớp 2D y nguyên.
const PITCH_3D_DEG = 58;
const HIDDEN_2D_LAYERS = ['nuoc', 'dao', 'duong-vien', 'duong', 'ten-duong', 'ten-nuoc', 'cau-vien', 'cau', 'pho-di-bo', 'den', 'nhiet', 'dong', 'chon'] as const;

type Props = {
  enabled: boolean;
  map: MapLibreMap | null;
  network: NetworkData;
  basemap: Basemap;
  frames: FramePair;
  signals: SignalView | null;
  showVehicles: boolean;
  showHeat: boolean;
};

type Status = 'idle' | 'loading' | 'ready' | 'error';

export function Scene3D({ enabled, map, network, basemap, frames, signals, showVehicles, showHeat }: Props) {
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const live = useRef<Live3DState>({ signals: null, showVehicles: true, showHeat: true });
  live.current.signals = signals;
  live.current.showVehicles = showVehicles;
  live.current.showHeat = showHeat;

  const debug = useMemo<Smtf3dDebug>(() => ({
    layerActive: false,
    firstVehiclesFrameAt: null,
    frames: 0,
    fps: 0,
    vehicles: 0,
    byClass: [0, 0, 0],
    pitch: () => map?.getPitch() ?? 0,
    resetFps: () => {},
  }), [map]);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    window.__smtf3d = debug;
    return () => {
      if (window.__smtf3d === debug) delete window.__smtf3d;
    };
  }, [debug]);

  useEffect(() => {
    if (!enabled || !map) {
      if (!enabled) {
        setStatus('idle');
        setErrorMsg('');
      }
      return;
    }
    let cancelled = false;
    let layer: CustomLayerInterface | null = null;
    let restored = false;
    const prevView = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
    const hidden: Array<{ id: string; visibility: string | undefined }> = [];
    const container = map.getContainer();

    const restore = (): void => {
      if (restored) return;
      restored = true;
      debug.layerActive = false;
      for (const h of hidden) {
        try { if (map.getLayer(h.id)) map.setLayoutProperty(h.id, 'visibility', h.visibility ?? 'visible'); } catch { /* bản đồ đang tháo */ }
      }
      delete container.dataset.mode3d;
      try { map.jumpTo(prevView); map.triggerRepaint(); } catch { /* bản đồ đang tháo */ }
      debug.resetFps = () => {};
    };

    for (const id of HIDDEN_2D_LAYERS) {
      if (!map.getLayer(id)) continue;
      const vis = map.getLayoutProperty(id, 'visibility');
      hidden.push({ id, visibility: vis === 'none' ? 'none' : vis === 'visible' ? 'visible' : undefined });
      map.setLayoutProperty(id, 'visibility', 'none');
    }
    container.dataset.mode3d = 'true';
    map.jumpTo({ pitch: PITCH_3D_DEG });
    setStatus('loading');
    setErrorMsg('');
    debug.layerActive = false;
    debug.firstVehiclesFrameAt = null;
    debug.frames = 0;
    debug.fps = 0;
    debug.vehicles = 0;
    debug.byClass = [0, 0, 0];

    void import('./three-layer.ts').then(({ createThreeLayer }) => {
      if (cancelled) return;
      const created = createThreeLayer({ map, network, basemap, frames, live, debug });
      layer = created;
      map.addLayer(created);
      map.triggerRepaint();
      if (!cancelled) setStatus('ready');
    }).catch((err: unknown) => {
      if (cancelled) return;
      restore();
      setStatus('error');
      setErrorMsg(err instanceof Error ? err.message : String(err));
    });

    return () => {
      cancelled = true;
      if (layer) {
        try { if (map.getLayer(layer.id)) map.removeLayer(layer.id); } catch { /* bản đồ đang tháo */ }
        layer = null;
      }
      restore();
    };
  }, [enabled, map, network, basemap, frames, debug]);

  if (!enabled) return null;
  if (status === 'error') {
    return (
      <div className="map3d-status error" role="alert" data-testid="mode-3d-error">
        Không mở được cảnh 3D: {errorMsg}
      </div>
    );
  }
  if (status === 'loading') {
    return <div className="map3d-status" role="status" data-testid="mode-3d-status">Đang dựng cảnh 3D…</div>;
  }
  return <CameraPresets map={map} />;
}
