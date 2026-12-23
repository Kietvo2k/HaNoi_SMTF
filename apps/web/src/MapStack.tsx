import { localToLonLat, lonLatToLocal, type NetworkData, type SimCommand } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { basemap } from './data/hoan-kiem.ts';
import type { Junction } from './junction/model.ts';
import { NetworkMap } from './map/NetworkMap.tsx';
import type { EdgeProps } from './map/network-geojson.ts';
import { mapFromOrbit, orbitFromMap, type OrbitView } from './map/view-sync.ts';
import { Scene3D } from './map3d/Scene3D.tsx';
import { GatingLayer } from './sim/GatingLayer.tsx';
import { HeatLayer } from './sim/HeatLayer.tsx';
import { useLayers } from './sim/layers-store.ts';
import { MapLayers } from './sim/MapLayers.tsx';
import { MapInteractions } from './sim/MapInteractions.tsx';
import { MapOverlays } from './sim/MapOverlays.tsx';
import { RoutingLayer } from './sim/RoutingLayer.tsx';
import { SignalLayer } from './sim/SignalLayer.tsx';
import { useSimStore } from './sim/store.ts';
import type { SimHandle } from './sim/useSim.ts';
import type { SelectedVehicle } from './sim/vehicle-pick.ts';
import { VehicleTracker } from './sim/VehicleTracker.tsx';
import { VehicleLayer } from './sim/VehicleLayer.tsx';
import { ViolationLayer } from './sim/ViolationLayer.tsx';

// Bản đồ và mọi lớp phủ. Chế độ 3D mặc định là cảnh thành phố M8; cảnh bản đồ nghiêng M7 giữ ở ?map3d=old.
const CITY3D = new URLSearchParams(window.location.search).get('map3d') !== 'old';
const NO_IDS: readonly number[] = [];
const PICK_3D_M = 30;
const SCENE_ZOOM = 16;
const City3D = lazy(() => import('./city3d/City3D.tsx').then((m) => ({ default: m.City3D })));

interface Props {
  network: NetworkData; sim: SimHandle; mode3d: boolean; showEdgeId: string | null; junctions: readonly Junction[]; junctionId: string | null;
  onJunction(id: string): void; vehicle: SelectedVehicle | null;
  onSelectEdge(e: EdgeProps): void; onSelectVehicle(v: SelectedVehicle | null): void;
}

export function MapStack({ network, sim, mode3d, showEdgeId, junctions, junctionId, onJunction, vehicle, onSelectEdge, onSelectVehicle }: Props) {
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const origin = useSimStore((s) => s.scenario?.origin ?? null);
  const scenarioId = useSimStore((s) => s.scenario?.id ?? '');
  const signals = useSimStore((s) => s.signals);
  const mfd = useSimStore((s) => s.mfd);
  const emergencyIds = useSimStore((s) => s.emergency?.activeIds ?? NO_IDS);
  const vehicles = useLayers((s) => s.vehicles);
  const heat = useLayers((s) => s.heat);
  const gating = useLayers((s) => s.gating);
  const violations = useLayers((s) => s.violations);
  const send: (cmd: SimCommand) => Promise<void> = sim.send;
  const city = mode3d && CITY3D;
  const focus = junctions.find((j) => j.id === junctionId) ?? null;

  // 2D và 3D cùng một góc nhìn: vào 3D thì lấy tâm, mức phóng, hướng xoay của bản đồ; về 2D thì trả lại đúng chỗ đang xem.
  const view = useRef<OrbitView | null>(null);
  const wasCity = useRef(false);
  const bbox = network.bbox;
  if (city && !wasCity.current && map) {
    const c = map.getCenter();
    const prev = view.current; // giữ góc nghiêng và hướng xoay của lần xem 3D trước
    view.current = orbitFromMap(
      { lon: c.lng, lat: c.lat, zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() },
      map.getContainer().clientHeight, (lon, lat) => lonLatToLocal([bbox[0], bbox[1]], lon, lat),
    );
    if (prev) view.current = { ...view.current, polar: prev.polar, azimuth: prev.azimuth };
  }
  useEffect(() => {
    if (wasCity.current && !city && map && view.current) {
      const v = mapFromOrbit(view.current, map.getContainer().clientHeight, (x, y) => localToLonLat([bbox[0], bbox[1]], x, y));
      map.jumpTo({ center: [v.lon, v.lat], zoom: v.zoom });
    }
    wasCity.current = city;
  }, [city, map, bbox]);

  // Tình huống xảy ra ở đâu thì đưa bản đồ tới đó.
  useEffect(() => {
    const e = network.edges.find((x) => x.id === showEdgeId);
    if (map && e) map.easeTo({ center: e.coords[Math.floor(e.coords.length / 2)]!, zoom: SCENE_ZOOM, duration: 900 });
  }, [map, network, showEdgeId]);

  useEffect(() => {
    if (!map || !mode3d || CITY3D) return;
    map.dragRotate.enable(); // chỉ cảnh 3D cũ (?map3d=old) mới xoay chính bản đồ
    return () => { map.dragRotate.disable(); };
  }, [map, mode3d]);

  const pickGround = useCallback((x: number, y: number): void => {
    let best: Junction | null = null;
    let d = PICK_3D_M;
    for (const j of junctions) {
      const q = Math.hypot(j.x - x, j.y - y);
      if (q < d) { d = q; best = j; }
    }
    if (best) onJunction(best.id);
  }, [junctions, onJunction]);

  return (
    <div className="map-wrap">
      <NetworkMap network={network} basemap={basemap} scenarioId={scenarioId} hidePedestrianLegend={mode3d} onSelectEdge={onSelectEdge} onMapReady={setMap} />
      {!mode3d && <HeatLayer map={map} frames={sim.frames} origin={origin} network={network} visible={heat} />}
      <RoutingLayer map={map} origin={origin} network={network} />
      {vehicles && !mode3d && <VehicleLayer map={map} frames={sim.frames} origin={origin} />}
      {!mode3d && (
        <SignalLayer
          map={map} network={network} origin={origin} junctions={junctions} signals={signals}
          selectedId={junctionId} onSelect={onJunction}
        />
      )}
      {gating && !city && <GatingLayer map={map} network={network} mfd={mfd} />}
      {violations && !city && <ViolationLayer map={map} network={network} />}
      <MapOverlays map={map} network={network} highlightEdgeId={vehicle?.edgeId ?? null} />
      {vehicle && (
        <VehicleTracker
          map={map} frames={sim.frames} origin={origin} network={network} visible={!mode3d}
          vehicle={vehicle} onChange={onSelectVehicle}
        />
      )}
      <MapInteractions
        map={map} frames={sim.frames} origin={origin} network={network} send={send} junctions={junctions}
        onSelectEdge={onSelectEdge} onSelectVehicle={onSelectVehicle} onJunction={onJunction}
      />
      {!city && <MapLayers />}
      {!CITY3D && (
        <Scene3D
          enabled={mode3d} map={map} network={network} basemap={basemap} frames={sim.frames}
          signals={signals} showVehicles={vehicles} showHeat={heat}
        />
      )}
      {city && (
        <Suspense fallback={<div className="city3d-wait" role="status">Đang mở cảnh 3D…</div>}>
          <City3D
            enabled network={network} frames={sim.frames} signals={signals} emergencyIds={emergencyIds} showVehicles={vehicles}
            view={view} scenarioId={scenarioId} focus={focus} onPickGround={pickGround}
          />
        </Suspense>
      )}
    </div>
  );
}
