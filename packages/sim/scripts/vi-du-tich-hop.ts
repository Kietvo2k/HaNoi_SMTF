import { readFile } from 'node:fs/promises';
import { loadNetwork } from '@smtf/network';
import { SNAPSHOT_STRIDE, VEHICLE_CLASSES } from '@smtf/shared';
import { createSim, parseScenario, writeSnapshot } from '../src/index.ts';

// Ví dụ dùng lõi mô phỏng không cần trình duyệt: node packages/sim/scripts/vi-du-tich-hop.ts (xem docs/TICH-HOP.md).
const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = async (name: string): Promise<unknown> => JSON.parse(await readFile(new URL(name, dir), 'utf8')) as unknown;

const network = loadNetwork(await read('network.json'));
const scenario = parseScenario(await read('scenarios/sang-cao-diem.json'));

for (const signalMode of ['fixed', 'max-pressure'] as const) {
  const sim = createSim({ network, scenario, seed: 1, signalMode });
  sim.step(1200); // 1.200 bước × 0,5 s = 10 phút
  const c = sim.counters();
  console.log(`${signalMode}: ${c.active} xe đang chạy, ${c.arrived} xe đã tới, chờ trung bình ${c.kpi.avgWaitS?.toFixed(1)} s, mã băm ${sim.hash()}`);

  const buf = writeSnapshot(sim.net, sim.state);
  const [id, x, y, , cls, speed] = buf.subarray(0, SNAPSHOT_STRIDE);
  console.log(`  xe đầu tiên: #${id} ${VEHICLE_CLASSES[cls!]} tại (${x!.toFixed(1)} m; ${y!.toFixed(1)} m), ${speed!.toFixed(1)} m/s`);
}
