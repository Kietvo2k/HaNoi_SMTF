import { SNAPSHOT_STRIDE, type NetworkData, type Origin } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { displayedVehicles, roadMap } from './display.ts';
import type { FramePair } from './frames.ts';
import { makeProjector, toScreen } from './projector.ts';
import type { SelectedVehicle } from './vehicle-pick.ts';

// Theo dõi một xe: vòng khoanh bám theo xe, bản đồ tự trượt khi xe ra gần mép, bảng bên phải cập nhật tốc độ và phố đang đi.
const TRACK_ZOOM = 17;
const MARGIN = 0.25;       // xe ra khỏi nửa giữa khung nhìn thì trượt bản đồ
const PANEL_MS = 400;
const GONE_MS = 3000;

interface Props {
  map: MapLibreMap | null; frames: FramePair; origin: Origin | null; network: NetworkData; visible: boolean;
  vehicle: SelectedVehicle; onChange(v: SelectedVehicle | null): void;
}

export function VehicleTracker({ map, frames, origin, network, visible, vehicle, onChange }: Props) {
  const ring = useRef<HTMLDivElement>(null);
  const live = useRef(vehicle);
  live.current = vehicle;
  const id = vehicle.id;

  useEffect(() => {
    if (!map || !origin) return;
    let raf = 0;
    let following = true;
    let zoomIn = live.current.zoomIn === true;
    let seenAt = performance.now();
    let panelAt = 0;
    const release = (): void => { following = false; }; // người dùng tự kéo thì thôi trượt, vòng khoanh vẫn bám xe
    map.on('dragstart', release);
    const step = (now: number): void => {
      raf = requestAnimationFrame(step);
      const el = ring.current;
      const { buf, count } = displayedVehicles(frames, now);
      let o = -1;
      for (let k = 0; k < count && o < 0; k++) if (buf[k * SNAPSHOT_STRIDE] === id) o = k * SNAPSHOT_STRIDE;
      if (o < 0) {
        if (el) el.hidden = true;
        if (now - seenAt > GONE_MS) onChange(null); // xe đã tới nơi
        return;
      }
      seenAt = now;
      const x = buf[o + 1]!;
      const y = buf[o + 2]!;
      const [sx, sy] = toScreen(makeProjector(origin, (ll) => map.project(ll)), x, y);
      if (el) {
        el.hidden = !visible;
        el.style.transform = `translate(${sx}px, ${sy}px)`;
      }
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      const away = sx < w * MARGIN || sx > w * (1 - MARGIN) || sy < h * MARGIN || sy > h * (1 - MARGIN);
      if (visible && following && !map.isMoving() && (away || zoomIn)) {
        map.easeTo({ center: map.unproject([sx, sy]), zoom: zoomIn ? Math.max(map.getZoom(), TRACK_ZOOM) : map.getZoom(), duration: 700 });
        zoomIn = false;
      }
      if (now - panelAt < PANEL_MS) return;
      panelAt = now;
      const edgeId = roadMap().locate(x, y, buf[o + 3]!)?.edge.id ?? live.current.edgeId;
      const name = network.edges.find((e) => e.id === edgeId)?.name;
      onChange({ ...live.current, speedMs: buf[o + 5]!, edgeId, roadName: name || live.current.roadName });
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      map.off('dragstart', release);
    };
  }, [map, frames, origin, network, visible, id, onChange]);

  return <div ref={ring} className="track-ring" data-testid="track-ring" hidden><span>#{id}</span></div>;
}
