import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { loadNetwork } from '@smtf/network';
import { loadTestScenario } from '../src/bench/perf.ts';
import { runRoutingSuite } from '../src/bench/routing.ts';
import { parseScenario, type Scenario } from '../src/demand/scenario.ts';

// Dùng: pnpm --filter @smtf/sim bench:routing [--seed 10] [--giay 900] [--kich-ban sang-cao-diem]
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
const ci = (lo: number, hi: number, d = 2): string => `[${vi(lo, d)}; ${vi(hi, d)}]`;
console.log(`Kịch bản: ${scenario.name} · ${seedCount} seed × ${simSeconds} s mô phỏng · tỉ lệ app 30% · ${vi(wall, 1)} s chạy`);
for (const mode of ['on', 'off', 'static'] as const) {
  const m = summary.modes[mode];
  const a = summary.avoided[mode];
  console.log(
    `${mode.padEnd(6)} thời gian chuyến TB ${vi(m.mean)} s, KTC95 ${ci(m.ci95[0], m.ci95[1])}, ` +
    `né kẹt TB ${vi(a.mean, 1)} (KTC95 ${ci(a.ci95[0], a.ci95[1], 1)})`,
  );
}
const p = summary.onOff;
console.log(
  `Chênh lệch ON − OFF (ghép cặp theo seed): ${vi(p.diff.mean)} s, KTC95 ${ci(p.diff.ci95[0], p.diff.ci95[1])}; ` +
  `ON nhanh hơn ở ${p.wins}/${p.seeds} seed`,
);
const bySeed = new Map<number, { on?: number; off?: number; static?: number }>();
for (const r of results) {
  const row = bySeed.get(r.seed) ?? {};
  row[r.mode] = r.avgTripS;
  bySeed.set(r.seed, row);
}
for (const [seed, row] of [...bySeed.entries()].sort((a, b) => a[0] - b[0])) {
  console.log(`  seed ${String(seed).padStart(2)}: on=${vi(row.on ?? NaN)} off=${vi(row.off ?? NaN)} static=${vi(row.static ?? NaN)}`);
}
