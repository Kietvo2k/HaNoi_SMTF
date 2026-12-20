import { PCU } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useState } from 'react';
import { CompareView } from './compare/CompareView.tsx';
import { basemap, network } from './data/hoan-kiem.ts';
import { NetworkMap } from './map/NetworkMap.tsx';
import { EmergencyPanel } from './sim/EmergencyPanel.tsx';
import { GatingLayer } from './sim/GatingLayer.tsx';
import { HeatLayer } from './sim/HeatLayer.tsx';
import { InfoTabs } from './sim/InfoTabs.tsx';
import { useLayers } from './sim/layers-store.ts';
import { networkStats, type EdgeProps } from './map/network-geojson.ts';
import { installDebugHook } from './sim/debug-hook.ts';
import { RoutingControls } from './sim/RoutingControls.tsx';
import { RoutingLayer } from './sim/RoutingLayer.tsx';
import { SignalLayer } from './sim/SignalLayer.tsx';
import { SignalPanel } from './sim/SignalPanel.tsx';
import { SimControls } from './sim/SimControls.tsx';
import { useSimStore } from './sim/store.ts';
import { useSim } from './sim/useSim.ts';
import { VehicleLayer } from './sim/VehicleLayer.tsx';
import { ViolationLayer } from './sim/ViolationLayer.tsx';

const vi = new Intl.NumberFormat('vi-VN');
const stats = networkStats(network);

export function App() {
  const [edge, setEdge] = useState<EdgeProps | null>(null);
  const onSelectEdge = useCallback((e: EdgeProps) => setEdge(e), []);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [compare, setCompare] = useState(false);
  const [selectedCtrl, setSelectedCtrl] = useState<string | null>(null);
  const sim = useSim();
  const origin = useSimStore((s) => s.scenario?.origin ?? null);
  const signals = useSimStore((s) => s.signals);
  const simTimeS = useSimStore((s) => s.stats?.simTimeS ?? 0);
  const mfd = useSimStore((s) => s.mfd);
  const decisions = useSimStore((s) => s.decisions);
  const violations = useSimStore((s) => s.violations);
  const explainMeta = useSimStore((s) => s.explainMeta);
  const emergency = useSimStore((s) => s.emergency);
  const showVehicles = useLayers((s) => s.vehicles);
  const showHeat = useLayers((s) => s.heat);
  const showGating = useLayers((s) => s.gating);
  const showViolations = useLayers((s) => s.violations);
  useEffect(() => installDebugHook(sim.send, sim.crashWorker), [sim.send, sim.crashWorker]);
  return (
    <div className="app">
      <header>
        <h1>SMTF Hà Nội — Trung tâm mô phỏng</h1>
        <button type="button" data-testid="compare-toggle" aria-pressed={compare} onClick={() => setCompare((c) => !c)}>
          So sánh
        </button>
      </header>
      {compare ? (
        <div className="compare-wrap">
          <CompareView network={network} basemap={basemap} />
        </div>
      ) : (
        <div className="body">
          <div className="map-wrap">
            <NetworkMap network={network} basemap={basemap} onSelectEdge={onSelectEdge} onMapReady={setMap} />
            <HeatLayer map={map} frames={sim.frames} origin={origin} network={network} visible={showHeat} />
            <RoutingLayer map={map} origin={origin} network={network} />
            {showVehicles && <VehicleLayer map={map} frames={sim.frames} origin={origin} />}
            <SignalLayer map={map} nodes={network.nodes} signals={signals} selectedId={selectedCtrl} onSelect={setSelectedCtrl} />
            {showGating && <GatingLayer map={map} network={network} mfd={mfd} />}
            {showViolations && <ViolationLayer map={map} network={network} />}
          </div>
          <aside>
            <h2>Mô phỏng</h2>
            <SimControls send={sim.send} restart={sim.restart} />
            <EmergencyPanel network={network} emergency={emergency} send={sim.send} />
            <RoutingControls send={sim.send} />
            <SignalPanel
              send={sim.send} signals={signals} selectedId={selectedCtrl} onSelect={setSelectedCtrl} simTimeS={simTimeS}
            />
            <InfoTabs network={network} mfd={mfd} decisions={decisions} violations={violations} explainMeta={explainMeta} />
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
      )}
    </div>
  );
}
