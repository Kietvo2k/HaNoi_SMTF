import type { NetEdge, NetNode, NetworkData } from '@smtf/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import { makeGridNetwork } from '../testing/grid-network.ts';
import { bprTime, fillEdgeCosts } from './bpr.ts';
import { buildRoutingGraph } from './graph.ts';
import { createHolt, holtForecast, holtUpdate, resetHoltEdge } from './holt.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });

function tinyNet(over: Partial<NetEdge> = {}): NetworkData {
  const a: NetNode = { id: 'a', osmId: 1, lon: 105.85, lat: 21.03, signal: false, boundary: false };
  const b: NetNode = { id: 'b', osmId: 2, lon: 105.851, lat: 21.03, signal: false, boundary: false };
  const edge: NetEdge = {
    id: 'e1', from: 'a', to: 'b', osmWayId: 1, name: 'Thử', highway: 'tertiary',
    lanes: 1, speedKmh: 36, lengthM: 110, coords: [[a.lon, a.lat], [b.lon, b.lat]],
    ...over,
  };
  return { version: 1, area: 'thu', bbox: [105.84, 21.02, 105.86, 21.04], nodes: [a, b], edges: [edge], movements: [], phases: [] };
}

describe('buildRoutingGraph', () => {
  it('dựng đồ thị CSR trên lưới, chỉ số cạnh/chuyển động khớp dữ liệu gốc', () => {
    const g = buildRoutingGraph(grid);
    expect(g.nodeCount).toBe(21);
    expect(g.edgeCount).toBe(48);
    expect(g.edgeId).toEqual(grid.edges.map((e) => e.id));
    expect(g.t0[0]).toBeCloseTo(g.lengthM[0]! / 10, 10);
    expect(g.lengthM[0]).toBeGreaterThan(99);
    expect(g.capacityPcu[0]).toBeCloseTo(2 * grid.edges[0]!.lengthM * 0.08, 10);
    expect(g.vMaxMps).toBeCloseTo(10, 10);
    expect(g.succStart[0]).toBe(0);
    expect(g.succStart[g.edgeCount]).toBe(grid.movements.length);
    let total = 0;
    for (let e = 0; e < g.edgeCount; e++) total += g.succStart[e + 1]! - g.succStart[e]!;
    expect(total).toBe(grid.movements.length);
  });

  it('mã hoá turn và giữ chỉ số movement gốc', () => {
    const g = buildRoutingGraph(grid);
    const mIndex = grid.movements.findIndex((m) => m.turn === 'straight');
    let found = false;
    for (let e = 0; e < g.edgeCount; e++) {
      for (let k = g.succStart[e]!; k < g.succStart[e + 1]!; k++) {
        if (g.succMove[k] === mIndex) {
          found = true;
          expect(g.succTurn[k]).toBe(0);
          expect(grid.movements[mIndex]!.fromEdge).toBe(grid.edges[e]!.id);
        }
      }
    }
    expect(found).toBe(true);
  });

  it('dựng được trên mạng Hồ Gươm thật (793 cạnh, 1.145 chuyển động)', () => {
    const g = buildRoutingGraph(networkJson as unknown as NetworkData);
    expect(g.edgeCount).toBe(793);
    expect(g.nodeCount).toBe(459);
    let total = 0;
    for (let e = 0; e < g.edgeCount; e++) total += g.succStart[e + 1]! - g.succStart[e]!;
    expect(total).toBe(1145);
    expect(g.vMaxMps).toBeGreaterThan(10);
    for (let e = 0; e < g.edgeCount; e++) expect(g.t0[e]!).toBeGreaterThan(0);
  });

  it('từ chối dữ liệu vi phạm điều kiện admissible', () => {
    expect(() => buildRoutingGraph(tinyNet({ speedKmh: 0 }))).toThrow('Đồ thị dò đường');
    // toạ độ cách > 110 m nhưng lengthM = 50 m: đoạn cong ngắn hơn dây cung
    expect(() => buildRoutingGraph(tinyNet({ lengthM: 50, coords: [[105.85, 21.03], [105.852, 21.03]] }))).toThrow('dây cung');
    const net = tinyNet();
    net.movements = [{ id: 'x', node: 'b', fromEdge: 'e1', toEdge: 'khong-co', turn: 'straight' }];
    expect(() => buildRoutingGraph(net)).toThrow('Đồ thị dò đường');
  });
});

describe('BPR', () => {
  it('khớp bảng tính tay t₀ = 30 s, c = 50 PCU', () => {
    const rows: Array<[number, number]> = [
      [0, 30], [25, 30.28125], [50, 34.5], [75, 52.78125], [100, 102], [150, 394.5], [200, 394.5],
    ];
    for (const [v, want] of rows) expect(bprTime(30, v, 50)).toBeCloseTo(want, 10);
  });

  it('đơn điệu tăng, t(0) = t₀, t(c) = 1,15·t₀, luôn ≥ t₀', () => {
    fc.assert(fc.property(
      fc.double({ min: 0, max: 500, noNaN: true }),
      fc.double({ min: 0.1, max: 500, noNaN: true }),
      fc.double({ min: 0, max: 200, noNaN: true }),
      (t0, c, v) => {
        const t = bprTime(t0, v, c);
        return t >= t0 && bprTime(t0, v + 1, c) >= t && Number.isFinite(t);
      },
    ));
    expect(bprTime(30, 0, 50)).toBe(30);
    expect(bprTime(30, 50, 50)).toBeCloseTo(34.5, 10);
  });

  it('hệ số kẹt cứu thương: weight 0,2 vẫn ≥ t₀ và nhỏ hơn BPR thường khi v > c', () => {
    const normal = bprTime(30, 100, 50);
    const amb = bprTime(30, 100, 50, { congestionWeight: 0.2 });
    expect(amb).toBeGreaterThanOrEqual(30);
    expect(amb).toBeLessThan(normal);
    expect(amb).toBeCloseTo(30 * (1 + 0.2 * 0.15 * 16), 10);
  });

  it('từ chối c ≤ 0, v < 0 hoặc giá trị không hữu hạn', () => {
    expect(() => bprTime(30, 10, 0)).toThrow('BPR');
    expect(() => bprTime(30, 10, -1)).toThrow('BPR');
    expect(() => bprTime(30, -1, 50)).toThrow('BPR');
    expect(() => bprTime(Number.NaN, 1, 50)).toThrow('BPR');
  });

  it('fillEdgeCosts điền theo từng cạnh với c = lanes·lengthM·0,08', () => {
    const g = buildRoutingGraph(grid);
    const out = new Float64Array(g.edgeCount);
    const forecast = new Float64Array(g.edgeCount);
    forecast[0] = g.capacityPcu[0]!;
    fillEdgeCosts(g, forecast, out);
    expect(out[0]).toBeCloseTo(g.t0[0]! * 1.15, 10);
    expect(out[1]).toBeCloseTo(g.t0[1]!, 10);
    expect(() => fillEdgeCosts(g, new Float64Array(2), out)).toThrow();
  });
});

describe('Holt', () => {
  const P = { alpha: 0.4, beta: 0.2, phi: 1 };
  const series = [10, 12, 15, 14, 18, 20];

  it('khớp ví dụ tính tay t = 6 (α = 0,4; β = 0,2; φ = 1)', () => {
    const s = createHolt(1);
    const y = new Float64Array(1);
    for (const v of series) {
      y[0] = v;
      holtUpdate(s, y, P);
    }
    expect(s.level[0]).toBeCloseTo(19.7322752, 10);
    expect(s.trend[0]).toBeCloseTo(1.96772864, 10);
    const out = new Float64Array(1);
    const cap = Float64Array.of(100);
    holtForecast(s, 1, P, cap, out);
    expect(out[0]).toBeCloseTo(21.70000384, 10);
    holtForecast(s, 8, P, cap, out);
    expect(out[0]).toBeCloseTo(35.47410432, 10);
  });

  it('khớp biến thể giảm chấn φ = 0,9', () => {
    const p = { alpha: 0.4, beta: 0.2, phi: 0.9 };
    const s = createHolt(1);
    const y = new Float64Array(1);
    for (const v of series) {
      y[0] = v;
      holtUpdate(s, y, p);
    }
    expect(s.level[0]).toBeCloseTo(18.9661067, 6);
    expect(s.trend[0]).toBeCloseTo(1.4283151, 6);
    const out = new Float64Array(1);
    holtForecast(s, 8, p, Float64Array.of(100), out);
    expect(out[0]).toBeCloseTo(26.2873574, 6);
  });

  it('một mẫu thì b = 0; chuỗi hằng cho dự báo hằng; chuỗi tuyến tính cho dự báo tuyến tính', () => {
    const s = createHolt(1);
    const y = new Float64Array(1);
    y[0] = 7;
    holtUpdate(s, y, P);
    expect(s.samples[0]).toBe(1);
    expect(s.trend[0]).toBe(0);
    for (let k = 0; k < 5; k++) holtUpdate(s, y, P);
    const out = new Float64Array(1);
    holtForecast(s, 8, P, Float64Array.of(100), out);
    expect(out[0]).toBeCloseTo(7, 10);
    const lin = createHolt(1);
    for (let t = 1; t <= 6; t++) {
      y[0] = 3 + 5 * t;
      holtUpdate(lin, y, P);
    }
    holtForecast(lin, 4, P, Float64Array.of(100), out);
    expect(out[0]).toBeCloseTo(3 + 5 * 10, 10);
  });

  it('chặn dự báo vào [0, 3c]; cạnh vừa mở lại thì đặt lại bộ lọc', () => {
    const s = createHolt(1);
    const y = new Float64Array(1);
    for (let k = 0; k < 5; k++) {
      y[0] = 10 + 20 * k;
      holtUpdate(s, y, P);
    }
    const out = new Float64Array(1);
    holtForecast(s, 8, P, Float64Array.of(10), out);
    expect(out[0]).toBe(30);
    y[0] = 0;
    holtUpdate(s, y, P);
    resetHoltEdge(s, 0);
    expect(s.samples[0]).toBe(0);
    holtUpdate(s, y, P);
    holtForecast(s, 8, P, Float64Array.of(10), out);
    expect(out[0]).toBe(0);
  });

  it('thuần và từ chối mẫu âm/NaN', () => {
    const run = (): number => {
      const s = createHolt(2);
      const y = Float64Array.of(4, 9);
      holtUpdate(s, y, P);
      holtUpdate(s, Float64Array.of(6, 7), P);
      const out = new Float64Array(2);
      holtForecast(s, 3, P, Float64Array.of(100, 100), out);
      return out[0]! + out[1]!;
    };
    expect(run()).toBe(run());
    expect(() => holtUpdate(createHolt(1), Float64Array.of(-1), P)).toThrow('Holt');
    expect(() => holtUpdate(createHolt(1), Float64Array.of(Number.NaN), P)).toThrow('Holt');
  });
});
