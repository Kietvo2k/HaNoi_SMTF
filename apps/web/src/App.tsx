import { PCU } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useState } from 'react';
import { basemap, network } from './data/hoan-kiem.ts';
import { NetworkMap } from './map/NetworkMap.tsx';
import { networkStats, type EdgeProps } from './map/network-geojson.ts';
import { installDebugHook } from './sim/debug-hook.ts';
import { RoutingControls } from './sim/RoutingControls.tsx';
import { RoutingLayer } from './sim/RoutingLayer.tsx';
import { SimControls } from './sim/SimControls.tsx';
import { useSimStore } from './sim/store.ts';
import { useSim } from './sim/useSim.ts';
import { VehicleLayer } from './sim/VehicleLayer.tsx';

const vi = new Intl.NumberFormat('vi-VN');
const stats = networkStats(network);

export function App() {
  const [edge, setEdge] = useState<EdgeProps | null>(null);
  const onSelectEdge = useCallback((e: EdgeProps) => setEdge(e), []);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const sim = useSim();
  const origin = useSimStore((s) => s.scenario?.origin ?? null);
  useEffect(() => installDebugHook(sim.send, sim.crashWorker), [sim.send, sim.crashWorker]);
  return (
    <div className="app">
      <header><h1>SMTF Hà Nội — Trung tâm mô phỏng</h1></header>
      <div className="body">
        <div className="map-wrap">
          <NetworkMap network={network} basemap={basemap} onSelectEdge={onSelectEdge} onMapReady={setMap} />
          <RoutingLayer map={map} origin={origin} network={network} />
          <VehicleLayer map={map} frames={sim.frames} origin={origin} />
        </div>
        <aside>
          <h2>Mô phỏng</h2>
          <SimControls send={sim.send} restart={sim.restart} />
          <RoutingControls send={sim.send} />
          <h2>Mạng đường khu Hồ Gươm</h2>
          <dl>
            <dt>Nút giao</dt><dd data-testid="stat-nodes">{vi.format(stats.interiorNodes)}</dd>
            <dt>Nút có đèn</dt><dd data-testid="stat-signals">{stats.signals}</dd>
            <dt>Cạnh có hướng</dt><dd data-testid="stat-edges">{vi.format(stats.edges)}</dd>
            <dt>Tổng chiều dài</dt><dd data-testid="stat-length">{vi.format(stats.lengthKm)} km</dd>
          </dl>
          <h2>Đoạn đang chọn</h2>
          {edge ? (
            <dl>
              <dt>Tên</dt><dd>{edge.name || '(không tên)'}</dd>
              <dt>Cấp đường</dt><dd>{edge.highway}</dd>
              <dt>Số làn</dt><dd>{edge.lanes}</dd>
              <dt>Tốc độ</dt><dd>{edge.speedKmh} km/h</dd>
              <dt>Dài</dt><dd>{vi.format(Math.round(edge.lengthM))} m</dd>
            </dl>
          ) : <p>Bấm vào một đoạn đường để xem chi tiết.</p>}
          <p>Xe máy = {vi.format(PCU.motorbike)} PCU</p>
        </aside>
      </div>
    </div>
  );
}
