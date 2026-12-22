import { loadNetwork } from '@smtf/network';
import { SNAPSHOT_STRIDE } from '@smtf/shared';
import { createSim, parseScenario, writePath, writeSnapshot } from '@smtf/sim';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json';
import { makeFrame, pushFrame, type FramePair } from '../sim/frames.ts';
import { buildRoadMap } from './road-map.ts';
import { sampleVehicles } from './vehicle-display.ts';

const net = loadNetwork(networkJson as unknown);

describe('xe chạy liền mạch trên dữ liệu Hồ Gươm', () => {
  it('không nhảy cóc, không trượt ngang: 40 giây sáng cao điểm vẽ 20 khung/giây', () => {
    const sim = createSim({ network: net, scenario: parseScenario(sangJson), seed: 1, signalMode: 'max-pressure' });
    sim.step(100);
    const map = buildRoadMap(net);
    const pair: FramePair = { prev: null, curr: null };
    const out = new Float32Array(20_000 * SNAPSHOT_STRIDE);
    let last = new Map<number, [number, number]>();
    let samples = 0;
    let jumps = 0;
    let slides = 0;
    let jerks = 0;
    const speeds = new Map<number, number>();
    for (let k = 0; k < 80; k++) {
      sim.step();
      pushFrame(pair, makeFrame(k * 0.5, sim.state.store.count, writeSnapshot(sim.net, sim.state), k * 500, writePath(sim.net, sim.state, sim.demand.routes)));
      for (let j = 0; j < 10; j++) {
        const n = sampleVehicles(pair, k * 500 + j * 50, map, out);
        const now = new Map<number, [number, number]>();
        for (let i = 0; i < n; i++) {
          const o = i * SNAPSHOT_STRIDE;
          const [x, y, h, v] = [out[o + 1]!, out[o + 2]!, out[o + 3]!, out[o + 5]!];
          now.set(out[o]!, [x, y]);
          const p = last.get(out[o]!);
          if (!p || k < 5) continue;
          samples++;
          const speed = Math.hypot(x - p[0], y - p[1]) / 0.05;
          if (speed > v * 1.5 + 3) jumps++;
          if (Math.abs((y - p[1]) * Math.cos(h) - (x - p[0]) * Math.sin(h)) / 0.05 > 2.5) slides++;
          const was = speeds.get(out[o]!);
          if (was !== undefined && Math.abs(v - was) / 0.05 > 9) jerks++; // đổi tốc độ gấp hơn xe thật phanh được
          speeds.set(out[o]!, v);
        }
        last = now;
      }
    }
    expect(samples).toBeGreaterThan(200_000);
    // Cách vẽ cũ: khoảng 1% khung nhảy và 6% khung trượt ngang. Còn sót lại là khúc cua gắt trên đoạn dài vài mét và xe bị xe khác chen ngang.
    expect(jumps / samples).toBeLessThan(0.0005);
    expect(slides / samples).toBeLessThan(0.002);
    expect(jerks / samples).toBeLessThan(0.004);
    console.log(`xe chạy: ${samples} mẫu, nhảy ${jumps}, trượt ${slides}, giật ${jerks}`);
  }, 30_000);
});
