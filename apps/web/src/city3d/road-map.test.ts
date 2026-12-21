import { lonLatToLocal } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { edgeAt, displayArc, buildRoadMap, STOP_SETBACK_M } from './road-map.ts';

// Khung cục bộ quanh (105.8, 21.0); pháp tuyến phải của hướng Đông là phía Nam (y giảm).
const origin: [number, number] = [105.8, 21.0];
const lat = (n: number): number => 21.0 + n / 111_320;
const lon = (e: number): number => 105.8 + e / (111_320 * Math.cos((21.0 * Math.PI) / 180));
const ll = (e: number, n: number): [number, number] => [lon(e), lat(n)];

// Ngã tư chữ thập tại B(100, 0) có đèn; đường ngang 1 làn mỗi chiều (2 chiều), đường dọc cũng vậy.
function crossNet(opts: { oneWayAB?: boolean } = {}) {
  const nodes = [
    { id: 'a', lon: lon(0), lat: lat(0), signal: false },
    { id: 'b', lon: lon(100), lat: lat(0), signal: true },
    { id: 'c', lon: lon(200), lat: lat(0), signal: false },
    { id: 'n', lon: lon(100), lat: lat(100), signal: false },
    { id: 's', lon: lon(100), lat: lat(-100), signal: false },
  ];
  const e = (id: string, from: string, to: string, a: [number, number], b: [number, number], lanes = 1) => ({
    id, from, to, lanes, coords: [ll(...a), ll(...b)],
  });
  const edges = [
    e('ab', 'a', 'b', [0, 0], [100, 0]),
    ...(opts.oneWayAB ? [] : [e('ba', 'b', 'a', [100, 0], [0, 0])]),
    e('bc', 'b', 'c', [100, 0], [200, 0]),
    e('cb', 'c', 'b', [200, 0], [100, 0]),
    e('bn', 'b', 'n', [100, 0], [100, 100]),
    e('nb', 'n', 'b', [100, 100], [100, 0]),
    e('bs', 'b', 's', [100, 0], [100, -100]),
    e('sb', 's', 'b', [100, -100], [100, 0]),
  ];
  return { bbox: [origin[0], origin[1], origin[0] + 0.01, origin[1] + 0.01], nodes, edges };
}

describe('rút ngắn cạnh ở nút và ánh xạ vị trí xe (lớp hiển thị)', () => {
  const map = buildRoadMap(crossNet());
  const ab = map.byId.get('ab')!;
  const bc = map.byId.get('bc')!;

  it('khoảng rút = nửa bề rộng đường cắt ngang lớn nhất + 1 m (đường ngang 2 chiều 1 làn = 6,4 m → 4,2 m)', () => {
    expect(ab.s1).toBeCloseTo(4.2, 2);
    expect(ab.s0).toBe(0); // nút a không đèn, không phải giao lộ (chỉ 1 hướng)
    expect(bc.s0).toBeCloseTo(4.2, 2);
  });

  it('xe ở s = chiều dài cạnh tại nút đèn vẽ cách tâm nút ≥ khoảng rút + bề rộng vạch (đứng sau vạch dừng)', () => {
    const s = ab.s1!;
    const sd = displayArc(ab, ab.length);
    const p = edgeAt(ab, sd);
    const b = lonLatToLocal(origin, lon(100), lat(0));
    expect(Math.hypot(p.x - b[0], p.y - b[1])).toBeGreaterThanOrEqual(s + STOP_SETBACK_M - 0.05);
    expect(p.x).toBeCloseTo(100 - s - STOP_SETBACK_M, 2);
  });

  it('xe ở s = 0 cạnh sau nối liền với xe ở cuối cạnh trước (cùng tuyến thẳng)', () => {
    const endA = edgeAt(ab, displayArc(ab, ab.length));
    const startB = edgeAt(bc, displayArc(bc, 0));
    expect(Math.hypot(endA.x - startB.x, endA.y - startB.y)).toBeLessThan(1e-6);
  });

  it('đường một chiều rộng hơn (2 làn): khoảng rút theo bề rộng đường cắt ngang, không âm, không NaN', () => {
    const m = buildRoadMap(crossNet({ oneWayAB: true }));
    const e = m.byId.get('ab')!;
    expect(e.s1).toBeCloseTo(4.2, 2);
    for (const s of [-5, 0, e.length / 2, e.length, e.length + 5, Number.NaN]) {
      const p = edgeAt(e, displayArc(e, s));
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.hx) && Number.isFinite(p.hy)).toBe(true);
    }
  });

  it('tìm cạnh theo vị trí đầu xe kể cả khi lệch làn sang phải; ưu tiên cạnh đang đi', () => {
    // Đầu xe ở giữa cạnh ab, lệch phải (nam) 1,6 m, hướng Đông.
    const hit = map.locate(50, -1.6, 0);
    expect(hit?.edge.id).toBe('ab');
    expect(hit!.s).toBeCloseTo(50, 0);
    // Khi đã đi qua nút sang cạnh bc, ưu tiên cạnh cũ ab phải bị từ chối.
    const crossed = map.locate(104, -1.6, 0, 'ab');
    expect(crossed?.edge.id).toBe('bc');
    expect(crossed!.s).toBeCloseTo(4, 1);
    // Không nằm gần đường nào thì trả null (không NaN).
    expect(map.locate(500, 500, 0)).toBeNull();
  });
});
