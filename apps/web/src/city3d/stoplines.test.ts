import { lonLatToLocal } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { STOP_SETBACK_M } from './road-map.ts';
import { stopMarkSpecs, type NetLite } from './stoplines.ts';

// Gốc (105.8, 21.0); nút B ở 100 m phía Đông, đường chạy hướng Đông; đường cắt ngang (Bắc–Nam) rộng 1 làn mỗi chiều.
const origin: [number, number] = [105.8, 21.0];
const at = (e: number, n: number): [number, number] => {
  const lat = 21.0 + n / 110_574;
  const lon = 105.8 + e / (111_320 * Math.cos((21.0 * Math.PI) / 180));
  return [lon, lat];
};
const net = (signal: boolean, twoWay: boolean, lanes = 2): NetLite => ({
  bbox: [origin[0], origin[1], origin[0] + 0.01, origin[1] + 0.01],
  nodes: [
    { id: 'a', lon: at(0, 0)[0], lat: at(0, 0)[1], signal: false },
    { id: 'b', lon: at(100, 0)[0], lat: at(100, 0)[1], signal },
    { id: 'n', lon: at(100, 50)[0], lat: at(100, 50)[1], signal: false },
    { id: 's', lon: at(100, -50)[0], lat: at(100, -50)[1], signal: false },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', lanes, coords: [at(0, 0), at(100, 0)] },
    ...(twoWay ? [{ id: 'ba', from: 'b', to: 'a', lanes, coords: [at(100, 0), at(0, 0)] }] : []),
    // Đường cắt ngang 1 làn mỗi chiều: bề rộng 6,4 m → khoảng rút = 3,2 + 1 = 4,2 m.
    { id: 'bn', from: 'b', to: 'n', lanes: 1, coords: [at(100, 0), at(100, 50)] },
    { id: 'nb', from: 'n', to: 'b', lanes: 1, coords: [at(100, 50), at(100, 0)] },
    { id: 'bs', from: 'b', to: 's', lanes: 1, coords: [at(100, 0), at(100, -50)] },
    { id: 'sb', from: 's', to: 'b', lanes: 1, coords: [at(100, -50), at(100, 0)] },
  ],
});
const local = (lon: number, lat: number): [number, number] => lonLatToLocal(origin, lon, lat);
const CUT = 4.2;

describe('vạch dừng và vạch đi bộ tại nút có đèn (đặt sau khoảng rút nút giao)', () => {
  it('nút không đèn thì không có vạch', () => {
    expect(stopMarkSpecs(net(false, true))).toEqual([]);
  });
  it('vạch dừng đặt cách tâm nút đúng khoảng rút nút giao + nửa dải, rộng đúng các làn bên phải', () => {
    const marks = stopMarkSpecs(net(true, true, 2));
    const line = marks.find((m) => m.kind === 'line')!;
    const b = local(...at(100, 0));
    const xs = [line.a[0], line.b[0]];
    // Dải 4,2 … 4,6 m trước tâm nút: đầu xe dừng ở s = L (đã ánh xạ) nằm ngay sau vạch.
    expect(Math.max(...xs)).toBeLessThanOrEqual(b[0] - CUT + 1e-6);
    expect(Math.max(...xs)).toBeGreaterThan(b[0] - CUT - 0.5);
    // Đi hướng Đông, bên phải = phía Nam (y giảm): hai làn × 3,2 m
    const ys = [line.a[1] - b[1], line.b[1] - b[1]];
    expect(Math.max(...ys)).toBeLessThanOrEqual(0.01);
    expect(Math.min(...ys)).toBeCloseTo(-6.4, 1);
  });
  it('đường một chiều: vạch trải đối xứng quanh tim', () => {
    const line = stopMarkSpecs(net(true, false, 2)).find((m) => m.kind === 'line')!;
    const b = local(...at(100, 0));
    const ys = [line.a[1] - b[1], line.b[1] - b[1]].sort((p, q) => p - q);
    expect(ys[0]).toBeCloseTo(-3.2, 1);
    expect(ys[1]).toBeCloseTo(3.2, 1);
  });
  it('vạch dừng: song song hướng xe, nằm giữa vạch dừng và tâm nút (không bị xe dừng đè), trong bề rộng đường', () => {
    const marks = stopMarkSpecs(net(true, true, 2));
    const b = local(...at(100, 0));
    // Chỉ lấy vạch của hướng vào từ phía Tây (các hướng còn lại có vạch riêng ở phía Bắc/Nam).
    const stripes = marks.filter((m) => m.kind === 'zebra' && m.a[1] <= b[1] + 0.01 && m.b[1] <= b[1] + 0.01 && Math.max(m.a[0], m.b[0]) < b[0] - 0.4);
    expect(stripes.length).toBeGreaterThanOrEqual(6);
    for (const z of stripes) {
      expect(Math.max(z.a[0], z.b[0])).toBeLessThan(b[0] - 0.5);
      expect(Math.min(z.a[0], z.b[0])).toBeGreaterThan(b[0] - CUT);
      expect(Math.abs(z.a[1] - z.b[1])).toBeLessThan(0.05);
      expect(Math.min(z.a[1], z.b[1]) - b[1]).toBeGreaterThanOrEqual(-6.5);
    }
  });
  it('cả dải vạch dừng nằm trước khoảng lùi đầu xe (mép xa cách tâm nút < khoảng rút + khoảng lùi), để xe dừng không đè vạch', () => {
    const line = stopMarkSpecs(net(true, true, 2)).find((m) => m.kind === 'line')!;
    const b = local(...at(100, 0));
    // Đầu xe dừng ở cách tâm nút CUT + STOP_SETBACK_M; mép xa của dải rộng 0,4 m ở CUT + 0,4.
    const farEdge = b[0] - (line.a[0] + line.b[0]) / 2 + line.halfW;
    expect(farEdge).toBeCloseTo(CUT + 0.4, 3);
    expect(farEdge).toBeLessThan(CUT + STOP_SETBACK_M);
  });
});
