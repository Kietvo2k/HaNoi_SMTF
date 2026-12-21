import { PCU } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { CompareView } from './compare/CompareView.tsx';
import { basemap, network } from './data/hoan-kiem.ts';
import { NetworkMap } from './map/NetworkMap.tsx';
import { Scene3D } from './map3d/Scene3D.tsx';
import { EmergencyPanel } from './sim/EmergencyPanel.tsx';
import { GatingLayer } from './sim/GatingLayer.tsx';
import { HeatLayer } from './sim/HeatLayer.tsx';
import { InfoTabs, type InfoTab } from './sim/InfoTabs.tsx';
import { layersStore, useLayers } from './sim/layers-store.ts';
import { networkStats, type EdgeProps } from './map/network-geojson.ts';
import { installDebugHook } from './sim/debug-hook.ts';
import { useClosedEdges } from './sim/closed-store.ts';
import { setEdgeClosed } from './sim/edge-commands.ts';
import { MapInteractions } from './sim/MapInteractions.tsx';
import { MapOverlays } from './sim/MapOverlays.tsx';
import { RoutingControls } from './sim/RoutingControls.tsx';
import { RoutingLayer } from './sim/RoutingLayer.tsx';
import { SelectedVehiclePanel } from './sim/SelectedVehiclePanel.tsx';
import type { SelectedVehicle } from './sim/vehicle-pick.ts';
import { SignalLayer } from './sim/SignalLayer.tsx';
import { SignalPanel } from './sim/SignalPanel.tsx';
import { SimControls } from './sim/SimControls.tsx';
import { Timeline } from './sim/Timeline.tsx';
import { TopBar } from './sim/TopBar.tsx';
import { routingStore } from './sim/routing-store.ts';
import { simStore, useSimStore } from './sim/store.ts';
import { useSim } from './sim/useSim.ts';
import { VehicleLayer } from './sim/VehicleLayer.tsx';
import { ViolationLayer } from './sim/ViolationLayer.tsx';
import { PresentationBar } from './present/PresentationBar.tsx';
import { SCENES, sceneCommands, type SceneDef } from './present/scenes.ts';

const vi = new Intl.NumberFormat('vi-VN');
const stats = networkStats(network);

// M8: cảnh thành phố 3D mới bật bằng ?city3d=1. CHƯA là mặc định: e2e m7-3d (3.000 xe ≥ 20 FPS) chưa đạt ổn định trên cảnh mới
// (số đo thật ghi trong plan M8), nên "Chế độ 3D" mặc định vẫn là cảnh bản đồ nghiêng M7.
const CITY3D = new URLSearchParams(window.location.search).has('city3d');
const NO_IDS: readonly number[] = [];
const City3D = lazy(() => import('./city3d/City3D.tsx').then((m) => ({ default: m.City3D })));

export function App() {
  const [edge, setEdge] = useState<EdgeProps | null>(null);
  const onSelectEdge = useCallback((e: EdgeProps) => setEdge(e), []);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [compare, setCompare] = useState(false);
  const [mode3d, setMode3d] = useState(false);
  const [selectedCtrl, setSelectedCtrl] = useState<string | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<SelectedVehicle | null>(null);
  const onSelectVehicle = useCallback((v: SelectedVehicle | null) => setSelectedVehicle(v), []);
  const [infoTab, setInfoTab] = useState<InfoTab>('kpi');
  const [presenting, setPresenting] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const sim = useSim();
  const origin = useSimStore((s) => s.scenario?.origin ?? null);
  const scenarioId = useSimStore((s) => s.scenario?.id ?? '');
  const hasScenario = useSimStore((s) => s.scenario !== null);
  const scenarioKey = useSimStore((s) => (s.scenario ? `${s.scenario.id}:${s.scenario.seed}` : ''));
  const edgeClosed = useClosedEdges((s) => (edge ? s.closed[edge.id] === true : false));
  useEffect(() => { setSelectedVehicle(null); }, [scenarioKey]);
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

  const applyScene = useCallback(async (scene: SceneDef): Promise<void> => {
    setSceneReady(false);
    setInfoTab(scene.focusTab);
    layersStore.getState().reset();
    if (scene.layers.gating) layersStore.getState().setLayer('gating', true);
    routingStore.getState().setLayer('showAstar', scene.layers.astar === true);
    routingStore.getState().setLayer('showCandidates', scene.layers.candidates === true);
    try {
      for (const cmd of sceneCommands(scene, network)) {
        if (cmd.type === 'closeEdge') await setEdgeClosed(sim.send, cmd.edgeId, true);
        else if (cmd.type === 'openEdge') await setEdgeClosed(sim.send, cmd.edgeId, false);
        else await sim.send(cmd);
      }
    } catch (e) {
      simStore.getState().fail(e);
    } finally {
      setSceneReady(true);
    }
  }, [sim.send]);

  useEffect(() => {
    if (!presenting) return;
    void applyScene(SCENES[sceneIndex] ?? SCENES[0]!);
  }, [presenting, sceneIndex, applyScene]);

  // Cảnh thuyết trình có tab trọng tâm: cuộn bảng bên để tab đó nằm trong khung nhìn.
  useEffect(() => {
    if (!presenting) return;
    const tab = SCENES[sceneIndex]?.focusTab;
    if (!tab) return;
    const id = requestAnimationFrame(() => {
      document.getElementById(`tab-${tab}`)?.scrollIntoView({ block: 'start', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(id);
  }, [presenting, sceneIndex]);

  const startPresentation = (): void => {
    setSceneReady(false);
    setCompare(false);
    setSceneIndex(0);
    setPresenting(true);
  };
  const exitPresentation = (): void => {
    setPresenting(false);
    setSceneReady(false);
    void sim.send({ type: 'pause' }).catch(() => {});
  };
  const nextScene = (): void => {
    setSceneReady(false);
    setSceneIndex((i) => (i + 1) % SCENES.length);
  };
  const currentScene = SCENES[sceneIndex] ?? SCENES[0]!;

  return (
    <div className="app">
      <header>
        <div className="header-main">
          <h1>SMTF Hà Nội — Trung tâm mô phỏng</h1>
          <div className="header-actions">
            <button
              type="button" data-testid="present-toggle" aria-pressed={presenting}
              onClick={() => (presenting ? exitPresentation() : startPresentation())}
            >
              {presenting ? 'Thoát thuyết trình' : 'Thuyết trình'}
            </button>
            <button
              type="button" data-testid="compare-toggle" aria-pressed={compare}
              onClick={() => { if (!compare) setPresenting(false); setCompare((c) => !c); }}
            >
              So sánh
            </button>
            <button
              type="button" data-testid="toggle-3d" aria-pressed={mode3d}
              onClick={() => { if (!mode3d) setCompare(false); setMode3d(!mode3d); }}
            >
              Chế độ 3D
            </button>
          </div>
        </div>
        {!compare && <TopBar send={sim.send} />}
      </header>
      {compare ? (
        <div className="compare-wrap">
          <CompareView network={network} basemap={basemap} />
        </div>
      ) : (
        <div
          className={`workspace${presenting ? ' has-present' : ''}`}
          data-scene-id={presenting ? currentScene.id : ''}
          data-scene-ready={presenting ? String(sceneReady) : ''}
        >
        {presenting && (
          <PresentationBar
            scene={currentScene} index={sceneIndex} total={SCENES.length}
            onNext={nextScene} onExit={exitPresentation}
          />
        )}
        <div className="body">
          <div className="map-wrap">
            <NetworkMap network={network} basemap={basemap} scenarioId={scenarioId} hidePedestrianLegend={mode3d} onSelectEdge={onSelectEdge} onMapReady={setMap} />
            {!mode3d && <HeatLayer map={map} frames={sim.frames} origin={origin} network={network} visible={showHeat} />}
            <RoutingLayer map={map} origin={origin} network={network} />
            {showVehicles && !mode3d && <VehicleLayer map={map} frames={sim.frames} origin={origin} />}
            {!mode3d && <SignalLayer map={map} nodes={network.nodes} signals={signals} selectedId={selectedCtrl} onSelect={setSelectedCtrl} />}
            {showGating && <GatingLayer map={map} network={network} mfd={mfd} />}
            {showViolations && <ViolationLayer map={map} network={network} />}
            <MapOverlays map={map} network={network} highlightEdgeId={selectedVehicle?.edgeId ?? null} />
            <MapInteractions
              map={map} frames={sim.frames} origin={origin} network={network} send={sim.send}
              onSelectEdge={onSelectEdge} onSelectVehicle={onSelectVehicle}
            />
            {!CITY3D ? (
              <Scene3D
                enabled={mode3d} map={map} network={network} basemap={basemap} frames={sim.frames}
                signals={signals} showVehicles={showVehicles} showHeat={showHeat}
              />
            ) : (
              mode3d && (
                <Suspense fallback={null}>
                  <City3D
                    enabled network={network} frames={sim.frames} signals={signals}
                    emergencyIds={emergency?.activeIds ?? NO_IDS} showVehicles={showVehicles}
                  />
                </Suspense>
              )
            )}
          </div>
          <aside>
            <h2>Mô phỏng</h2>
            <SimControls restart={sim.restart} />
            <EmergencyPanel network={network} emergency={emergency} send={sim.send} />
            <RoutingControls send={sim.send} />
            <SignalPanel
              send={sim.send} signals={signals} selectedId={selectedCtrl} onSelect={setSelectedCtrl} simTimeS={simTimeS}
            />
            <InfoTabs
              network={network} mfd={mfd} decisions={decisions} violations={violations} explainMeta={explainMeta}
              tab={infoTab} onTabChange={setInfoTab}
            />
            <SelectedVehiclePanel vehicle={selectedVehicle} onClear={() => setSelectedVehicle(null)} />
            <h2>Mạng đường khu Hồ Gươm</h2>
            <dl>
              <dt>Nút giao</dt><dd data-testid="stat-nodes">{vi.format(stats.interiorNodes)}</dd>
              <dt>Nút có đèn</dt><dd data-testid="stat-signals">{stats.signals}</dd>
              <dt>Cạnh có hướng</dt><dd data-testid="stat-edges">{vi.format(stats.edges)}</dd>
              <dt>Tổng chiều dài</dt><dd data-testid="stat-length">{vi.format(stats.lengthKm)} km</dd>
            </dl>
            <h2>Đoạn đang chọn</h2>
            {edge ? (
              <>
                <dl>
                  <dt>Tên</dt><dd data-testid="selected-edge-name">{edge.name || '(không tên)'}</dd>
                  <dt>Cấp đường</dt><dd>{edge.highway}</dd>
                  <dt>Số làn</dt><dd>{edge.lanes}</dd>
                  <dt>Tốc độ</dt><dd>{edge.speedKmh} km/h</dd>
                  <dt>Dài</dt><dd>{vi.format(Math.round(edge.lengthM))} m</dd>
                  <dt>Trạng thái</dt><dd data-testid="selected-edge-state">{edgeClosed ? 'Đang chặn' : 'Đang mở'}</dd>
                </dl>
                <button
                  type="button" data-testid="edge-toggle-panel" disabled={!hasScenario}
                  onClick={() => { void setEdgeClosed(sim.send, edge.id, !edgeClosed).catch(() => {}); }}
                >
                  {edgeClosed ? 'Mở đường' : 'Chặn đường'}
                </button>
              </>
            ) : <p>Bấm vào một đoạn đường để xem chi tiết; chuột phải để chặn hoặc mở đường.</p>}
            <p>Xe máy = {vi.format(PCU.motorbike)} PCU</p>
          </aside>
        </div>
        <Timeline />
        </div>
      )}
    </div>
  );
}
