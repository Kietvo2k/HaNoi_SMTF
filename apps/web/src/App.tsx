import { lonLatToLocal, type SimCommand } from '@smtf/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CompareView } from './compare/CompareView.tsx';
import { basemap, network } from './data/hoan-kiem.ts';
import { buildJunctions } from './junction/model.ts';
import { MapStack } from './MapStack.tsx';
import type { EdgeProps } from './map/network-geojson.ts';
import { PresentationBar } from './present/PresentationBar.tsx';
import { SCENES, sceneCommands, type SceneDef } from './present/scenes.ts';
import { SidePanel } from './SidePanel.tsx';
import { installDebugHook } from './sim/debug-hook.ts';
import { roadMap } from './sim/display.ts';
import { setEdgeClosed } from './sim/edge-commands.ts';
import { hasDebugFlag } from './sim/format.ts';
import type { InfoTab } from './sim/InfoTabs.tsx';
import { layersStore } from './sim/layers-store.ts';
import { routingStore } from './sim/routing-store.ts';
import { SignalModePicker } from './sim/SignalModePicker.tsx';
import { simStore, useSimStore } from './sim/store.ts';
import { Timeline } from './sim/Timeline.tsx';
import { TopBar } from './sim/TopBar.tsx';
import { useSim } from './sim/useSim.ts';
import type { SelectedVehicle } from './sim/vehicle-pick.ts';

// ?debug giữ bảng điều khiển kỹ thuật (nạp, chạy, dừng, bước) cho kiểm thử; người dùng thường chỉ chọn dòng thời gian.
const DEBUG = hasDebugFlag(window.location.search);
const toLocal = (lon: number, lat: number) => lonLatToLocal([network.bbox[0], network.bbox[1]], lon, lat);

export function App() {
  const sim = useSim(!DEBUG);
  const [edge, setEdge] = useState<EdgeProps | null>(null);
  const [vehicle, setVehicle] = useState<SelectedVehicle | null>(null);
  const [junctionId, setJunctionId] = useState<string | null>(null);
  const [tab, setTab] = useState<InfoTab>('junction');
  const [compare, setCompare] = useState(false);
  const [mode3d, setMode3d] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const scenarioKey = useSimStore((s) => (s.scenario ? `${s.scenario.id}:${s.scenario.seed}` : ''));
  const controllers = useSimStore((s) => (s.signals ? s.signals.controllers.map((c) => `${c.id}=${c.nodes.join(',')}`).join(';') : ''));
  const junctions = useMemo(() => (controllers === '' ? [] : buildJunctions(network, roadMap(), toLocal, controllers.split(';').map((c) => {
    const [id, nodes] = c.split('=');
    return { id: id!, nodes: nodes!.split(',') };
  }))), [controllers]);

  useEffect(() => { setVehicle(null); }, [scenarioKey]);
  useEffect(() => { setJunctionId((id) => id ?? junctions[0]?.id ?? null); }, [junctions]);
  useEffect(() => installDebugHook(sim.send, sim.crashWorker), [sim.send, sim.crashWorker]);

  const openJunction = useCallback((id: string): void => {
    setJunctionId(id);
    setTab('junction');
  }, []);

  const applyScene = useCallback(async (scene: SceneDef): Promise<void> => {
    setSceneReady(false);
    setTab(scene.focusTab);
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

  const quiet = useCallback((cmd: SimCommand) => sim.send(cmd).catch(() => {}), [sim.send]);
  const dispatchDemo = useCallback(async () => {
    await applyScene(SCENES.find((s) => s.id === 'gating')!);
    if (!DEBUG) await quiet({ type: 'setSpeed', speed: 1 });
  }, [applyScene, quiet]);

  useEffect(() => {
    if (presenting) void applyScene(SCENES[sceneIndex] ?? SCENES[0]!);
  }, [presenting, sceneIndex, applyScene]);

  const startPresentation = (): void => {
    setSceneReady(false);
    setCompare(false);
    setSceneIndex(0);
    setPresenting(true);
  };
  const exitPresentation = (): void => {
    setPresenting(false);
    setSceneReady(false);
    void quiet(DEBUG ? { type: 'pause' } : { type: 'setSpeed', speed: 1 });
  };
  const nextScene = (): void => {
    setSceneReady(false);
    setSceneIndex((i) => (i + 1) % SCENES.length);
  };
  const scene = SCENES[sceneIndex] ?? SCENES[0]!;

  return (
    <div className="app">
      <header className="app-header">
        <h1>SMTF Hà Nội</h1>
        {!compare && <SignalModePicker send={sim.send} />}
        <div className="header-actions" role="group" aria-label="Chế độ xem">
          <button
            type="button" data-testid="toggle-3d" aria-pressed={mode3d}
            onClick={() => { if (!mode3d) setCompare(false); setMode3d(!mode3d); }}
          >
            Xem 3D
          </button>
          <button
            type="button" data-testid="compare-toggle" aria-pressed={compare}
            onClick={() => { if (!compare) setPresenting(false); setCompare((c) => !c); }}
          >
            So sánh
          </button>
          <button
            type="button" data-testid="present-toggle" aria-pressed={presenting}
            onClick={() => (presenting ? exitPresentation() : startPresentation())}
          >
            Thuyết trình
          </button>
        </div>
        {DEBUG && !compare && <TopBar send={sim.send} />}
      </header>
      {compare ? (
        <div className="compare-wrap"><CompareView network={network} basemap={basemap} autoRun={!DEBUG} /></div>
      ) : (
        <div className="workspace" data-scene-id={presenting ? scene.id : ''} data-scene-ready={presenting ? String(sceneReady) : ''}>
          {presenting && (
            <PresentationBar scene={scene} index={sceneIndex} total={SCENES.length} onNext={nextScene} onExit={exitPresentation} />
          )}
          <div className="body">
            <MapStack
              network={network} sim={sim} mode3d={mode3d} junctions={junctions} junctionId={junctionId} onJunction={openJunction}
              vehicle={vehicle} onSelectEdge={setEdge} onSelectVehicle={setVehicle}
            />
            <SidePanel
              network={network} sim={sim} junctions={junctions} junctionId={junctionId} onJunction={openJunction}
              tab={tab} onTab={setTab} onDispatchDemo={dispatchDemo}
              edge={edge} onClearEdge={() => setEdge(null)} vehicle={vehicle} onClearVehicle={() => setVehicle(null)}
            />
          </div>
          <Timeline send={sim.send} autoLoop={!DEBUG && !presenting} />
        </div>
      )}
    </div>
  );
}
