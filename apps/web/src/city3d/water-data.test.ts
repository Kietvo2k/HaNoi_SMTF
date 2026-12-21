import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBankField, sampleBankField } from './bank-field.ts';
import type { CityPoly, CityRoad } from './city-types.ts';
import { isRiverPoly } from './river.ts';
import { inRing } from './spatial.ts';
import { VIEWS } from './views.ts';

const load = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../../../../data/hoan-kiem/city/${name}`, import.meta.url), 'utf8')) as T;
const water = load<CityPoly[]>('water.json');
const roads = load<CityRoad[]>('roads.json');

const inPoly = (x: number, y: number, p: CityPoly): boolean => {
  if (!inRing(x, y, p.p[0]!)) return false;
  for (let h = 1; h < p.p.length; h++) if (inRing(x, y, p.p[h]!)) return false;
  return true;
};
const waterAt = (x: number, y: number): CityPoly | null => water.find((w) => inPoly(x, y, w)) ?? null;

/** Các đoạn cầu Long Biên đi qua mặt nước: [điểm đầu, điểm cuối, dài (m), điểm giữa]. */
function bridgeWaterRuns(): Array<{ a: [number, number]; b: [number, number]; len: number; mid: [number, number] }> {
  const br = roads.find((r) => r.b === 1 && /Long Biên/.test(r.n ?? '') && r.k === 'rail');
  expect(br).toBeDefined();
  const p = br!.p;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i + 1 < p.length; i += 2) pts.push([p[i]!, p[i + 1]!]);
  const runs: Array<{ a: [number, number]; b: [number, number]; len: number; mid: [number, number] }> = [];
  let cur: { a: [number, number]; last: [number, number]; len: number } | null = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[i + 1]!;
    const seg = Math.hypot(bx - ax, by - ay);
    for (let s = 0; s <= seg; s += 2) {
      const t = s / seg;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const wet = waterAt(x, y) !== null;
      if (wet) {
        if (!cur) cur = { a: [x, y], last: [x, y], len: 0 };
        else { cur.len += 2; cur.last = [x, y]; }
      } else if (cur) {
        runs.push({ a: cur.a, b: cur.last, len: cur.len, mid: [(cur.a[0] + cur.last[0]) / 2, (cur.a[1] + cur.last[1]) / 2] });
        cur = null;
      }
    }
  }
  if (cur) runs.push({ a: cur.a, b: cur.last, len: cur.len, mid: [(cur.a[0] + cur.last[0]) / 2, (cur.a[1] + cur.last[1]) / 2] });
  return runs.filter((r) => r.len >= 10);
}

describe('nước Sông Hồng dưới cầu Long Biên (dữ liệu thật)', () => {
  it('phủ đúng lòng chính và lạch phụ, cả hai đều là mặt nước sông (phù sa)', () => {
    const runs = bridgeWaterRuns();
    expect(runs.length).toBeGreaterThanOrEqual(2);
    const widths = runs.map((r) => r.len).sort((a, b) => b - a);
    expect(widths[0]).toBeGreaterThanOrEqual(300); // lòng chính rộng vài trăm mét
    expect(widths[1]).toBeGreaterThanOrEqual(20); // lạch phụ phía tây
    for (const r of runs) {
      const w = waterAt(...r.mid);
      expect(w).not.toBeNull();
      expect(isRiverPoly(w!)).toBe(true);
    }
  });

  it('góc cận cầu Long Biên nhắm vào lòng chính (trong polygon nước sông, gần tim cầu), không nhắm lạch hẹp', () => {
    const runs = bridgeWaterRuns();
    const target = VIEWS['cau-long-bien'].fallback;
    const w = waterAt(...target);
    expect(w).not.toBeNull();
    expect(isRiverPoly(w!)).toBe(true);
    // Điểm nhìn nằm trên đoạn cầu cắt lòng chính (không lọt sang lạch phụ hẹp).
    expect(runs.some((r) => r.len >= 300 && Math.hypot(target[0] - r.mid[0], target[1] - r.mid[1]) < 200)).toBe(true);
    // Điểm nhìn còn phải ở giữa nước (cách bờ/đảo đủ xa), không lọt vào đảo/bãi giữa (lỗ của polygon).
    const box = { x0: target[0] - 400, y0: target[1] - 400, x1: target[0] + 400, y1: target[1] + 400 };
    expect(sampleBankField(buildBankField(water, box, 8), target[0], target[1])).toBeGreaterThan(80);
  });

  it('lạch phụ vẫn có lõi nước (không bị tô kín thành cát ở giữa)', () => {
    const runs = bridgeWaterRuns().filter((r) => r.len < 120);
    expect(runs.length).toBeGreaterThanOrEqual(1);
    const mid = runs[0]!.mid;
    const f = buildBankField(water, { x0: mid[0] - 150, y0: mid[1] - 150, x1: mid[0] + 150, y1: mid[1] + 150 }, 8);
    expect(sampleBankField(f, mid[0], mid[1])).toBeGreaterThan(10);
  });
});
