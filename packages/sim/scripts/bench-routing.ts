import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { loadNetwork } from '@smtf/network';
import { loadTestScenario } from '../src/bench/perf.ts';
import { runRoutingSuite, type PairedComparison, type RoutingBenchMode } from '../src/bench/routing.ts';
import { parseScenario, type Scenario } from '../src/demand/scenario.ts';

// Dùng: pnpm --filter @smtf/sim bench:routing [--seed 10] [--giay 900] [--kich-ban sang-cao-diem|thu-tai-3000]
// Không chỉnh tham số mô phỏng cho có lợi: chỉ đổi công tắc chống bầy đàn trên cùng seed/kịch bản.
const args = process.argv.slice(2);
const arg = (name: string, def: string): string => {
  const k = args.indexOf(`--${name}`);
  return k >= 0 && args[k + 1] !== undefined ? args[k + 1]! : def;
};
const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const seedCount = Number(arg('seed', '10'));
const simSeconds = Number(arg('giay', '900'));
const scenarioName = arg('kich-ban', 'sang-cao-diem');
if (!Number.isInteger(seedCount) || seedCount < 2) throw new Error('--seed cần số nguyên ≥ 2');
const network = loadNetwork(read('network.json'));
const baseName = scenarioName === 'thu-tai-3000' ? 'sang-cao-diem' : scenarioName;
const baseScenario = parseScenario(read(`scenarios/${baseName}.json`));
const scenario: Scenario = scenarioName === 'thu-tai-3000' ? loadTestScenario(baseScenario) : baseScenario;
const seeds = Array.from({ length: seedCount }, (_, i) => i + 1);
const t0 = performance.now();
const { results, summary } = runRoutingSuite(network, scenario, seeds, simSeconds);
const wall = (performance.now() - t0) / 1000;

const vi = (x: number, d = 2): string => x.toFixed(d).replace('.', ',');
const ci = (s: { ci95: [number, number] }, d = 2): string => `[${vi(s.ci95[0], d)}; ${vi(s.ci95[1], d)}]`;
const MODES: readonly RoutingBenchMode[] = ['on', 'off', 'off-full', 'static'];
console.log(`Kịch bản: ${scenario.name} · ${seedCount} seed × ${simSeconds} s mô phỏng · tỉ lệ app 30% · ${vi(wall, 1)} s chạy`);
for (const mode of MODES) {
  const m = summary.modes[mode];
  const arr = summary.arrived[mode];
  const act = summary.active[mode];
  const a = summary.avoided[mode];
  console.log(
    `${mode.padEnd(8)} chuyến TB ${vi(m.mean)} s (KTC95 ${ci(m)}), ` +
    `đến nơi TB ${vi(arr.mean, 1)} xe (KTC95 ${ci(arr, 1)}), đang chạy cuối TB ${vi(act.mean, 1)} xe, ` +
    `né kẹt TB ${vi(a.mean, 1)} (KTC95 ${ci(a, 1)})`,
  );
}
function printPair(label: string, p: PairedComparison): void {
  console.log(
    `${label} thời gian chuyến (ghép cặp theo seed): ${vi(p.diff.mean)} s, KTC95 ${ci(p.diff)}; ` +
    `ON nhanh hơn ở ${p.wins}/${p.seeds} seed`,
  );
  console.log(
    `${label} số xe đến nơi (ghép cặp theo seed): ${vi(p.arrived.diff.mean, 1)} xe, KTC95 ${ci(p.arrived.diff, 1)}; ` +
    `ON nhiều hơn ở ${p.arrived.wins}/${p.seeds} seed`,
  );
}
printPair('ON − OFF', summary.onOff);
printPair('ON − OFF_FULL', summary.onOffFull);
const bySeed = new Map<number, Partial<Record<RoutingBenchMode, { trip: number; arrived: number; active: number }>>>();
for (const r of results) {
  const row = bySeed.get(r.seed) ?? {};
  row[r.mode] = { trip: r.avgTripS, arrived: r.arrived, active: r.active };
  bySeed.set(r.seed, row);
}
for (const [seed, row] of [...bySeed.entries()].sort((a, b) => a[0] - b[0])) {
  const parts = MODES.map((m) => {
    const v = row[m];
    return `${m}=${v ? `${vi(v.trip)}s/${v.arrived}đến/${v.active}chạy` : '—'}`;
  });
  console.log(`  seed ${String(seed).padStart(2)}: ${parts.join(' ')}`);
}
