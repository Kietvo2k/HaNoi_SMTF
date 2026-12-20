import { readFileSync } from 'node:fs';
import { loadNetwork } from '@smtf/network';
import { parseScenario } from '@smtf/sim';
import { BENCH_MODES } from './harness.ts';
import { formatReport, smartBeatsBaseline } from './report.ts';
import { runBenchmark, type ScenarioInput } from './run.ts';

// CLI benchmark (spec mục 5.6): mỗi chế độ × 10 seed × 3 kịch bản, in KPI trung bình kèm KTC 95%.
// `--check`: bản rút gọn chạy trong `pnpm check`. Dùng: pnpm bench [--check] [--seeds N] [--sim-seconds S] [--json] [--no-assert]
const args = process.argv.slice(2);
const has = (flag: string): boolean => args.includes(flag);
const arg = (name: string, def: string): string => {
  const k = args.indexOf(`--${name}`);
  return k >= 0 && args[k + 1] !== undefined ? args[k + 1]! : def;
};
const positiveInt = (name: string, raw: string): number => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 2) throw new Error(`--${name} phải là số nguyên ≥ 2, nhận ${raw}`);
  return n;
};
const check = has('--check');
const seedsCount = positiveInt('seeds', arg('seeds', '10'));
const simSeconds = Number(arg('sim-seconds', check ? '900' : '1800')); // --check: 10 seed × 900 s (một nửa thời lượng bản đủ)
if (!(simSeconds > 0) || !Number.isFinite(simSeconds)) throw new Error(`--sim-seconds phải > 0, nhận ${arg('sim-seconds', '')}`);
const seeds = Array.from({ length: seedsCount }, (_, i) => i + 1);

const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const network = loadNetwork(read('network.json'));
const scenarios: ScenarioInput[] = ['sang-cao-diem', 'trua', 'toi-cuoi-tuan'].map((id) => {
  const scenario = parseScenario(read(`scenarios/${id}.json`));
  return { id: scenario.id, name: scenario.name, scenario };
});

const t0 = performance.now();
const result = runBenchmark(network, scenarios, {
  seeds, simSeconds, modes: BENCH_MODES,
  onProgress: (done, total, scenarioId, mode) => {
    if (done % seeds.length === 0) console.error(`[${done}/${total}] ${scenarioId} × ${mode}`);
  },
});
const wallS = (performance.now() - t0) / 1000;

if (has('--json')) {
  console.log(JSON.stringify({ meta: { seeds: seedsCount, simSeconds, wallS, check }, summaries: result.summaries }, null, 2));
} else {
  console.log(formatReport(result.summaries, { seeds: seedsCount, simSeconds }));
  console.log(`\nThời gian chạy: ${wallS.toFixed(1)} s`);
  for (const s of result.summaries) {
    const win = smartBeatsBaseline(s);
    console.log(`  ${s.scenarioId}: ${win ? 'ĐẠT' : 'KHÔNG ĐẠT'} tiêu chí max-pressure thắng Webster (KTC 95% không chồng nhau)`);
  }
}
if (!has('--no-assert')) {
  const failed = result.summaries.filter((s) => !smartBeatsBaseline(s));
  if (failed.length > 0) {
    console.error(`KHÔNG ĐẠT tiêu chí M4 ở kịch bản: ${failed.map((s) => s.scenarioId).join(', ')}`);
    process.exit(1);
  }
}
