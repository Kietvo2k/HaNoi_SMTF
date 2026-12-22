import { lonLatToLocal } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { makeFrame } from '../sim/frames.ts';
import { buildRoadMap } from './road-map.ts';
import { stopMarkSpecs } from './stoplines.ts';
import { sampleVehicles } from './vehicle-display.ts';
import { kindOf, MODEL_LENGTH_M, vehiclePose, type VehicleKind } from './vehicle-pose.ts';

const origin: [number, number] = [105.8, 21.0];
const lat = (n: number): number => 21.0 + n / 111_320;
const lon = (e: number): number => 105.8 + e / (111_320 * Math.cos((21.0 * Math.PI) / 180));
const ll = (e: number, n: number): [number, number] => [lon(e), lat(n)];

function crossNet() {
  const nodes = [
    { id: 'a', lon: lon(0), lat: lat(0), signal: false },
    { id: 'b', lon: lon(100), lat: lat(0), signal: true },
    { id: 'c', lon: lon(200), lat: lat(0), signal: false },
    { id: 'n', lon: lon(100), lat: lat(100), signal: false },
    { id: 's', lon: lon(100), lat: lat(-100), signal: false },
  ];
  const e = (id: string, from: string, to: string, a: [number, number], b: [number, number]) => ({
    id, from, to, lanes: 1, coords: [ll(...a), ll(...b)],
  });
  return {
    bbox: [origin[0], origin[1], origin[0] + 0.01, origin[1] + 0.01], nodes,
    edges: [e('ab', 'a', 'b', [0, 0], [100, 0]), e('ba', 'b', 'a', [100, 0], [0, 0]), e('bc', 'b', 'c', [100, 0], [200, 0]),
      e('cb', 'c', 'b', [200, 0], [100, 0]), e('bn', 'b', 'n', [100, 0], [100, 100]), e('nb', 'n', 'b', [100, 100], [100, 0]),
      e('bs', 'b', 's', [100, 0], [100, -100]), e('sb', 's', 'b', [100, -100], [100, 0])],
  };
}
const frame = (x: number, y: number, heading: number, t: number) =>
  makeFrame(t / 1000, 1, new Float32Array([7, x, y, heading, 1, 10]), t);

describe('ánh xạ vị trí xe khi vẽ qua nút giao (thuần)', () => {
  const map = buildRoadMap(crossNet());

  it('xe dừng ở cuối cạnh tại nút đèn được vẽ lùi sau vạch dừng (cách tâm nút ≥ khoảng rút)', () => {
    const cache = new Map<number, string>();
    const out = new Float32Array(6);
    const n = sampleVehicles({ prev: null, curr: frame(99.95, -1.6, 0, 0) }, 0, map, cache, out);
    expect(n).toBe(1);
    expect(out[1]).toBeLessThan(100 - 4.2 + 0.05);
    expect(out[2]).toBeCloseTo(-1.6, 3); // giữ độ lệch làn sang phải
    expect(cache.get(7)).toBe('ab');
  });

  it('xe đi qua nút sang cạnh sau vẫn đi mượt, không nhảy (nội suy giữa hai ảnh chụp)', () => {
    const cache = new Map<number, string>();
    const prev = frame(99.95, -1.6, 0, 0);
    const curr = frame(102, -1.6, 0, 100);
    const at0 = new Float32Array(6);
    sampleVehicles({ prev, curr }, 100, map, cache, at0);
    const at5 = new Float32Array(6);
    sampleVehicles({ prev, curr }, 150, map, cache, at5);
    const at1 = new Float32Array(6);
    sampleVehicles({ prev, curr }, 200, map, cache, at1);
    // Đầu xe thô đi 2,05 m; vị trí vẽ tiến đều và không bước nhảy lùi.
    expect(at5[1]!).toBeGreaterThan(at0[1]!);
    expect(at1[1]!).toBeGreaterThan(at5[1]!);
    expect(at1[1]! - at0[1]!).toBeLessThan(3.5);
    expect(Math.abs(at5[1]! - (at0[1]! + at1[1]!) / 2)).toBeLessThan(0.05);
    expect(cache.get(7)).toBe('bc');
  });

  it('xe ngoài mạng hoặc góc NaN vẫn vẽ ở toạ độ thô, không NaN', () => {
    const cache = new Map<number, string>();
    const out = new Float32Array(6);
    sampleVehicles({ prev: null, curr: frame(999, 999, Number.NaN, 0) }, 0, map, cache, out);
    expect(out[1]).toBe(999);
    expect(out[2]).toBe(999);
    expect(out[3]).toBe(0);
    expect(Array.from(out).every(Number.isFinite)).toBe(true);
  });

  it('xe dừng đèn: toàn bộ thân xe ở sau vạch dừng với mọi loại xe và lệch ngang xe máy (mũi xe cách tâm nút ≥ mép xa vạch dừng)', () => {
    const net = crossNet();
    const marks = stopMarkSpecs(net);
    const nodeB = lonLatToLocal(origin, net.nodes[1]!.lon, net.nodes[1]!.lat);
    // Vạch dừng của hướng vào từ phía Tây (cạnh ab): đoạn thẳng đứng nằm bên trái nút B.
    const line = marks.find((m) => m.kind === 'line'
      && Math.abs(m.a[0] - m.b[0]) < 0.1
      && (m.a[0] + m.b[0]) / 2 < nodeB[0] - 1)!;
    expect(line).toBeDefined();
    // Hướng cạnh ab: Đông (1, 0); dải vạch dừng rộng 2·halfW quanh x = midX.
    // Xe đi về phía Đông nên mép gần (phía xe) của dải là midX − halfW; toàn thân xe phải cách mép đó ≥ 0,5 m.
    const midX = (line.a[0] + line.b[0]) / 2;
    const nearEdge = midX - line.halfW;
    expect(midX).toBeLessThan(nodeB[0] - 4.2);
    // Những vạch đi bộ (zebra) phía trước vạch dừng, về phía nút.
    const zebra = marks.filter((m) => m.kind === 'zebra' && Math.abs(m.a[0] - m.b[0]) < 0.2 && Math.abs(m.a[1] - m.b[1]) > 1);
    expect(zebra.length).toBeGreaterThan(0);
    const zebraNearX = Math.max(...zebra.map((m) => Math.max(m.a[0], m.b[0])));
    expect(zebraNearX).toBeGreaterThan(nearEdge);

    const kinds: VehicleKind[] = ['moto', 'car', 'bus', 'truck', 'ambulance'];
    const findId = (k: VehicleKind): { id: number; cls: number; amb: Set<number> } => {
      for (let id = 1; id < 2000; id++) {
        for (const cls of [0, 1, 2]) {
          if (cls === 0 && k !== 'moto') continue;
          if (cls === 2 && k !== 'bus') continue;
          if (cls === 1 && (k === 'moto' || k === 'bus')) continue;
          const amb = new Set(k === 'ambulance' ? [id] : []);
          if (kindOf(cls, id, amb) === k) return { id, cls, amb };
        }
      }
      throw new Error(`không tìm được id cho ${k}`);
    };
    const lanes: Record<VehicleKind, number[]> = { moto: [-0.8, -2.4], car: [-1.6], bus: [-1.6], truck: [-1.6], ambulance: [-1.6] };
    for (const kind of kinds) {
      const { id, cls } = findId(kind);
      for (const north of lanes[kind]) {
        for (const scale of [1, 1.6]) {
          const cache = new Map<number, string>();
          const out = new Float32Array(6);
          // Sim dừng đầu xe cách cuối cạnh STOP_EPS 0,05 m, lệch sang làn phải (phía Nam, y giảm).
          const curr = makeFrame(0, 1, new Float32Array([id, 99.95, north, 0, cls, 0]), 0);
          sampleVehicles({ prev: null, curr }, 0, map, cache, out);
          expect(cache.get(id)).toBe('ab');
          const pose = vehiclePose(out[1]!, out[2]!, out[3]!, kind, scale);
          const half = (MODEL_LENGTH_M[kind] * scale) / 2;
          const frontX = pose.x + Math.cos(out[3]!) * half;
          const frontN = -pose.z + Math.sin(out[3]!) * half;
          const gap = nearEdge - frontX;
          expect(gap, `${kind} lệch ${north} tỉ lệ ${scale}: hở mép gần vạch ${gap.toFixed(2)} m`).toBeGreaterThanOrEqual(0.5 - 1e-6);
          expect(frontX, `${kind} không đè vạch đi bộ`).toBeLessThan(zebraNearX - 0.5);
          expect(gap + 0.4, `${kind} không đè thân lên dải vạch`).toBeGreaterThan(0.9);
          expect(Number.isFinite(frontX) && Number.isFinite(frontN)).toBe(true);
        }
      }
    }
  });

  it('xe qua nút với mọi loại xe vẫn đi mượt, tiến đều, không NaN', () => {
    const kinds: VehicleKind[] = ['moto', 'car', 'bus', 'truck', 'ambulance'];
    for (const kind of kinds) {
      let id = 1;
      let cls = 1;
      for (; id < 2000; id++) {
        if (kind === 'moto') { cls = 0; if (kindOf(0, id, new Set()) === 'moto') break; }
        else if (kind === 'bus') { cls = 2; if (kindOf(2, id, new Set()) === 'bus') break; }
        else if (kind === 'ambulance') { cls = 1; if (kindOf(1, id, new Set([id])) === 'ambulance') break; }
        else { cls = 1; if (kindOf(1, id, new Set()) === kind) break; }
      }
      const cache = new Map<number, string>();
      const prev = makeFrame(0, 1, new Float32Array([id, 99.95, -1.6, 0, cls, 5]), 0);
      const curr = makeFrame(0.1, 1, new Float32Array([id, 102, -1.6, 0, cls, 5]), 100);
      const xs: number[] = [];
      for (const now of [100, 150, 200]) {
        const out = new Float32Array(6);
        sampleVehicles({ prev, curr }, now, map, cache, out);
        expect(Array.from(out).every(Number.isFinite)).toBe(true);
        xs.push(out[1]!);
      }
      expect(xs[1]!).toBeGreaterThan(xs[0]!);
      expect(xs[2]!).toBeGreaterThan(xs[1]!);
      expect(xs[2]! - xs[0]!).toBeLessThan(3.5);
    }
  });
});
