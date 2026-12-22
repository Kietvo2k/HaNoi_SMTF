import { localToLonLat, SNAPSHOT_STRIDE, type NetworkData, type Origin, type SimCommand } from '@smtf/shared';
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';
import { useClosedEdges } from './closed-store.ts';
import { setEdgeClosed } from './edge-commands.ts';
import { displayedFrame } from './display.ts';
import type { FramePair } from './frames.ts';
import { buildHeatIndex } from './heat.ts';
import type { Junction } from '../junction/model.ts';
import type { EdgeProps } from '../map/network-geojson.ts';
import { makeProjector, toScreen } from './projector.ts';
import { describeVehicle, pickVehicle, type SelectedVehicle } from './vehicle-pick.ts';

// Tương tác trên bản đồ (spec mục 6): bấm xe để xem đường, chuột phải vào cạnh để chặn/mở đường.
type Props = {
  map: MapLibreMap | null;
  frames: FramePair;
  origin: Origin | null;
  network: NetworkData;
  send: (cmd: SimCommand) => Promise<void>;
  junctions: readonly Junction[];
  onJunction: (id: string) => void;
  onSelectEdge: (edge: EdgeProps) => void;
  onSelectVehicle: (vehicle: SelectedVehicle | null) => void;
};

const JUNCTION_PX = 14;
const DRAG_PX = 5;

type Menu = { x: number; y: number; edge: EdgeProps };

export function MapInteractions({ map, frames, origin, network, send, junctions, onJunction, onSelectEdge, onSelectVehicle }: Props) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const index = useMemo(() => (origin ? buildHeatIndex(network, origin) : null), [network, origin]);
  const edgeClosed = useClosedEdges((s) => (menu ? s.closed[menu.edge.id] === true : false));

  useEffect(() => {
    if (!map) return;
    const onClick = (ev: MapMouseEvent): void => {
      setMenu(null);
      if (!origin || !index) { onSelectVehicle(null); return; }
      const p = pickVehicle(displayedFrame(frames, performance.now()), (ll) => map.project(ll), origin, ev.point.x, ev.point.y, 10);
      const proj = makeProjector(origin, (ll) => map.project(ll));
      let near: Junction | null = null;
      let best = JUNCTION_PX;
      for (const j of junctions) {
        const [x, y] = toScreen(proj, j.x, j.y);
        const d = Math.hypot(x - ev.point.x, y - ev.point.y);
        if (d < best) { best = d; near = j; }
      }
      if (near && (!p || best < p.distPx)) {
        onSelectVehicle(null);
        onJunction(near.id);
        return;
      }
      onSelectVehicle(p ? describeVehicle(network, index, p) : null);
    };
    let rightDown = { x: 0, y: 0 };
    const onDown = (ev: MapMouseEvent): void => { if (ev.originalEvent.button === 2) rightDown = ev.point; };
    const onContext = (ev: MapMouseEvent): void => {
      ev.preventDefault();
      if (Math.hypot(ev.point.x - rightDown.x, ev.point.y - rightDown.y) > DRAG_PX) return; // kéo chuột phải, không phải bấm
      const feats = map.queryRenderedFeatures(ev.point, { layers: ['duong'] });
      const f = feats[0];
      if (!f) { setMenu(null); return; }
      const edge = f.properties as unknown as EdgeProps;
      onSelectEdge(edge);
      setMenu({ x: ev.point.x, y: ev.point.y, edge });
    };
    map.on('click', onClick);
    map.on('mousedown', onDown);
    map.on('contextmenu', onContext);
    return () => {
      map.off('click', onClick);
      map.off('mousedown', onDown);
      map.off('contextmenu', onContext);
    };
  }, [map, origin, index, frames, network, junctions, onJunction, onSelectEdge, onSelectVehicle]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!map || !new URLSearchParams(window.location.search).has('debug')) return;
    window.__smtfMap = {
      edgePoint: (edgeId) => {
        const e = network.edges.find((x) => x.id === edgeId);
        if (!e || e.coords.length === 0) return null;
        const p = map.project(e.coords[Math.floor(e.coords.length / 2)]!);
        return { x: p.x, y: p.y };
      },
      firstVehicle: () => {
        const f = displayedFrame(frames, performance.now());
        if (!f || !origin || f.count === 0) return null;
        const proj = makeProjector(origin, (ll) => map.project(ll));
        const [x, y] = toScreen(proj, f.buf[1]!, f.buf[2]!);
        return { x, y, id: f.buf[0]! };
      },
      maxRoadOffsetPx: () => {
        const f = displayedFrame(frames, performance.now());
        if (!f || !origin) return { px: Infinity, vehicles: 0, tilt: map.getPitch(), bearing: map.getBearing() };
        const proj = makeProjector(origin, (ll) => map.project(ll));
        const { width, height } = map.getContainer().getBoundingClientRect();
        let px = 0;
        for (let k = 0; k < f.count; k++) {
          const [x, y] = [f.buf[k * SNAPSHOT_STRIDE + 1]!, f.buf[k * SNAPSHOT_STRIDE + 2]!];
          const want = map.project(localToLonLat(origin, x, y));
          if (want.x < 0 || want.y < 0 || want.x > width || want.y > height) continue;
          const got = toScreen(proj, x, y);
          px = Math.max(px, Math.hypot(got[0] - want.x, got[1] - want.y));
        }
        return { px, vehicles: f.count, tilt: map.getPitch(), bearing: map.getBearing() };
      },
    };
    return () => { delete window.__smtfMap; };
  }, [map, frames, origin, network]);

  if (!menu) return null;
  const toggle = (): void => {
    void setEdgeClosed(send, menu.edge.id, !edgeClosed).catch(() => {});
    setMenu(null);
  };
  return (
    <div className="edge-menu" data-testid="edge-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
      <div className="edge-menu-title">{menu.edge.name || 'Đường chưa có tên'}</div>
      <button type="button" role="menuitem" data-testid="edge-toggle" onClick={toggle}>
        {edgeClosed ? 'Mở đường' : 'Chặn đường'}
      </button>
    </div>
  );
}
