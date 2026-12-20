import { loadNetwork } from '@smtf/network';
import type { SimEvent } from '@smtf/shared';
import { createSimHost, loadTestScenario, parseScenario, type ScenarioEntry } from '@smtf/sim';
import networkJson from '../../../../data/hoan-kiem/network.json';
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json';
import toiJson from '../../../../data/hoan-kiem/scenarios/toi-cuoi-tuan.json';
import truaJson from '../../../../data/hoan-kiem/scenarios/trua.json';

// Worker mô phỏng: chỉ là vỏ nối thông điệp với sim host (logic và test nằm ở @smtf/sim).
interface WorkerScope {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((ev: MessageEvent<unknown>) => void) | null;
}
const scope = self as unknown as WorkerScope;

const network = loadNetwork(networkJson as unknown);
const base = [sangJson, truaJson, toiJson].map((j) => parseScenario(j as unknown));
const scenarios: ScenarioEntry[] = [...base, loadTestScenario(base[0]!)]
  .map((scenario) => ({ id: scenario.id, name: scenario.name, network, scenario }));

const host = createSimHost({
  scenarios,
  post: (ev: SimEvent, transfer: ArrayBuffer[]) => scope.postMessage(ev, transfer),
  clock: {
    now: () => performance.now(),
    every: (ms, fn) => {
      const h = setInterval(fn, ms);
      return () => clearInterval(h);
    },
  },
});
scope.onmessage = (ev) => host.handle(ev.data);
