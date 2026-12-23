import { lonLatToLocal } from '@smtf/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CompareView } from './compare/CompareView.tsx';
import { basemap, network } from './data/hoan-kiem.ts';
import { buildJunctions, busiestJunction } from './junction/model.ts';
import { MapStack } from './MapStack.tsx';
import type { EdgeProps } from './map/network-geojson.ts';
import type { SceneDef } from './present/scenes.ts';
import { SituationBar } from './present/SituationBar.tsx';
import { useSituation } from './present/useSituation.ts';
import { SidePanel } from './SidePanel.tsx';
import { installDebugHook } from './sim/debug-hook.ts';
import { roadMap } from './sim/display.ts';
import { hasDebugFlag } from './sim/format.ts';
import type { InfoTab } from './sim/InfoTabs.tsx';
import { SignalModePicker } from './sim/SignalModePicker.tsx';
import { useSimStore } from './sim/store.ts';
import { Timeline } from './sim/Timeline.tsx';
import { TopBar } from './sim/TopBar.tsx';
import { useSim } from './sim/useSim.ts';
import type { SelectedVehicle } from './sim/vehicle-pick.ts';

// ?debug giữ bảng điều khiển kỹ thuật (nạp, chạy, dừng, bước) cho kiểm thử; người dùng thường chỉ chọn dòng thời gian.
const DEBUG = hasDebugFlag(window.location.search);
type View = 'map' | '3d' | 'compare';
const VIEWS: ReadonlyArray<{ id: View; label: string; testId: string }> = [
  { id: 'map', label: 'Bản đồ', testId: 'view-map' },
  { id: '3d', label: 'Thành phố 3D', testId: 'toggle-3d' },
  { id: 'compare', label: 'So sánh', testId: 'compare-toggle' },
];
const toLocal = (lon: number, lat: number) => lonLatToLocal([network.bbox[0], network.bbox[1]], lon, lat);

export function App() {
  const sim = useSim(!DEBUG);
  const [edge, setEdge] = useState<EdgeProps | null>(null);
  const [vehicle, setVehicle] = useState<SelectedVehicle | null>(null);
  const [junctionId, setJunctionId] = useState<string | null>(null);
  const [tab, setTab] = useState<InfoTab>('junction');
  const [view, setView] = useState<View>('map');
  const situation = useSituation(sim.send, network, DEBUG);
  const { scene, start, leave } = situation;
  const scenarioKey = useSimStore((s) => (s.scenario ? `${s.scenario.id}:${s.scenario.seed}` : ''));
  const controllers = useSimStore((s) => (s.signals ? s.signals.controllers.map((c) => `${c.id}=${c.nodes.join(',')}`).join(';') : ''));
  const junctions = useMemo(() => (controllers === '' ? [] : buildJunctions(network, roadMap(), toLocal, controllers.split(';').map((c) => {
    const [id, nodes] = c.split('=');
    return { id: id!, nodes: nodes!.split(',') };
  }))), [controllers]);

  useEffect(() => { setVehicle(null); }, [scenarioKey]);
  // Mở trang là thấy ngay nơi đang đông xe nhất, khỏi phải tự tìm.
  useEffect(() => {
    setJunctionId((id) => id ?? busiestJunction(junctions, roadMap(), sim.frames.curr)?.id ?? null);
  }, [junctions, sim.frames]);
  // Xe cứu thương vừa vào đường thì bản đồ bám theo nó.
  const ambulance = useSimStore((s) => s.emergency?.activeIds[0] ?? null);
  useEffect(() => {
    if (ambulance === null) return;
    setVehicle({ id: ambulance, cls: 1, clsLabel: 'xe cứu thương', speedMs: 0, edgeId: null, roadName: '', zoomIn: true });
  }, [ambulance]);
  useEffect(() => installDebugHook(sim.send, sim.crashWorker), [sim.send, sim.crashWorker]);

  const openJunction = useCallback((id: string): void => {
    setJunctionId(id);
    setTab('junction');
  }, []);

  const startScene = useCallback((next: SceneDef): void => {
    setView('map');
    setTab('situation');
    start(next);
  }, [start]);

  // Đang so sánh thì tạm dừng bản mô phỏng chính, nhường máy cho hai bản chạy song song.
  const pick = (next: View): void => {
    if (!DEBUG && (next === 'compare') !== (view === 'compare')) {
      sim.send({ type: next === 'compare' ? 'pause' : 'play' }).catch(() => {});
    }
    setView(next);
  };

  return (
    <div className="app">
      <header className="app-header">
        <h1>SMTF Hà Nội</h1>
        <nav className="segmented views" aria-label="Cách xem">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" data-testid={v.testId} aria-pressed={view === v.id} onClick={() => pick(v.id)}>{v.label}</button>
          ))}
        </nav>
        {view !== 'compare' && <SignalModePicker send={sim.send} />}
        {DEBUG && view !== 'compare' && <TopBar send={sim.send} />}
      </header>
      {view === 'compare' ? (
        <div className="compare-wrap"><CompareView network={network} basemap={basemap} autoRun={!DEBUG} /></div>
      ) : (
        <div className="workspace" data-scene-id={scene?.id ?? ''} data-scene-ready={scene ? String(situation.ready) : ''}>
          {scene && <SituationBar scene={scene} ready={situation.ready} onExit={situation.exit} />}
          <div className="body">
            <MapStack
              network={network} sim={sim} mode3d={view === '3d'} showEdgeId={scene?.closedEdgeIds[0] ?? null} junctions={junctions} junctionId={junctionId} onJunction={openJunction}
              vehicle={vehicle} onSelectEdge={setEdge} onSelectVehicle={setVehicle}
            />
            <SidePanel
              network={network} sim={sim} junctions={junctions} junctionId={junctionId} onJunction={openJunction}
              tab={tab} onTab={setTab} scene={scene} sceneReady={situation.ready} onScene={startScene}
              edge={edge} onClearEdge={() => setEdge(null)} vehicle={vehicle} onVehicle={setVehicle}
            />
          </div>
          <Timeline send={sim.send} autoLoop={!DEBUG && !scene} onPick={leave} />
        </div>
      )}
    </div>
  );
}
