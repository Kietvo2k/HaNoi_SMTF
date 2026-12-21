import { describe, expect, it } from 'vitest';
import { MODEL_LENGTH_M, type VehicleKind } from './vehicle-pose.ts';
import { resolveSpacing, VEHICLE_WIDTH_M, type SpacingItem } from './vehicle-spacing.ts';
import { rand01 } from './rand.ts';

const half = (it: SpacingItem): [number, number] => [
  (MODEL_LENGTH_M[it.kind] * it.scale) / 2,
  (VEHICLE_WIDTH_M[it.kind] * it.scale) / 2,
];

/** Hai hình chữ nhật có hướng (OBB) có giao nhau không — kiểm độc lập bằng định lý trục tách. */
function overlap(a: SpacingItem, b: SpacingItem): boolean {
  const [la, wa] = half(a);
  const [lb, wb] = half(b);
  const ta: [number, number] = [Math.cos(a.heading), Math.sin(a.heading)];
  const na: [number, number] = [-ta[1], ta[0]];
  const tb: [number, number] = [Math.cos(b.heading), Math.sin(b.heading)];
  const nb: [number, number] = [-tb[1], tb[0]];
  const dx = b.x - a.x;
  const dy = b.north - a.north;
  for (const [ax, ay] of [ta, na, tb, nb]) {
    const ra = la * Math.abs(ta[0] * ax + ta[1] * ay) + wa * Math.abs(na[0] * ax + na[1] * ay);
    const rb = lb * Math.abs(tb[0] * ax + tb[1] * ay) + wb * Math.abs(nb[0] * ax + nb[1] * ay);
    if (Math.abs(dx * ax + dy * ay) > ra + rb + 1e-6) return false;
  }
  return true;
}

const item = (id: number, kind: VehicleKind, x: number, north: number, heading = 0, scale = 1): SpacingItem =>
  ({ id, kind, x, north, heading, scale });

describe('không để hai xe khác nhau vẽ chồng hình', () => {
  it('hai xe máy trùng vị trí: tách ngang trong làn, tất định theo id, không phụ thuộc thứ tự đầu vào', () => {
    const run = (order: number[]): Map<number, SpacingItem> => {
      const items = order.map((id) => item(id, 'moto', 10, -5));
      resolveSpacing(items);
      return new Map(items.map((v) => [v.id, v]));
    };
    const a = run([10, 11]);
    const b = run([11, 10]);
    expect(a.get(10)!.x).toBeCloseTo(b.get(10)!.x, 6);
    expect(a.get(10)!.north).toBeCloseTo(b.get(10)!.north, 6);
    expect(a.get(11)!.north).toBeCloseTo(b.get(11)!.north, 6);
    expect(overlap(a.get(10)!, a.get(11)!)).toBe(false);
    // Lệch ngang trong làn: không đẩy quá nửa làn (1,6 m) khỏi tâm hàng.
    const lat = Math.abs(a.get(10)!.north - a.get(11)!.north);
    expect(lat).toBeGreaterThanOrEqual(VEHICLE_WIDTH_M.moto);
    expect(lat).toBeLessThanOrEqual(1.6 * 2);
  });

  it('hai ô tô cùng làn quá gần: khoảng cách tâm theo hướng đi ≥ chiều dài xe', () => {
    const items = [item(1, 'car', 0, 0, 0.4), item(2, 'car', 2.2, 0.7, 0.4)];
    resolveSpacing(items);
    const a = items[0]!;
    const b = items[1]!;
    expect(overlap(a, b)).toBe(false);
    expect(Math.hypot(b.x - a.x, b.north - a.north)).toBeGreaterThanOrEqual(MODEL_LENGTH_M.car);
  });

  it('xe lớn (buýt) cạnh ô tô ở hai làn, phóng đại 1,6 lần: tách không chồng, không NaN', () => {
    const items = [item(3, 'bus', 0, 0, 0.3, 1.6), item(4, 'car', 4, 2.6, 0.3, 1.6)];
    resolveSpacing(items);
    expect(overlap(items[0]!, items[1]!)).toBe(false);
    for (const v of items) expect(Number.isFinite(v.x) && Number.isFinite(v.north)).toBe(true);
  });

  it('đám xe đông đủ loại: sau khi tách không còn cặp nào chồng hình, tất định', () => {
    const make = (): SpacingItem[] => {
      const kinds: VehicleKind[] = ['moto', 'moto', 'moto', 'car', 'car', 'bus', 'truck', 'ambulance'];
      const out: SpacingItem[] = [];
      for (let i = 0; i < 70; i++) {
        const x = rand01(i, 11) * 100;
        const north = rand01(i, 12) * 60;
        const heading = Math.floor(rand01(i, 13) * 4) * (Math.PI / 2);
        const scale = 1 + rand01(i, 14) * 0.6;
        out.push(item(i, kinds[i % kinds.length]!, x, north, heading, scale));
      }
      return out;
    };
    const a = make();
    resolveSpacing(a);
    const b = make().reverse();
    resolveSpacing(b);
    const bById = new Map(b.map((v) => [v.id, v]));
    for (const v of a) {
      expect(v.x).toBeCloseTo(bById.get(v.id)!.x, 6);
      expect(v.north).toBeCloseTo(bById.get(v.id)!.north, 6);
      expect(Number.isFinite(v.x) && Number.isFinite(v.north)).toBe(true);
    }
    for (let i = 0; i < a.length; i++) {
      for (let j = i + 1; j < a.length; j++) {
        expect(overlap(a[i]!, a[j]!), `cặp ${a[i]!.id}/${a[j]!.id}`).toBe(false);
      }
    }
  });
});
