import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { loadNetwork } from '@smtf/network';
import { parseScenario } from '../src/demand/scenario.ts';
import { PERF_MIN_FACTOR_SPEC, loadTestScenario, runPerfBenchmark } from '../src/bench/perf.ts';

// Dùng: pnpm --filter @smtf/sim bench [--xe 3000] [--giay 600] [--seed 1] [--kich-ban sang-cao-diem]
const args = process.argv.slice(2);
const arg = (name: string, def: string): string => {
  const k = args.indexOf(`--${name}`);
  return k >= 0 && args[k + 1] !== undefined ? args[k + 1]! : def;
};
const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const vehicles = Number(arg('xe', '3000'));
const simSeconds = Number(arg('giay', '600'));
const seed = Number(arg('seed', '1'));
const base = parseScenario(read(`scenarios/${arg('kich-ban', 'sang-cao-diem')}.json`));
const r = runPerfBenchmark({
  network: loadNetwork(read('network.json')), scenario: loadTestScenario(base), vehicles, simSeconds, seed, now: () => performance.now(),
});
const vi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
console.log(`Kịch bản: ${base.name} × 2 · seed ${seed}`);
console.log(`Số xe giữ trên mạng: ${vi.format(vehicles)} (ít nhất ${vi.format(r.minActive)}, trung bình ${vi.format(r.meanActive)}; xe có app cuối ${vi.format(r.guidedActive)})`);
console.log(`Mô phỏng ${vi.format(r.simSeconds)} s trong ${vi.format(r.wallMs / 1000)} s → ${vi.format(r.realtimeFactor)}× thời gian thật (${vi.format(r.msPerStep)} ms/bước)`);
if (r.realtimeFactor < PERF_MIN_FACTOR_SPEC || r.minActive < vehicles) {
  console.error(`KHÔNG ĐẠT: cần ≥ ${PERF_MIN_FACTOR_SPEC}× với ≥ ${vehicles} xe`);
  process.exit(1);
}
console.log('ĐẠT ngưỡng spec mục 9');
