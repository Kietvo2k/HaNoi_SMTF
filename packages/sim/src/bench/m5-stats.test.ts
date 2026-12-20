import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import { pickEmergencyPairs } from '../../scripts/m5-emergency.ts';
import { summarizeCi, tCrit975 } from '../../scripts/m5-stats.ts';

describe('thống kê cứu thương M5 vòng B', () => {
  it('tCrit975 đúng cho mọi bậc tự do, không rơi về 1,96 khi df > 10', () => {
    expect(tCrit975(1)).toBeCloseTo(12.706, 3);
    expect(tCrit975(9)).toBeCloseTo(2.262, 3);
    expect(tCrit975(10)).toBeCloseTo(2.228, 3);
    expect(tCrit975(19)).toBeCloseTo(2.093, 3);
    expect(tCrit975(30)).toBeCloseTo(2.042, 3);
    expect(tCrit975(59)).toBeGreaterThan(1.999);
    expect(tCrit975(59)).toBeLessThan(2.002);
    expect(tCrit975(120)).toBeGreaterThan(1.975);
    expect(tCrit975(120)).toBeLessThan(1.982);
    for (let df = 2; df <= 200; df++) expect(tCrit975(df)).toBeLessThan(tCrit975(df - 1));
    const s = summarizeCi([1, 2, 3, 4, 5])!;
    expect(s.n).toBe(5);
    expect(s.mean).toBe(3);
    expect(s.tCrit).toBeCloseTo(2.776, 3);
    expect(s.ci95[0]).toBeLessThan(s.mean);
    expect(s.ci95[1]).toBeGreaterThan(s.mean);
    expect(summarizeCi([])).toBeNull();
    expect(() => tCrit975(0)).toThrow();
    expect(() => tCrit975(2.5)).toThrow();
  });

  it('chọn tất định 3 cặp O–D biên đôi một khác from/to, đủ điều kiện khoảng cách/chi phí', () => {
    const net = loadNetwork(networkJson as unknown);
    const a = pickEmergencyPairs(net, networkJson);
    const b = pickEmergencyPairs(net, networkJson);
    expect(a).toEqual(b);
    expect(a).toHaveLength(3);
    expect(new Set(a.map((p) => p.fromNode)).size).toBe(3);
    expect(new Set(a.map((p) => p.toNode)).size).toBe(3);
    for (const p of a) {
      expect(p.distanceM).toBeGreaterThanOrEqual(420);
      expect(p.distanceM).toBeLessThanOrEqual(700);
      expect(p.costS).toBeGreaterThan(0);
      expect(p.costS).toBeLessThanOrEqual(140);
    }
    expect(a[0]).toMatchObject({ fromNode: 'n14233590011', toNode: 'n320410351' });
  });
});
