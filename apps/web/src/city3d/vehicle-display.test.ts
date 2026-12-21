import { describe, expect, it } from 'vitest';
import { makeFrame } from '../sim/frames.ts';
import { buildRoadMap } from './road-map.ts';
import { sampleVehicles } from './vehicle-display.ts';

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
});
