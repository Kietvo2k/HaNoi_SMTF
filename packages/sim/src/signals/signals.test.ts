import type { NetEdge, NetNode, NetworkData, Phase } from '@smtf/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import { loadNetwork } from '@smtf/network';
import { LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW } from '../engine/params.ts';
import { axisDiff, axisOf, clusterSignals } from './cluster.ts';
import { criticalRatios, groupStateAt, makeFixedPlan } from './fixed-plan.ts';
import { websterTiming } from './webster.ts';

describe('websterTiming khớp ví dụ tính tay', () => {
  it('y = [0,3; 0,2]: L = 8, C₀ = (1,5·8 + 5)/(1 − 0,5) = 34 s, xanh 15,6 / 10,4 s', () => {
    const t = websterTiming([0.3, 0.2]);
    expect(t.lostS).toBe(8);
    expect(t.c0S).toBeCloseTo(34, 10);
    expect(t.cycleS).toBeCloseTo(34, 10);
    expect(t.greensS[0]).toBeCloseTo(15.6, 10);
    expect(t.greensS[1]).toBeCloseTo(10.4, 10);
  });

  it('y = [0,4; 0,3]: C₀ = 17/0,3 = 56,667 s, xanh 27,810 / 20,857 s', () => {
    const t = websterTiming([0.4, 0.3]);
    expect(t.cycleS).toBeCloseTo(56.6667, 3);
    expect(t.greensS[0]).toBeCloseTo(27.8095, 3);
    expect(t.greensS[1]).toBeCloseTo(20.8571, 3);
  });

  it('ít xe: C₀ = 18,9 s bị kẹp lên chu kỳ tối thiểu 30 s', () => {
    const t = websterTiming([0.05, 0.05]);
    expect(t.c0S).toBeCloseTo(18.8889, 3);
    expect(t.cycleS).toBe(30);
    expect(t.greensS).toEqual([11, 11]);
  });

  it('pha yếu được nâng lên xanh tối thiểu 7 s, phần còn lại cho pha mạnh', () => {
    const t = websterTiming([0.5, 0.02]);
    expect(t.cycleS).toBeCloseTo(35.4167, 3);
    expect(t.greensS[1]).toBe(7);
    expect(t.greensS[0]).toBeCloseTo(20.4167, 3);
  });

  it('bão hoà (Y ≥ 0,9): dùng chu kỳ tối đa 120 s và báo saturated', () => {
    const t = websterTiming([0.6, 0.4]);
    expect(t.saturated).toBe(true);
    expect(t.cycleS).toBe(120);
    expect(t.greensS[0]).toBeCloseTo(67.2, 10);
  });

  it('Y = 0: chia đều; luôn có Σ xanh = C − L', () => {
    expect(websterTiming([0, 0]).greensS).toEqual([11, 11]);
    fc.assert(fc.property(fc.array(fc.double({ min: 0, max: 0.6, noNaN: true }), { minLength: 1, maxLength: 4 }), (y) => {
      const t = websterTiming(y);
      const sum = t.greensS.reduce((s, g) => s + g, 0);
      return Math.abs(sum - (t.cycleS - t.lostS)) < 1e-9 && t.greensS.every((g) => g >= 7 - 1e-9);
    }));
  });

  it('từ chối y âm hoặc rỗng', () => {
    expect(() => websterTiming([])).toThrow('ít nhất một pha');
    expect(() => websterTiming([-0.1])).toThrow('không hợp lệ');
  });
});

describe('groupStateAt', () => {
  const plan = makeFixedPlan('c:n1', websterTiming([0.3, 0.2]));
  it('dòng thời gian: xanh 0–15,6; vàng 15,6–18,6; đỏ toàn phần 18,6–19,6; nhóm 1 xanh 19,6–30', () => {
    expect([0, 15.5, 15.6, 18.5, 18.6, 19.6, 29.9, 30, 33.5, 34].map((t) => [groupStateAt(plan, 0, t), groupStateAt(plan, 1, t)])).toEqual([
      [LIGHT_GREEN, LIGHT_RED], [LIGHT_GREEN, LIGHT_RED], [LIGHT_YELLOW, LIGHT_RED], [LIGHT_YELLOW, LIGHT_RED],
      [LIGHT_RED, LIGHT_RED], [LIGHT_RED, LIGHT_GREEN], [LIGHT_RED, LIGHT_GREEN], [LIGHT_RED, LIGHT_YELLOW],
      [LIGHT_RED, LIGHT_RED], [LIGHT_GREEN, LIGHT_RED],
    ]);
  });

  it('không bao giờ hai nhóm cùng xanh hoặc vàng (kiểm theo thuộc tính)', () => {
    fc.assert(fc.property(
      fc.array(fc.double({ min: 0, max: 0.4, noNaN: true }), { minLength: 2, maxLength: 4 }),
      fc.double({ min: 0, max: 1000, noNaN: true }),
      (y, t) => {
        const p = makeFixedPlan('c', websterTiming(y));
        return y.map((_, g) => groupStateAt(p, g, t)).filter((s) => s !== LIGHT_RED).length <= 1;
      },
    ));
  });

  it('một nhóm duy nhất thì luôn xanh', () => {
    expect(groupStateAt(makeFixedPlan('c', websterTiming([0.3])), 0, 17)).toBe(LIGHT_GREEN);
  });
});

// Ngã tư mẫu: hai cạnh vào từ Nam (hướng 0°) và từ Tây (hướng 90°). swap đảo thứ tự pha A/B.
function cross(id: string, lon: number, lat: number, swap: boolean) {
  const d = 0.0005;
  const nodes: NetNode[] = [
    { id, osmId: 1, lon, lat, signal: true, boundary: false },
    { id: `${id}s`, osmId: 2, lon, lat: lat - d, signal: false, boundary: false },
    { id: `${id}w`, osmId: 3, lon: lon - d, lat, signal: false, boundary: false },
  ];
  const e = (from: NetNode, name: string): NetEdge => ({
    id: `${from.id}>${id}`.replace('>', '-'), from: from.id, to: id, osmWayId: 1, name, highway: 'tertiary',
    lanes: name === 'Dọc' ? 2 : 1, speedKmh: 30, lengthM: 55, coords: [[from.lon, from.lat], [lon, lat]],
  });
  const edges = [e(nodes[1]!, 'Dọc'), e(nodes[2]!, 'Ngang')];
  const movements = edges.map((x) => ({ id: `${x.id}>out`, node: id, fromEdge: x.id, toEdge: 'out', turn: 'straight' as const }));
  const [ns, ew] = [[movements[0]!.id], [movements[1]!.id]];
  const phases: Phase[] = [
    { id: `${id}:A`, node: id, movements: swap ? ew : ns },
    { id: `${id}:B`, node: id, movements: swap ? ns : ew },
  ];
  return { nodes, edges, movements, phases };
}

function netOf(parts: Array<ReturnType<typeof cross>>): NetworkData {
  return {
    version: 1, area: 'thu', bbox: [105.8, 21, 105.9, 21.1],
    nodes: parts.flatMap((p) => p.nodes), edges: parts.flatMap((p) => p.edges),
    movements: parts.flatMap((p) => p.movements), phases: parts.flatMap((p) => p.phases),
  };
}

describe('clusterSignals', () => {
  it('trục: 0° và 180° cùng trục; 90° lệch 90°', () => {
    expect(axisDiff(axisOf([0, 180]), 0)).toBeLessThan(1e-9);
    expect(axisDiff(axisOf([90]), axisOf([0]))).toBeCloseTo(90, 9);
  });

  it('hai nút cách 20 m gộp một bộ điều khiển, pha cùng trục vào cùng nhóm dù tên A/B ngược nhau', () => {
    const net = netOf([cross('n1', 105.85, 21.03, false), cross('n2', 105.85019, 21.03, true), cross('n3', 105.852, 21.03, false)]);
    const ctrls = clusterSignals(net);
    expect(ctrls.map((c) => c.nodes)).toEqual([['n1', 'n2'], ['n3']]);
    expect(ctrls[0]!.groups).toEqual([['n1:A', 'n2:B'], ['n1:B', 'n2:A']]);
    expect(ctrls[0]!.id).toBe('c:n1');
  });

  it('criticalRatios: y = lưu lượng / (1.800 × số làn), lấy lớn nhất trong nhóm', () => {
    const net = netOf([cross('n1', 105.85, 21.03, false)]);
    const [ctrl] = clusterSignals(net);
    const flows = new Map([['n1s-n1>out', 1800], ['n1w-n1>out', 450]]);
    expect(criticalRatios(ctrl!, net, flows)).toEqual([0.5, 0.25]);
  });
});

describe('đèn khu Hồ Gươm', () => {
  const net = loadNetwork(networkJson as unknown);
  const ctrls = clusterSignals(net);

  it('28 nút có đèn gộp thành 24 bộ điều khiển với bán kính 40 m', () => {
    expect(net.nodes.filter((n) => n.signal)).toHaveLength(28);
    expect(ctrls).toHaveLength(24);
  });

  it('mọi pha thuộc đúng một nhóm của đúng một bộ điều khiển', () => {
    const all = ctrls.flatMap((c) => c.groups.flat());
    expect([...all].sort()).toEqual(net.phases.map((p) => p.id).sort());
  });
});
