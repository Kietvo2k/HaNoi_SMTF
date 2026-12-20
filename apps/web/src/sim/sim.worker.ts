import { loadNetwork } from '@smtf/network';
import type { SimEvent } from '@smtf/shared';
import { createSimHost, loadTestScenario, parseScenario, type GatingRegionData, type MfdCalibration, type ScenarioEntry } from '@smtf/sim';
import type { BannedTurnRule } from '@smtf/shared';
import gatingRegionJson from '../../../../data/hoan-kiem/gating-region.json';
import mfdJson from '../../../../data/hoan-kiem/mfd.json';
import rulesJson from '../../../../data/hoan-kiem/rules.json';
import networkJson from '../../../../data/hoan-kiem/network.json';
import caoJson from '../../../../data/hoan-kiem/scenarios/cao-diem-tang-dan.json';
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
const caoDiemTangDan = parseScenario(caoJson as unknown);
const bannedTurns = (rulesJson as { bannedTurns?: BannedTurnRule[] }).bannedTurns ?? [];
const scenarios: ScenarioEntry[] = [...base, caoDiemTangDan, loadTestScenario(base[0]!)]
  .map((scenario) => ({ id: scenario.id, name: scenario.name, network, scenario, bannedTurns }));

const host = createSimHost({
  scenarios,
  gating: { region: gatingRegionJson as unknown as GatingRegionData, calibration: mfdJson as unknown as MfdCalibration, enabled: true },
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
