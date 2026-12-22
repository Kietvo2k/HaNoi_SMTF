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

const gapAlong = (ahead: SpacingItem, behind: SpacingItem): number => {
  const tx = Math.cos(behind.heading);
  const ty = Math.sin(behind.heading);
  const fwd = (ahead.x - behind.x) * tx + (ahead.north - behind.north) * ty;
  return fwd - (MODEL_LENGTH_M[ahead.kind] * ahead.scale) / 2 - (MODEL_LENGTH_M[behind.kind] * behind.scale) / 2;
};

describe('không để hai xe khác nhau vẽ chồng hình', () => {
  it('hai xe máy trùng vị trí: đẩy lùi xe sau theo id (tất định, không phụ thuộc thứ tự đầu vào), có khoảng hở ≥ 0,5 m', () => {
    const run = (order: number[]): Map<number, SpacingItem> => {
      const items = order.map((id) => item(id, 'moto', 10, -5, 0.4));
      resolveSpacing(items);
      return new Map(items.map((v) => [v.id, v]));
    };
    const a = run([10, 11]);
    const b = run([11, 10]);
    for (const id of [10, 11]) {
      expect(a.get(id)!.x).toBeCloseTo(b.get(id)!.x, 6);
      expect(a.get(id)!.north).toBeCloseTo(b.get(id)!.north, 6);
    }
    // id nhỏ ở trước giữ nguyên, id lớn lùi lại phía sau.
    expect(a.get(10)!.x).toBeCloseTo(10, 6);
    expect(a.get(10)!.north).toBeCloseTo(-5, 6);
    expect(gapAlong(a.get(10)!, a.get(11)!)).toBeGreaterThanOrEqual(0.5 - 1e-4);
    expect(overlap(a.get(10)!, a.get(11)!)).toBe(false);
    // Gọi lại trên cùng vị trí đã tách thì không nhảy thêm.
    const again = [...a.values()].map((v) => ({ ...v }));
    resolveSpacing(again);
    expect(again.find((v) => v.id === 11)!.x).toBeCloseTo(a.get(11)!.x, 6);
    expect(again.find((v) => v.id === 10)!.x).toBeCloseTo(a.get(10)!.x, 6);
  });

  it('khoảng hở hàng chờ trong làn: đẩy lùi xe sau, giữ ≥ 1,0 m (xe máy ≥ 0,5 m), theo chiều dài thật từng loại', () => {
    const pairs: Array<[VehicleKind, VehicleKind, number]> = [
      ['car', 'car', 1.0], ['car', 'truck', 1.0], ['bus', 'car', 1.0], ['ambulance', 'car', 1.0], ['truck', 'bus', 1.0],
      ['moto', 'moto', 0.5], ['car', 'moto', 0.5], ['moto', 'car', 0.5],
    ];
    for (const [frontKind, backKind, minGap] of pairs) {
      for (const scale of [1, 1.6]) {
        for (const heading of [0, 0.7, Math.PI / 2, Math.PI]) {
          const items = [item(1, frontKind, 20, -5, heading, scale), item(2, backKind, 20, -5, heading, scale)];
          resolveSpacing(items);
          const [front, back] = items;
          expect(front!.x, `${frontKind} đứng yên`).toBeCloseTo(20, 6);
          expect(front!.north, `${frontKind} đứng yên`).toBeCloseTo(-5, 6);
          expect(gapAlong(front!, back!), `${frontKind}→${backKind} tỉ lệ ${scale}`).toBeGreaterThanOrEqual(minGap - 1e-4);
          const rev = [item(2, backKind, 20, -5, heading, scale), item(1, frontKind, 20, -5, heading, scale)];
          resolveSpacing(rev);
          const b2 = rev.find((v) => v.id === 2)!;
          const f2 = rev.find((v) => v.id === 1)!;
          expect(b2.x).toBeCloseTo(back!.x, 5);
          expect(b2.north).toBeCloseTo(back!.north, 5);
          expect(f2.x).toBeCloseTo(front!.x, 5);
        }
      }
    }
  });

  it('hàng chờ nhiều xe sát nhau: mọi cặp liên tiếp đủ khoảng hở, xe đầu không bị đẩy, gọi lại không nhảy', () => {
    const kinds: VehicleKind[] = ['car', 'moto', 'car', 'truck', 'bus'];
    const items = kinds.map((k, i) => item(i + 1, k, 50, 10, 1.1, 1));
    resolveSpacing(items);
    expect(items[0]!.x).toBeCloseTo(50, 6);
    for (let i = 1; i < items.length; i++) {
      const minGap = items[i - 1]!.kind === 'moto' || items[i]!.kind === 'moto' ? 0.5 : 1.0;
      expect(gapAlong(items[i - 1]!, items[i]!), `cặp ${i}`).toBeGreaterThanOrEqual(minGap - 1e-4);
    }
    for (let i = 1; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) expect(overlap(items[i]!, items[j]!), `cặp ${i}/${j}`).toBe(false);
    }
    const copy = items.map((v) => ({ ...v }));
    resolveSpacing(copy);
    for (let i = 0; i < items.length; i++) {
      expect(copy[i]!.x).toBeCloseTo(items[i]!.x, 5);
      expect(copy[i]!.north).toBeCloseTo(items[i]!.north, 5);
    }
  });

  it('xe sau gần xe trước (chưa chồng thân) vẫn được nới tới khoảng hở tối thiểu; khác làn thì không đẩy', () => {
    // Hai ô tô cùng hướng Đông (+x): id1 ở trước (x=10), id2 ở sau (x=5), hở = 5,0 − 4,4 = 0,6 m < 1,0 m → nới xe sau.
    const items = [item(1, 'car', 10, 0), item(2, 'car', 5, 0)];
    resolveSpacing(items);
    expect(items[0]!.x).toBeCloseTo(10, 6);
    expect(items[1]!.x).toBeCloseTo(10 - 4.4 - 1.0, 5);
    expect(gapAlong(items[0]!, items[1]!)).toBeGreaterThanOrEqual(1.0 - 1e-4);
    // Cùng tiến độ nhưng lệch làn ngang 3,2 m: giữ nguyên.
    const lanes = [item(3, 'car', 0, 0), item(4, 'car', 0, 3.2)];
    resolveSpacing(lanes);
    expect(lanes[0]!.north).toBeCloseTo(0, 6);
    expect(lanes[1]!.north).toBeCloseTo(3.2, 6);
    expect(lanes[0]!.x).toBeCloseTo(0, 6);
    expect(lanes[1]!.x).toBeCloseTo(0, 6);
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
