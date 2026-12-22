import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { createSim } from '../engine/sim.ts';
import { LIGHT_GREEN, LIGHT_RED } from '../engine/params.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import type { GatingOptions, GatingRegionData } from './gating.ts';
import { METER_CYCLE_S, METER_G_MAX, METER_G_MIN, MeterSet, type MeterData } from './metering.ts';
import { meterTestRegions } from './metering-fixture.ts';

const base = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
// g1_0 không còn đèn: thành lối vào không đèn (meter) từ nút biên bS1.
const grid = {
  ...base,
  nodes: base.nodes.map((n) => (n.id === 'g1_0' ? { ...n, signal: false } : n)),
  phases: base.phases.filter((p) => p.node !== 'g1_0'),
};
const scenario = parseScenario({
  id: 'luoi-meter', name: 'Lưới meter', description: 'Lưới thử meter', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 2400 }))),
  closedStreets: [], warmStartVehicles: 150,
});
const { region, regionNoMeter } = meterTestRegions(grid);
const opts = (r: GatingRegionData, kc = 0.0001, enabled = true): GatingOptions => ({ region: r, calibration: { kc, method: 'test' }, enabled });
const METER_EDGE = 'bS1~g1_0';

describe('MeterSet: dữ liệu và hình học', () => {
  it('dữ liệu kiểm lúc dựng: nút lạ, nút có đèn, cạnh lạ/trong vùng/không tới nút/trùng', () => {
    const bad = (meters: MeterData[]): (() => void) => () => createSim({
      network: grid, scenario, seed: 1, gating: opts({ ...region, meters }),
    });
    expect(bad([{ nodeId: 'khong-co', inboundEdgeIds: [METER_EDGE] }])).toThrow('không có trong mạng');
    expect(bad([{ nodeId: 'g1_1', inboundEdgeIds: ['g1_0~g1_1'] }])).toThrow('có đèn');
    expect(bad([{ nodeId: 'g1_0', inboundEdgeIds: [] }])).toThrow('không có cạnh vào');
    expect(bad([{ nodeId: 'g1_0', inboundEdgeIds: ['khong-co'] }])).toThrow('không có');
    expect(bad([{ nodeId: 'g1_0', inboundEdgeIds: ['g0_0~g1_0'] }])).toThrow('nằm trong vùng');
    expect(bad([{ nodeId: 'g1_0', inboundEdgeIds: ['bS0~g0_0'] }])).toThrow('không tới');
    expect(bad([{ nodeId: 'g1_0', inboundEdgeIds: [METER_EDGE, METER_EDGE] }])).toThrow('bị gán');
    expect(bad([{ nodeId: 'g1_0', inboundEdgeIds: [METER_EDGE] }, { nodeId: 'g1_0', inboundEdgeIds: [METER_EDGE] }])).toThrow('hai lần');
    expect(bad([{ nodeId: 'g0_1', inboundEdgeIds: ['bW1~g0_1'] }])).toThrow('có đèn');
  });

  it('cửa ngõ có đèn và meter cùng chia u: config.gateways có meter với chu kỳ 30 s, gMin 0 (đóng hẳn được), gCap 30', () => {
    const sim = createSim({ network: grid, scenario, seed: 1, gating: opts(region) });
    const g = sim.gating!;
    expect([...g.gatewayNodeIds].sort()).toEqual(['g0_1', 'g1_2', 'g2_1']);
    expect(g.meterNodeIds).toEqual(['g1_0']);
    const geo = g.config.gateways.find((x) => x.nodeId === 'g1_0')!;
    expect(geo).toMatchObject({ cycleS: METER_CYCLE_S, gMin: METER_G_MIN, gCap: METER_G_MAX, lanes: 2 });
    const without = createSim({ network: grid, scenario, seed: 1, gating: opts(regionNoMeter) }).gating!;
    expect(g.config.uMin).toBeCloseTo(without.config.uMin, 9); // meter không nâng mức siết thấp nhất
    expect(g.config.uMax).toBeGreaterThan(without.config.uMax);
    expect(g.config.kP).toBe(without.config.kP);
    expect(g.config.kI).toBe(without.config.kI);
  });
});

describe('MeterSet: đèn đỏ chặn xe vào vùng', () => {
  const sim = createSim({ network: grid, scenario, seed: 1 });
  const net = sim.net;
  const mask = new Uint8Array(net.edgeIds.length);
  for (const id of region.regionEdgeIds) mask[net.edgeIndex.get(id)!] = 1;
  const make = (): MeterSet => new MeterSet(net, mask, region.meters!, new Map());
  const into = [...Array(net.moveFrom.length).keys()].filter((m) => net.edgeIds[net.moveFrom[m]!] === METER_EDGE);
  const toRegion = into.filter((m) => mask[net.moveTo[m]!] === 1);
  const fresh = (): Uint8Array => new Uint8Array(net.moveFrom.length).fill(LIGHT_GREEN);

  it('không có xanh yêu cầu thì không chạm moveState (trả đúng mảng gốc)', () => {
    const ms = make();
    const state = fresh();
    expect(ms.overlay(state, 10, false)).toBe(state);
    expect(toRegion.length).toBeGreaterThan(0);
  });

  it('đỏ sau g giây xanh của chu kỳ 30 s, chỉ chuyển động vào cạnh vùng; không sửa mảng gốc khi chưa sở hữu bản sao', () => {
    const ms = make();
    ms.setGreens(new Map([['g1_0', 6]]), 0);
    const state = fresh();
    expect(ms.overlay(state, 5.5, false)).toBe(state);
    const red = ms.overlay(state, 6, false);
    expect(red).not.toBe(state);
    expect(Array.from(state).every((s) => s === LIGHT_GREEN)).toBe(true);
    for (const m of toRegion) expect(red[m]).toBe(LIGHT_RED);
    for (const m of into.filter((x) => !toRegion.includes(x))) expect(red[m]).toBe(LIGHT_GREEN);
    expect(ms.overlay(state, 29.5, true)).toBe(state);
    for (const m of toRegion) expect(state[m]).toBe(LIGHT_RED);
    const again = fresh();
    expect(ms.overlay(again, 30, false)).toBe(again);
  });

  it('kế hoạch mới chờ ranh giới chu kỳ nếu đang chạy; setGreens(null) trả xanh ngay', () => {
    const ms = make();
    ms.setGreens(new Map([['g1_0', 6]]), 0);
    ms.setGreens(new Map([['g1_0', 20]]), 10);
    const s1 = fresh();
    expect(ms.overlay(s1, 10, false)).not.toBe(s1);
    const s2 = fresh();
    expect(ms.overlay(s2, 30 + 19, false)).toBe(s2);
    const s2b = fresh();
    expect(ms.overlay(s2b, 30 + 21, false)).not.toBe(s2b);
    ms.setGreens(null, 90);
    const s3 = fresh();
    expect(ms.overlay(s3, 100, false)).toBe(s3);
  });
});

describe('Meter nối sim', () => {
  const run = (r: GatingRegionData, kc: number, enabled: boolean, seconds: number): { pcu: number; hash: string } => {
    const sim = createSim({ network: grid, scenario, seed: 4, gating: opts(r, kc, enabled) });
    const g = sim.gating!;
    let pcu = 0;
    const orig = g.observeCross.bind(g);
    g.observeCross = (from, to, p) => {
      if (sim.net.edgeIds[from] === METER_EDGE) pcu += p;
      orig(from, to, p);
    };
    sim.step(seconds * 2);
    return { pcu, hash: sim.hash() };
  };

  it('gating không active (k_c rất lớn) hoặc tắt: có meter hay không băm trạng thái y hệt', () => {
    expect(run(region, 1e6, true, 300).hash).toBe(run(regionNoMeter, 1e6, true, 300).hash);
    expect(run(region, 0.0001, false, 300).hash).toBe(run(regionNoMeter, 0.0001, false, 300).hash);
  }, 30_000);

  it('gating active: meter đỏ giảm mạnh PCU đi vào vùng qua lối không đèn', () => {
    const withMeter = run(region, 0.0001, true, 600);
    const noMeter = run(regionNoMeter, 0.0001, true, 600);
    expect(noMeter.pcu).toBeGreaterThan(20);
    expect(withMeter.pcu).toBeLessThan(0.7 * noMeter.pcu);
  }, 30_000);

  it('siết hết cỡ kéo dài: meter vẫn luôn còn phần xanh, không đỏ vĩnh viễn', () => {
    const sim = createSim({ network: grid, scenario, seed: 4, gating: opts(region) });
    for (let k = 0; k < 15; k++) {
      sim.step(120);
      expect(sim.mfdView()!.meterGreenS!['g1_0']).toBeGreaterThan(0);
    }
  });

  it('mfdView có meterNodeIds, xanh và trạng thái mở của meter khi active; null khi tắt', () => {
    const sim = createSim({ network: grid, scenario, seed: 4, gating: opts(region) });
    expect(sim.mfdView()!.meterNodeIds).toEqual(['g1_0']);
    expect(sim.mfdView()!.meterGreenS).toBeNull();
    sim.step(130);
    const v = sim.mfdView()!;
    expect(v.active).toBe(true);
    expect(Object.keys(v.meterGreenS ?? {})).toEqual(['g1_0']);
    expect(Object.keys(v.greenByNode ?? {}).sort()).toEqual(['g0_1', 'g1_2', 'g2_1']);
    expect(typeof v.meterOpen!['g1_0']).toBe('boolean');
    sim.setGating(false);
    expect(sim.mfdView()).toMatchObject({ meterGreenS: null, meterOpen: null });
  });
});
