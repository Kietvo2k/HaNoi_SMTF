import type { SignalMode, SimCommand } from '@smtf/shared';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { clearFrames, makeFrame, pushFrame, type FramePair } from '../sim/frames.ts';
import { createSimClient, workerPort, type SimClient } from '../sim/sim-client.ts';
import { createSimStore, type SimStoreApi } from '../sim/store.ts';

// Chế độ So sánh (spec mục 6): hai Worker mô phỏng độc lập chạy cùng kịch bản, cùng seed, hai chế độ đèn khác nhau.
export type CompareSide = 'left' | 'right';

export interface CompareWorkers {
  leftStore: SimStoreApi;
  rightStore: SimStoreApi;
  framesLeft: FramePair;
  framesRight: FramePair;
  sendBoth(cmd: SimCommand): Promise<void>;
  sendSide(side: CompareSide, cmd: SimCommand): Promise<void>;
}

export type CompareLoader = Pick<CompareWorkers, 'sendBoth' | 'sendSide'>;

export interface CompareLoadOptions {
  scenarioId: string;
  seed: number;
  leftMode: SignalMode;
  rightMode: SignalMode;
  play: boolean;
}

/** Nạp lại cả hai Worker từ cùng kịch bản và cùng seed rồi đặt chế độ đèn riêng từng bên (cùng điểm xuất phát). */
export async function loadCompare(cmp: CompareLoader, o: CompareLoadOptions): Promise<void> {
  await cmp.sendBoth({ type: 'setScenario', scenarioId: o.scenarioId, seed: o.seed });
  await cmp.sendSide('left', { type: 'setSignalMode', mode: o.leftMode });
  await cmp.sendSide('right', { type: 'setSignalMode', mode: o.rightMode });
  await cmp.sendBoth({ type: 'setSpeed', speed: 10 });
  if (o.play) await cmp.sendBoth({ type: 'play' });
}

export function useCompareWorkers(): CompareWorkers {
  const leftStore = useMemo(() => createSimStore(), []);
  const rightStore = useMemo(() => createSimStore(), []);
  const framesLeft = useMemo<FramePair>(() => ({ prev: null, curr: null }), []);
  const framesRight = useMemo<FramePair>(() => ({ prev: null, curr: null }), []);
  const clients = useRef<[SimClient, SimClient] | null>(null);

  useEffect(() => {
    const make = (store: SimStoreApi, frames: FramePair): SimClient => {
      const worker = new Worker(new URL('../sim/sim.worker.ts', import.meta.url), { type: 'module' });
      return createSimClient(workerPort(worker), {
        onEvent: (ev) => {
          if (ev.type === 'snapshot') {
            pushFrame(frames, makeFrame(ev.simTimeS, ev.count, ev.buf, performance.now(), ev.path));
            return;
          }
          if (ev.type === 'scenarioLoaded') clearFrames(frames);
          store.getState().apply(ev);
        },
        onCrash: (message) => store.getState().crash(message),
      });
    };
    const left = make(leftStore, framesLeft);
    const right = make(rightStore, framesRight);
    clients.current = [left, right];
    return () => {
      clients.current = null;
      left.dispose();
      right.dispose();
      clearFrames(framesLeft);
      clearFrames(framesRight);
    };
  }, [leftStore, rightStore, framesLeft, framesRight]);

  const sendSide = useCallback((side: CompareSide, cmd: SimCommand): Promise<void> => {
    const c = clients.current;
    if (!c) return Promise.reject(new Error('Worker so sánh chưa sẵn sàng'));
    return c[side === 'left' ? 0 : 1].send(cmd);
  }, []);
  const sendBoth = useCallback((cmd: SimCommand): Promise<void> => {
    const c = clients.current;
    if (!c) return Promise.reject(new Error('Worker so sánh chưa sẵn sàng'));
    return Promise.all([c[0].send(cmd), c[1].send(cmd)]).then(() => undefined);
  }, []);

  return { leftStore, rightStore, framesLeft, framesRight, sendBoth, sendSide };
}
