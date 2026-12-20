import { readFileSync, writeFileSync } from 'node:fs';
import { loadNetwork } from '@smtf/network';
import { parseScenario } from '../src/demand/scenario.ts';
import { createSim } from '../src/engine/sim.ts';
import { bootstrapKcBySeed, estimateKcByBinMean, type MfdSample, type SeedMfdSamples } from '../src/metrics/mfd.ts';
import { loadTestScenario } from '../src/bench/perf.ts';
import { fmtVi } from '../src/explain/fmt.ts';
import { tCrit975 } from './m5-stats.ts';
import { runEmergencyBench } from './m5-emergency.ts';

// Đo tiêu chí M5 trên mạng Hồ Gươm thật (spec mục 9 M5):
//   node packages/sim/scripts/bench-m5.ts calibrate   — hiệu chuẩn k_c (phương pháp chốt trước, kế hoạch mục 6.7)
//   node packages/sim/scripts/bench-m5.ts pi [--scenario=thu-tai-3000] [--seeds=1,2,3,4,5] [--seconds=1800]
//                                                     — PI có/không gating; mặc định kịch bản sang-cao-diem, seed 42
//   node packages/sim/scripts/bench-m5.ts emergency   — thời gian đến cứu thương có/không ưu tiên, 3 cặp O–D × 20 seed
//   node packages/sim/scripts/bench-m5.ts violations  — đếm vi phạm mặc định (2% xe liều)
const args = process.argv.slice(2);
const what = args.find((a) => !a.startsWith('--')) ?? 'all';
const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const write = (name: string, data: unknown): void => writeFileSync(new URL(name, dir), `${JSON.stringify(data, null, 2)}\n`);
const networkJson = read('network.json');
const hk = loadNetwork(networkJson);
const region = read('gating-region.json') as { regionEdgeIds: string[]; gateways: { nodeId: string; inboundEdgeIds: string[] }[] };
const sang = parseScenario(read('scenarios/sang-cao-diem.json'));
const scaled = (mult: number) => ({ ...sang, od: sang.od.map((r) => ({ ...r, vehPerHour: r.vehPerHour * mult })) });

const CAL_LOADS = [1, 2, 3, 5, 8] as const;
const CAL_SEEDS = [101, 102, 103, 104, 105] as const;
const CAL_DURATION_S = 900;
const CAL_DISCARD_S = 300;
const CAL_SAMPLE_S = 30;
const CAL_BIN_WIDTH = 1;
const CAL_MIN_PER_BIN = 5;
const CAL_RESAMPLES = 500;
const CAL_RNG_SEED = 20261221;

async function calibrate(): Promise<void> {
  const t0 = performance.now();
  const groups: SeedMfdSamples[] = [];
  const all: MfdSample[] = [];
  for (const seed of CAL_SEEDS) {
    const group: MfdSample[] = [];
    for (const mult of CAL_LOADS) {
      const sim = createSim({
        network: hk, scenario: scaled(mult), seed, signalMode: 'max-pressure',
        gating: { region, calibration: { kc: 1, method: 'calib' }, enabled: false },
      });
      const stepsPerSample = CAL_SAMPLE_S / 0.5;
      for (let k = 1; k <= CAL_DURATION_S / CAL_SAMPLE_S; k++) {
        sim.step(stepsPerSample);
        const t = sim.counters().timeS;
        if (t <= CAL_DISCARD_S + 1e-9) continue; // bỏ giai đoạn chuyển tiếp ≥ 300 s đầu
        const v = sim.mfdView()!;
        group.push({ k: v.k, q: v.q });
      }
    }
    groups.push({ seed, samples: group });
    all.push(...group);
  }
  const res = estimateKcByBinMean(all, { binWidth: CAL_BIN_WIDTH, minPerBin: CAL_MIN_PER_BIN });
  const wallS = (performance.now() - t0) / 1000;
  if (!res.ok) {
    console.log(JSON.stringify({
      ok: false, error: res.error, samples: all.length, wallS, loads: CAL_LOADS, seeds: CAL_SEEDS,
    }));
    process.exitCode = 2;
    return;
  }
  const boot = bootstrapKcBySeed(groups, {
    binWidth: CAL_BIN_WIDTH, minPerBin: CAL_MIN_PER_BIN, resamples: CAL_RESAMPLES, seed: CAL_RNG_SEED,
  });
  if (boot.ci95 === null) {
    console.log(JSON.stringify({ ok: false, error: 'BOOTSTRAP_EMPTY', samples: all.length, wallS }));
    process.exitCode = 2;
    return;
  }
  const falling = res.bins.some((b) => b.center > res.kc && b.qMean < res.qMax - 1e-12);
  const method = `ô mật độ rộng ${CAL_BIN_WIDTH} PCU/km/làn, minPerBin ${CAL_MIN_PER_BIN} mẫu; bỏ ${CAL_DISCARD_S} s đầu, mẫu mỗi ${CAL_SAMPLE_S} s; `
    + `sang-cao-diem nhân OD ×{${CAL_LOADS.join(',')}}, 5 seed ${CAL_SEEDS.join(',')} × ${CAL_DURATION_S} s; `
    + `k_c = tâm ô q trung bình lớn nhất; KTC bootstrap theo seed ${CAL_RESAMPLES} lần (RNG seed ${CAL_RNG_SEED})`;
  const out = {
    kc: res.kc, qMax: res.qMax,
    bins: res.bins.map((b) => ({ k: b.center, q: b.qMean, samples: b.samples })),
    kcCi95: boot.ci95,
    bootstrap: { method: 'seed', resamples: boot.resamples, used: boot.used, seed: boot.seed },
    fallingBranchObserved: falling,
    fallingBranchNote: falling ? 'có nhánh giảm: có ô k > k_c với q nhỏ hơn qMax' : 'chưa quan sát được nhánh giảm',
    method, binWidth: CAL_BIN_WIDTH, minPerBin: CAL_MIN_PER_BIN, discardS: CAL_DISCARD_S,
    sampleEveryS: CAL_SAMPLE_S, durationS: CAL_DURATION_S, loads: CAL_LOADS, sourceSeeds: CAL_SEEDS,
    samples: all.length, wallS: Math.round(wallS * 10) / 10,
    generatedBy: 'packages/sim/scripts/bench-m5.ts calibrate',
  };
  write('mfd.json', out);
  console.log(JSON.stringify({ ok: true, ...out }));
}

function finalDeviation(history: readonly { t: number; k: number }[], kc: number): { devMeanPct: number; points: number; meanK: number } {
  if (history.length === 0) return { devMeanPct: NaN, points: 0, meanK: NaN };
  const end = history[history.length - 1]!.t;
  const tail = history.filter((p) => p.t > end - 600); // 10 chu kỳ điều khiển 60 s cuối
  const dev = tail.reduce((s, p) => s + Math.abs(p.k - kc) / kc, 0) / Math.max(1, tail.length);
  const meanK = tail.reduce((s, p) => s + p.k, 0) / Math.max(1, tail.length);
  return { devMeanPct: dev * 100, points: tail.length, meanK };
}

interface Stat { n: number; mean: number; sd: number; se: number; ci95: [number, number] | null }
function statOf(xs: number[]): Stat {
  const n = xs.length;
  if (n === 0) return { n, mean: NaN, sd: NaN, se: NaN, ci95: null };
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd = n > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : NaN;
  const se = n > 1 ? sd / Math.sqrt(n) : NaN;
  const half = n > 1 ? tCrit975(n - 1) * se : NaN;
  return { n, mean, sd, se, ci95: n > 1 ? [mean - half, mean + half] : null };
}

async function pi(): Promise<void> {
  const cal = read('mfd.json') as { kc: number; method: string };
  const scenarioId = args.find((a) => a.startsWith('--scenario='))?.split('=')[1] ?? 'sang-cao-diem';
  const seedsArg = args.find((a) => a.startsWith('--seeds='))?.split('=')[1];
  const seedArg = args.find((a) => a.startsWith('--seed='))?.split('=')[1];
  const seeds = seedsArg ? seedsArg.split(',').map(Number) : [Number(seedArg ?? 42)];
  const simSeconds = Number(args.find((a) => a.startsWith('--seconds='))?.split('=')[1] ?? 1800);
  const scenario = scenarioId === 'thu-tai-3000' ? loadTestScenario(sang) : parseScenario(read(`scenarios/${scenarioId}.json`));
  const run = (seed: number, gatingEnabled: boolean) => {
    const sim = createSim({
      network: hk, scenario, seed, signalMode: 'max-pressure',
      gating: { region, calibration: { kc: cal.kc, method: cal.method }, enabled: gatingEnabled },
    });
    let activeSamples = 0;
    let totalSamples = 0;
    let maxK = 0;
    let firstActiveT: number | null = null;
    for (let t = 0; t < simSeconds / 0.5; t += 60) { // mẫu mỗi 30 s (60 bước), như nhịp đo M5 T9
      sim.step(60);
      const v = sim.mfdView()!;
      totalSamples++;
      if (v.active) {
        activeSamples++;
        if (firstActiveT === null) firstActiveT = sim.counters().timeS;
      }
      for (const p of v.history) if (p.k > maxK) maxK = p.k;
      if (v.k > maxK) maxK = v.k;
    }
    const view = sim.mfdView()!;
    const tail = finalDeviation(view.history, cal.kc);
    const c = sim.counters();
    return {
      activeSamples, totalSamples, tail, maxK, firstActiveT, avgTripS: c.avgTripS, arrived: c.arrived, pending: c.pending,
    };
  };
  const rows = seeds.map((seed) => {
    const off = run(seed, false);
    const on = run(seed, true);
    return {
      seed,
      ungated: {
        maxK: off.maxK, activeSamples: off.activeSamples, activeTotal: off.totalSamples,
        devMeanPct: off.tail.devMeanPct, devPoints: off.tail.points, tailMeanK: off.tail.meanK,
        avgTripS: off.avgTripS, arrived: off.arrived, pending: off.pending,
      },
      gated: {
        maxK: on.maxK, activeSamples: on.activeSamples, activeTotal: on.totalSamples, firstActiveT: on.firstActiveT,
        devMeanPct: on.tail.devMeanPct, devPoints: on.tail.points, tailMeanK: on.tail.meanK,
        avgTripS: on.avgTripS, arrived: on.arrived, pending: on.pending,
      },
      criterion: {
        thresholdPct: 10,
        preconditionMaxKOver1_2Kc: off.maxK > 1.2 * cal.kc,
        gatedActiveInPeak: on.activeSamples > 0,
        devMeanPctOk: on.tail.devMeanPct <= 10,
      },
    };
  });
  const tripOn = rows.map((r) => r.gated.avgTripS).filter((x): x is number => x !== null);
  const tripOff = rows.map((r) => r.ungated.avgTripS).filter((x): x is number => x !== null);
  const tripDiff = rows.filter((r) => r.gated.avgTripS !== null && r.ungated.avgTripS !== null)
    .map((r) => r.ungated.avgTripS! - r.gated.avgTripS!);
  const devOn = statOf(rows.map((r) => r.gated.devMeanPct));
  const summary = {
    n: rows.length, scenario: scenarioId, kc: cal.kc, method: cal.method, simSeconds, seeds,
    maxKUngated: statOf(rows.map((r) => r.ungated.maxK)),
    maxKGated: statOf(rows.map((r) => r.gated.maxK)),
    activeSamplesGated: rows.reduce((s, r) => s + r.gated.activeSamples, 0),
    activeTotalGated: rows.reduce((s, r) => s + r.gated.activeTotal, 0),
    seedsWithGatingActive: rows.filter((r) => r.gated.activeSamples > 0).length,
    devMeanPctUngated: statOf(rows.map((r) => r.ungated.devMeanPct)),
    devMeanPctGated: devOn,
    tailMeanKUngated: statOf(rows.map((r) => r.ungated.tailMeanK)),
    tailMeanKGated: statOf(rows.map((r) => r.gated.tailMeanK)),
    pendingUngated: statOf(rows.map((r) => r.ungated.pending)),
    pendingGated: statOf(rows.map((r) => r.gated.pending)),
    avgTripSUngated: statOf(tripOff),
    avgTripSGated: statOf(tripOn),
    avgTripSDiffOffMinusOn: statOf(tripDiff),
    criterion: {
      thresholdPct: 10,
      preconditionAllSeeds: rows.every((r) => r.criterion.preconditionMaxKOver1_2Kc),
      gatedActiveAllSeeds: rows.every((r) => r.criterion.gatedActiveInPeak),
      devMeanPctGated: devOn.mean,
      devOkAllSeeds: rows.every((r) => r.criterion.devMeanPctOk),
    },
    note: 'Sai lệch = trung bình |k−k_c|/k_c trên 600 s cuối (10 chu kỳ điều khiển 60 s); ngưỡng 10% chốt trước khi đo (kế hoạch M5 mục 5).',
  };
  const out = { fields: ['maxK', 'activeSamples', 'devMeanPct', 'tailMeanK', 'avgTripS', 'pending'], rows, summary };
  console.log(JSON.stringify(out, null, 2));
  console.log(`Tóm tắt PI ${scenarioId} (n=${rows.length}, k_c=${cal.kc}): max k không gating ${fmtVi(summary.maxKUngated.mean, 2)}, có gating ${fmtVi(summary.maxKGated.mean, 2)}; mẫu bật ${summary.activeSamplesGated}/${summary.activeTotalGated}; sai lệch có gating ${fmtVi(devOn.mean, 2)}% (KTC 95% ${devOn.ci95 ? `[${fmtVi(devOn.ci95[0], 2)}; ${fmtVi(devOn.ci95[1], 2)}]` : 'n/a'}); mật độ TB 600 s cuối không gating ${fmtVi(summary.tailMeanKUngated.mean, 2)}, có gating ${fmtVi(summary.tailMeanKGated.mean, 2)}; thời gian chuyến TB không gating ${fmtVi(summary.avgTripSUngated.mean, 1)} s, có gating ${fmtVi(summary.avgTripSGated.mean, 1)} s; xe chờ vào mạng cuối kỳ không gating ${fmtVi(summary.pendingUngated.mean, 1)}, có gating ${fmtVi(summary.pendingGated.mean, 1)}.`);
}

async function emergency(): Promise<void> {
  const out = runEmergencyBench(hk, networkJson, sang);
  console.log(JSON.stringify(out, null, 2));
  const o = out.overall as { mean?: number; ci95?: [number, number]; paired: number };
  if (o.mean !== undefined && o.ci95) {
    console.log(`Tóm tắt cứu thương: d = ${fmtVi(o.mean, 1)} s, KTC 95% [${fmtVi(o.ci95[0], 1)}; ${fmtVi(o.ci95[1], 1)}] s, n = ${o.paired}`);
  }
}

async function violations(): Promise<void> {
  const sim = createSim({ network: hk, scenario: sang, seed: 1, signalMode: 'max-pressure' });
  sim.step(1800);
  const recs = sim.violations();
  const byKind: Record<string, number> = {};
  for (const r of recs) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;
  console.log(JSON.stringify({
    scenario: sang.id, seed: 1, simSeconds: 900, recklessShare: 0.02, total: recs.length, byKind,
    sample: recs.slice(0, 5), legalPlatePatternOk: recs.every((r) => r.plate.startsWith('GIẢ-')),
  }, null, 2));
}

const run = async (): Promise<void> => {
  if (what === 'calibrate' || what === 'all') await calibrate();
  if (what === 'pi' || what === 'all') await pi();
  if (what === 'emergency' || what === 'all') await emergency();
  if (what === 'violations' || what === 'all') await violations();
};
await run();
