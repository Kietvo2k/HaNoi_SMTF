import type { NetworkData, SimCommand } from '@smtf/shared';
import { useCallback, useRef, useState } from 'react';
import { setEdgeClosed } from '../sim/edge-commands.ts';
import { layersStore } from '../sim/layers-store.ts';
import { routingStore } from '../sim/routing-store.ts';
import { simStore } from '../sim/store.ts';
import { sceneCommands, type SceneDef } from './scenes.ts';

type Send = (cmd: SimCommand) => Promise<void>;
export interface Situation { scene: SceneDef | null; ready: boolean; start(scene: SceneDef): void; exit(): void; leave(): void }

const NORMAL: readonly SimCommand[] = [
  { type: 'setGuidanceShare', share: 0.3 }, { type: 'setAntiHerding', enabled: true }, { type: 'setGating', enabled: true },
];

/** Chạy một tình huống giả định và trả mọi thứ về như cũ khi thoát. Bấm tình huống khác giữa chừng thì lượt sau thắng. */
export function useSituation(send: Send, network: NetworkData, debug: boolean): Situation {
  const [scene, setScene] = useState<SceneDef | null>(null);
  const [ready, setReady] = useState(false);
  const turn = useRef(0);

  const run = useCallback(async (cmds: readonly SimCommand[]): Promise<boolean> => {
    const mine = ++turn.current;
    try {
      for (const cmd of cmds) {
        if (cmd.type === 'closeEdge') await setEdgeClosed(send, cmd.edgeId, true);
        else await send(cmd);
        if (mine !== turn.current) return false;
      }
    } catch (e) {
      if (mine === turn.current) simStore.getState().fail(e);
    }
    return mine === turn.current;
  }, [send]);

  const clearLayers = useCallback((next: SceneDef | null): void => {
    layersStore.getState().reset();
    if (next?.layers.gating) layersStore.getState().setLayer('gating', true);
    routingStore.getState().setLayer('showAstar', next?.layers.astar === true);
    routingStore.getState().setLayer('showCandidates', next?.layers.candidates === true);
  }, []);

  const start = useCallback((next: SceneDef): void => {
    setScene(next);
    setReady(false);
    clearLayers(next);
    void run(sceneCommands(next, network, debug ? 10 : 1)).then((done) => { if (done) setReady(true); });
  }, [run, network, debug, clearLayers]);

  // Người dùng tự chọn giờ khác: dòng thời gian lo việc nạp lại, ở đây chỉ gỡ thiết lập riêng của tình huống.
  const leave = useCallback((): void => {
    if (!scene) return;
    setScene(null);
    clearLayers(null);
    void run(NORMAL);
  }, [scene, run, clearLayers]);

  const exit = useCallback((): void => {
    setScene(null);
    clearLayers(null);
    void run(debug ? [{ type: 'pause' }] : [
      { type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 1 }, ...NORMAL,
      { type: 'setSignalMode', mode: 'max-pressure' }, { type: 'setSpeed', speed: 1 }, { type: 'play' },
    ]);
  }, [run, debug, clearLayers]);

  return { scene, ready, start, exit, leave };
}
