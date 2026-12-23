import type { SimCommand } from '@smtf/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { clearFrames, makeFrame, pushFrame, type FramePair } from './frames.ts';
import { closedEdgesStore } from './closed-store.ts';
import { routingStore } from './routing-store.ts';
import { createSimClient, workerPort, type SimClient } from './sim-client.ts';
import { simStore } from './store.ts';

export interface SimHandle { send(cmd: SimCommand): Promise<void>; frames: FramePair; restart(): void; crashWorker(): void }

const WATCHDOG_MS = 3000;        // quá 3 s không có ảnh chụp hay thống kê khi đang chạy = Worker treo
const WATCHDOG_CHECK_MS = 250;

/** Nạp kịch bản; người dùng thường thì bật AI điều khiển đèn và chạy luôn, không chờ bấm nút. */
function boot(c: SimClient, load: { scenarioId: string; seed: number }, autoRun: boolean): void {
  void (async () => {
    try {
      await c.send({ type: 'setScenario', ...load });
      if (!autoRun) return;
      await c.send({ type: 'setSignalMode', mode: 'max-pressure' });
      await c.send({ type: 'play' });
    } catch (e) {
      simStore.getState().fail(e);
    }
  })();
}

/** Tạo sim.worker, nối sự kiện vào store (thống kê, lỗi) và FramePair (ảnh chụp, không qua React). */
export function useSim(autoRun = false): SimHandle {
  const frames = useRef<FramePair>({ prev: null, curr: null });
  const client = useRef<SimClient | null>(null);
  const raw = useRef<Worker | null>(null);
  const lastLoad = useRef<{ scenarioId: string; seed: number } | null>(null);
  const lastActivity = useRef(0);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    lastActivity.current = performance.now();
    const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    raw.current = worker;
    const c = createSimClient(workerPort(worker), {
      onEvent: (ev) => {
        lastActivity.current = performance.now();
        if (ev.type === 'snapshot') {
          pushFrame(frames.current, makeFrame(ev.simTimeS, ev.count, ev.buf, performance.now(), ev.path));
          return;
        }
        if (ev.type === 'routing') {
          routingStore.getState().apply(ev.report);
          return;
        }
        if (ev.type === 'scenarioLoaded') {
          clearFrames(frames.current);
          routingStore.getState().reset();
          closedEdgesStore.getState().reset();
        }
        if (ev.type === 'ready' && !lastLoad.current && generation === 0) {
          // Mở trang là tự nạp sẵn kịch bản mặc định (seed 1) để bấm Chạy được ngay.
          const def = ev.scenarios.find((s) => s.id === 'sang-cao-diem') ?? ev.scenarios[0];
          if (def) {
            lastLoad.current = { scenarioId: def.id, seed: 1 };
            boot(c, lastLoad.current, autoRun);
          }
        }
        simStore.getState().apply(ev);
      },
      onCrash: (message) => simStore.getState().crash(message),
    });
    client.current = c;
    const reload = lastLoad.current;
    if (generation > 0 && reload) {
      boot(c, reload, autoRun);
    }
    // Watchdog (spec mục 11): Worker chết im lặng (terminate, hết bộ nhớ) không phát sự kiện error.
    const watch = setInterval(() => {
      if (simStore.getState().status !== 'running') return;
      if (performance.now() - lastActivity.current > WATCHDOG_MS) simStore.getState().crash('Worker không phản hồi');
    }, WATCHDOG_CHECK_MS);
    return () => {
      clearInterval(watch);
      c.dispose();
      client.current = null;
      raw.current = null;
    };
  }, [generation]);

  const send = useCallback((cmd: SimCommand): Promise<void> => {
    if (cmd.type === 'setScenario') lastLoad.current = { scenarioId: cmd.scenarioId, seed: cmd.seed };
    if (!client.current) return Promise.reject(new Error('Worker mô phỏng chưa sẵn sàng'));
    return client.current.send(cmd);
  }, []);

  // "Chạy lại từ seed" (spec mục 11): tạo Worker mới và nạp lại đúng kịch bản, seed cuối cùng.
  const restart = useCallback(() => {
    simStore.getState().reset();
    routingStore.getState().reset();
    clearFrames(frames.current);
    setGeneration((g) => g + 1);
  }, []);

  // Chỉ cửa kiểm thử ?debug dùng: giết Worker im lặng để e2e thử watchdog (không gọi dispose/onCrash).
  const crashWorker = useCallback(() => {
    raw.current?.terminate();
  }, []);

  return { send, frames: frames.current, restart, crashWorker };
}
