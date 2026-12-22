import { readFileSync } from 'node:fs';
import type { NetworkData } from '@smtf/shared';
import { loadNetwork } from '@smtf/network';
import { parseScenario } from '../src/demand/scenario.ts';
import { createSim } from '../src/engine/sim.ts';
import { PCU_BY_CLASS } from '../src/metrics/kpi.ts';
import type { GatingRegionData, MfdCalibration } from '../src/control/gating.ts';
import { computeMeters } from './m8-meter-data.ts';

// Chẩn đoán M8: PCU đi vào vùng gating trong 600 s cuối của lượt cao-diem-tang-dan có gating, theo đường vào.
//   node packages/sim/scripts/m8-inflow-diag.ts [--seeds=1,2] [--from=1800] [--seconds=3600] [--scenario=cao-diem-tang-dan] [--no-gating]
// Không sửa mã sim: so cạnh của từng xe giữa hai bước liên tiếp.
const args = process.argv.slice(2);
const arg = (k: string, d: string): string => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const seeds = arg('seeds', '1,2').split(',').map(Number);
const seconds = Number(arg('seconds', '3600'));
const scenarioId = arg('scenario', 'cao-diem-tang-dan');
const fromArg = arg('from', ''); // mặc định: 600 s cuối; --from=1800 đo cửa sổ [1800, 2400] (--seconds=2400)
const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = <T>(n: string): T => JSON.parse(readFileSync(new URL(n, dir), 'utf8')) as T;
const networkJson = read<NetworkData>('network.json');
const hk = loadNetwork(networkJson);
const region = read<GatingRegionData>('gating-region.json');
const cal = read<MfdCalibration>('mfd.json');
const scenario = parseScenario(read(`scenarios/${scenarioId}.json`));
const meterEdges = new Set<string>(computeMeters(networkJson, region).flatMap((m) => m.inboundEdgeIds));
const gatewayEdges = new Set<string>(region.gateways.flatMap((g) => g.inboundEdgeIds));
const regionSet = new Set<string>(region.regionEdgeIds);

for (const seed of seeds) {
  const sim = createSim({
    network: hk, scenario, seed, signalMode: 'max-pressure',
    gating: { region, calibration: { kc: cal.kc, method: cal.method }, enabled: !args.includes('--no-gating') },
  });
  const net = sim.net;
  const inRegion = new Uint8Array(net.edgeIds.length);
  for (const id of regionSet) inRegion[net.edgeIndex.get(id)!] = 1;
  // cạnh ngoài vùng bắt đầu từ nút của vùng (lối ra), để đo nghẽn ngược
  const regionNode = new Uint8Array(net.nodeIds.length);
  for (let e = 0; e < inRegion.length; e++) if (inRegion[e]) { regionNode[net.edgeFrom[e]!] = 1; regionNode[net.edgeTo[e]!] = 1; }
  const exitEdge = new Uint8Array(inRegion.length);
  for (let e = 0; e < inRegion.length; e++) if (!inRegion[e] && regionNode[net.edgeFrom[e]!]) exitEdge[e] = 1;
  const exitLanesM = Array.from(exitEdge).reduce((s, f, e) => s + (f ? net.edgeLength[e]! * net.edgeLanes[e]! : 0), 0);
  const prev = new Map<number, number>();
  const acc = { gateway: 0, meter: 0, other: 0, spawnedInside: 0 };
  const otherEdges = new Map<string, number>();
  let stopSum = 0, stopN = 0, regionPcuSum = 0, exitPcuSum = 0, exitStopSum = 0, pendingInRegion = 0;
  const tailFrom = fromArg === '' ? seconds - 600 : Number(fromArg);
  for (let step = 0; step < seconds / 0.5; step++) {
    sim.step(1);
    const t = sim.counters().timeS;
    const s = sim.state.store;
    const cur = new Map<number, number>();
    for (let i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      const id = s.id[i]!;
      const e = s.edge[i]!;
      cur.set(id, e);
      if (t <= tailFrom) continue;
      const pe = prev.get(id);
      const p = PCU_BY_CLASS[s.cls[i]!]!;
      if (inRegion[e]) {
        if (pe === undefined) acc.spawnedInside += p;
        else if (!inRegion[pe]) {
          const pid = net.edgeIds[pe]!;
          if (gatewayEdges.has(pid)) acc.gateway += p;
          else if (meterEdges.has(pid)) acc.meter += p;
          else { acc.other += p; otherEdges.set(pid, (otherEdges.get(pid) ?? 0) + p); }
        }
      }
    }
    prev.clear();
    for (const [k, v] of cur) prev.set(k, v);
    if (t > tailFrom && step % 20 === 0) {
      let rp = 0, stopped = 0, ep = 0, es = 0;
      for (let i = 0; i < s.cap; i++) {
        if (!s.alive[i]) continue;
        const e = s.edge[i]!;
        const p = PCU_BY_CLASS[s.cls[i]!]!;
        if (inRegion[e]) { rp += p; if (s.speed[i]! < 0.5) stopped += p; }
        else if (exitEdge[e]) { ep += p; if (s.speed[i]! < 0.5) es += p; }
      }
      regionPcuSum += rp; stopSum += stopped; exitPcuSum += ep; exitStopSum += es; stopN++;
    }
  }
  for (const q of sim.state.pending) for (const pv of q) void pv;
  for (let e = 0; e < inRegion.length; e++) if (inRegion[e]) pendingInRegion += sim.state.pending[e]!.length;
  const v = sim.mfdView()!;
  const total = acc.gateway + acc.meter + acc.other + acc.spawnedInside;
  const top = [...otherEdges].sort((a, b) => b[1] - a[1]).slice(0, 5);
  console.log(JSON.stringify({
    seed, scenarioId, k: Number(v.k.toFixed(2)), active: v.active, gatingEnabled: v.enabled,
    pcuIn600s: { gateway3: +acc.gateway.toFixed(1), meterEdges: +acc.meter.toFixed(1), other: +acc.other.toFixed(1), spawnedInRegion: +acc.spawnedInside.toFixed(1), total: +total.toFixed(1) },
    sharePct: { gateway3: +(100 * acc.gateway / total).toFixed(1), meterEdges: +(100 * acc.meter / total).toFixed(1), other: +(100 * acc.other / total).toFixed(1), spawnedInRegion: +(100 * acc.spawnedInside / total).toFixed(1) },
    otherTop: top, pendingOnRegionEdgesEnd: pendingInRegion,
    regionMeanPcu: +(regionPcuSum / stopN).toFixed(1), regionStoppedPct: +(100 * stopSum / regionPcuSum).toFixed(1),
    exitEdgesMeanPcu: +(exitPcuSum / stopN).toFixed(1), exitStoppedPct: +(100 * exitStopSum / Math.max(1e-9, exitPcuSum)).toFixed(1),
    exitLaneKm: +(exitLanesM / 1000).toFixed(2), samples: stopN,
  }));
}
