import { readFileSync, writeFileSync } from 'node:fs';
import { loadNetwork } from '@smtf/network';
import { buildRoutingGraph, DEFAULT_TURN_PENALTIES } from '../src/routing/graph.ts';
import { astar } from '../src/routing/astar.ts';
import { haversineM } from '@smtf/shared';
import { parseScenario } from '../src/demand/scenario.ts';
import { createSim, type Sim } from '../src/engine/sim.ts';
import { estimateKc, type MfdSample } from '../src/metrics/mfd.ts';
import { loadTestScenario } from '../src/bench/perf.ts';
import { fmtVi } from '../src/explain/fmt.ts';

// Đo tiêu chí M5 trên mạng Hồ Gươm thật (spec mục 9 M5):
//   node packages/sim/scripts/bench-m5.ts calibrate   — ước lượng k_c từ kịch bản quá tải, ghi data/hoan-kiem/mfd.json
//   node packages/sim/scripts/bench-m5.ts pi [--scenario=thu-tai-3000] [--seeds=1,2,3,4,5] [--seconds=1800]
//                                                     — PI có/không gating; mặc định kịch bản sang-cao-diem, seed 42
//   node packages/sim/scripts/bench-m5.ts emergency   — thời gian đến cứu thương có/không ưu tiên, 10 seed cặp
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

async function calibrate(): Promise<void> {
  const mult = Number(args.find((a) => a.startsWith('--mult='))?.split('=')[1] ?? 5);
  const seeds = (args.find((a) => a.startsWith('--seeds='))?.split('=')[1] ?? '101,102').split(',').map(Number);
  const binWidth = Number(args.find((a) => a.startsWith('--bin-width='))?.split('=')[1] ?? 2);
  const simSeconds = Number(args.find((a) => a.startsWith('--seconds='))?.split('=')[1] ?? 900);
  const sampleEveryS = Number(args.find((a) => a.startsWith('--sample='))?.split('=')[1] ?? 5);
  const minPerBin = Number(args.find((a) => a.startsWith('--min-per-bin='))?.split('=')[1] ?? 20);
  const samples: MfdSample[] = [];
  const t0 = performance.now();
  for (const seed of seeds) {
    const sim = createSim({
      network: hk, scenario: scaled(mult), seed, signalMode: 'max-pressure',
      gating: { region, calibration: { kc: 1, method: 'calib' }, enabled: false },
    });
    for (let t = 0; t < simSeconds / 0.5; t += sampleEveryS / 0.5) {
      sim.step(sampleEveryS / 0.5);
      const v = sim.mfdView()!;
      samples.push({ k: v.k, q: v.q });
    }
  }
  const res = estimateKc(samples, { binWidth, minPerBin, smoothWindow: 3 });
  const wallS = (performance.now() - t0) / 1000;
  if (!res.ok) {
    console.log(JSON.stringify({ ok: false, error: res.error, samples: samples.length, wallS, mult, seeds, simSeconds }));
    process.exitCode = 2;
    return;
  }
  const out = {
    kc: res.kc, qMax: res.qMax, binWidth, minPerBin, smoothWindow: 3,
    method: `mfd-peak-bins-median-smooth3; calibration scenario sang-cao-diem x${mult} overload, seeds ${seeds.join(',')}, ${simSeconds}s each, sample every ${sampleEveryS}s`,
    sourceSeeds: seeds, overloadMultiplier: mult, samples: samples.length, wallS: Math.round(wallS * 10) / 10,
    generatedBy: 'packages/sim/scripts/bench-m5.ts calibrate',
  };
  write('mfd.json', out);
  console.log(JSON.stringify({ ok: true, ...out }));
}

function finalDeviation(history: readonly { t: number; k: number }[], kc: number): { devMeanPct: number; points: number } {
  if (history.length === 0) return { devMeanPct: NaN, points: 0 };
  const end = history[history.length - 1]!.t;
  const tail = history.filter((p) => p.t > end - 600); // 10 chu kỳ điều khiển 60 s cuối
  const dev = tail.reduce((s, p) => s + Math.abs(p.k - kc) / kc, 0) / Math.max(1, tail.length);
  return { devMeanPct: dev * 100, points: tail.length };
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
    return { activeSamples, totalSamples, tail, maxK, firstActiveT, avgTripS: c.avgTripS, arrived: c.arrived };
  };
  const rows = seeds.map((seed) => {
    const off = run(seed, false);
    const on = run(seed, true);
    return {
      seed,
      ungated: { maxK: off.maxK, activeSamples: off.activeSamples, activeTotal: off.totalSamples, devMeanPct: off.tail.devMeanPct, devPoints: off.tail.points, avgTripS: off.avgTripS, arrived: off.arrived },
      gated: { maxK: on.maxK, activeSamples: on.activeSamples, activeTotal: on.totalSamples, firstActiveT: on.firstActiveT, devMeanPct: on.tail.devMeanPct, devPoints: on.tail.points, avgTripS: on.avgTripS, arrived: on.arrived },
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
  const out = { fields: ['maxK', 'activeSamples', 'devMeanPct', 'avgTripS'], rows, summary };
  console.log(JSON.stringify(out, null, 2));
  console.log(`Tóm tắt PI ${scenarioId} (n=${rows.length}, k_c=${cal.kc}): max k không gating ${fmtVi(summary.maxKUngated.mean, 2)}, có gating ${fmtVi(summary.maxKGated.mean, 2)}; mẫu bật ${summary.activeSamplesGated}/${summary.activeTotalGated}; sai lệch có gating ${fmtVi(devOn.mean, 2)}% (KTC 95% ${devOn.ci95 ? `[${fmtVi(devOn.ci95[0], 2)}; ${fmtVi(devOn.ci95[1], 2)}]` : 'n/a'}); thời gian chuyến TB không gating ${fmtVi(summary.avgTripSUngated.mean, 1)} s, có gating ${fmtVi(summary.avgTripSGated.mean, 1)} s.`);
}

function tCrit975(df: number): number {
  const table: Record<number, number> = { 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228 };
  return table[df] ?? 1.96;
}

async function emergency(): Promise<void> {
  const bset = new Set(hk.nodes.filter((n) => n.boundary).map((n) => n.id));
  const byId = new Map(hk.nodes.map((n) => [n.id, n]));
  const orig = [...new Set(hk.edges.filter((e) => bset.has(e.from) && !bset.has(e.to)).map((e) => e.from))].sort();
  const dest = [...new Set(hk.edges.filter((e) => !bset.has(e.from) && bset.has(e.to)).map((e) => e.to))].sort();
  const g = buildRoutingGraph(networkJson as never);
  const nodeIdx = new Map(hk.nodes.map((n, i) => [n.id, i]));
  let from = byId.get(orig[0]!)!;
  let to = byId.get(dest[0]!)!;
  let chosenCost = -1;
  for (const a of orig) for (const z of dest) {
    if (a === z) continue;
    const na = byId.get(a)!;
    const nz = byId.get(z)!;
    const d = haversineM([na.lon, na.lat], [nz.lon, nz.lat]);
    if (d < 420 || d > 700) continue;
    const r = astar(g, { kind: 'node', node: nodeIdx.get(a)! }, nodeIdx.get(z)!, { edgeCost: g.t0, turnPenalty: DEFAULT_TURN_PENALTIES });
    if (r.found && r.cost > chosenCost && r.cost <= 140) { chosenCost = r.cost; from = na; to = nz; }
  }
  const seeds = Array.from({ length: 10 }, (_, i) => i + 1);
  const warmS = Number(args.find((a) => a.startsWith('--warm='))?.split('=')[1] ?? 600);
  const simSeconds = Number(args.find((a) => a.startsWith('--seconds='))?.split('=')[1] ?? 1500);
  const waitArrival = (sim: Sim, id: number): number | null => {
    for (let k = 0; k < simSeconds / 0.5; k++) {
      sim.step(1);
      const r = sim.emergencies.recordByVehicle(id)!;
      if (r.arrivalS !== null) return r.arrivalS - r.spawnTimeS;
    }
    return null;
  };
  const rows: Array<{ seed: number; on: number | null; off: number | null; d: number | null; offStoppedRed: boolean; onStoppedRed: boolean }> = [];
  const t0 = performance.now();
  for (const seed of seeds) {
    const a = createSim({ network: hk, scenario: sang, seed, signalMode: 'max-pressure', emergencyPriority: true });
    const b = createSim({ network: hk, scenario: sang, seed, signalMode: 'max-pressure', emergencyPriority: false });
    a.step(Math.round(warmS / 0.5));
    b.step(Math.round(warmS / 0.5));
    const ra = a.spawnEmergency(from.id, to.id);
    const rb = b.spawnEmergency(from.id, to.id);
    const on = waitArrival(a, ra.vehicleId);
    const off = waitArrival(b, rb.vehicleId);
    const d = on !== null && off !== null ? off - on : null;
    rows.push({ seed, on, off, d, offStoppedRed: b.emergencies.recordByVehicle(rb.vehicleId)!.stoppedAtRed, onStoppedRed: a.emergencies.recordByVehicle(ra.vehicleId)!.stoppedAtRed });
  }
  const ds = rows.map((r) => r.d).filter((x): x is number => x !== null);
  const n = ds.length;
  const mean = n > 0 ? ds.reduce((s, x) => s + x, 0) / n : NaN;
  const sd = n > 1 ? Math.sqrt(ds.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
  const se = n > 1 ? sd / Math.sqrt(n) : 0;
  const half = n > 1 ? tCrit975(n - 1) * se : NaN;
  const out = {
    fromNode: from.id, toNode: to.id, scenario: sang.id, warmS, simSeconds, seeds, n,
    rows, meanDiffS: mean, sdS: sd, ci95: [mean - half, mean + half], lowerAboveZero: mean - half > 0,
    offStoppedAtRedSeeds: rows.filter((r) => r.offStoppedRed).map((r) => r.seed),
    wallS: Math.round((performance.now() - t0) / 100) / 10,
  };
  console.log(JSON.stringify(out, null, 2));
  console.log(`Tóm tắt cứu thương: d = ${fmtVi(mean, 1)} s, KTC 95% [${fmtVi(mean - half, 1)}; ${fmtVi(mean + half, 1)}] s, n = ${n}`);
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
