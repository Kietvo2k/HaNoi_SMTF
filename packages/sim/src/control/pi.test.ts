import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allocateInflow, createGatingState, gatingStep, inflowGreenRaw, inflowToGreen, nextActive, piStep,
  type GatingConfig, type GatewayGeometry, type PiParams,
} from './pi.ts';

const P: PiParams = { kP: 10, kI: 1, kc: 20, uMin: 20, uMax: 150 };

describe('piStep (công thức vận tốc, kẹp, chống bão hoà)', () => {
  it('ví dụ 2.A: 5 vector đơn vị', () => {
    expect(piStep(P, 100, 22, 24)).toBeCloseTo(76, 9);
    expect(piStep(P, 100, 18, 17)).toBeCloseTo(113, 9);
    expect(piStep(P, 148, 18, 17)).toBeCloseTo(150, 9);
    expect(piStep(P, 30, 20, 26)).toBeCloseTo(20, 9);
    expect(piStep(P, 120, 20, 20)).toBeCloseTo(120, 9);
  });

  it('ví dụ 2.B: lưu u đã kẹp nên hết kẹt không mang bộ nhớ thừa', () => {
    let u = 140;
    let kPrev = 15;
    for (let m = 0; m < 10; m++) { u = piStep(P, u, kPrev, 15); kPrev = 15; }
    expect(u).toBe(150); // lưu đã kẹp
    const next = piStep(P, u, 15, 26);
    expect(next).toBeCloseTo(34, 9);
  });

  it('ví dụ 2.C: bể chứa hội tụ; đối chứng không điều khiển tắc cứng', () => {
    const ra = (k: number): number => Math.max(0, 12 * k * (1 - k / 40));
    let k = 26;
    let kPrev = 26;
    let uPrev = 150;
    const us: number[] = [];
    const ks = [k];
    for (let t = 0; t < 60; t++) {
      const u = piStep(P, uPrev, kPrev, k);
      us.push(u);
      const kNext = k + (Math.min(150, u) - ra(k)) / 20;
      kPrev = k;
      uPrev = u;
      k = kNext;
      ks.push(k);
      if (t <= 3) expect(ks[t + 1]!).toBeCloseTo([27.74, 28.5816, 28.7794, 28.4908][t]!, 3);
    }
    expect(us[0]).toBeCloseTo(144, 9);
    expect(us[1]).toBeCloseTo(118.86, 9);
    expect(ks[17]!).toBeLessThanOrEqual(21);
    expect(ks[16]!).toBeGreaterThan(21);
    expect(ks[23]!).toBeLessThanOrEqual(20.4);
    expect(ks[22]!).toBeGreaterThan(20.4);
    let ku = 26;
    const unc: number[] = [ku];
    for (let t = 0; t < 6; t++) { ku = Math.min(40, ku + (150 - ra(ku)) / 20); unc.push(ku); }
    expect(unc[5]).toBeCloseTo(40, 9);
  });

  it('thuộc tính: kẹp, đơn điệu theo k và kPrev, cân bằng, anti-windup', () => {
    const arbP = fc.record({
      kP: fc.double({ min: 0, max: 100, noNaN: true }),
      kI: fc.double({ min: 0, max: 100, noNaN: true }),
      kc: fc.double({ min: 1, max: 80, noNaN: true }),
      uMin: fc.double({ min: 0, max: 100, noNaN: true }),
      uMax: fc.double({ min: 100, max: 500, noNaN: true }),
    });
    fc.assert(fc.property(arbP, fc.double({ min: 0, max: 500, noNaN: true }),
      fc.double({ min: 0, max: 120, noNaN: true }), fc.double({ min: 0, max: 120, noNaN: true }),
      (p, uPrev, a, b) => {
        const k1 = Math.min(a, b);
        const k2 = Math.max(a, b);
        const u = piStep(p, uPrev, 30, k1);
        expect(u).toBeGreaterThanOrEqual(p.uMin);
        expect(u).toBeLessThanOrEqual(p.uMax);
        expect(piStep(p, uPrev, 30, k1)).toBeGreaterThanOrEqual(piStep(p, uPrev, 30, k2));
        expect(piStep(p, uPrev, k1, 40)).toBeLessThanOrEqual(piStep(p, uPrev, k2, 40));
        const eq = Math.min(p.uMax, Math.max(p.uMin, uPrev));
        expect(piStep(p, eq, p.kc, p.kc)).toBeCloseTo(eq, 9);
        return true;
      }), { numRuns: 200, seed: 5 });
    fc.assert(fc.property(fc.integer({ min: 5, max: 50 }), (m) => {
      let u = 140;
      for (let i = 0; i < m; i++) u = piStep(P, u, 15, 15);
      expect(u).toBe(150);
      expect(piStep(P, u, 15, 26)).toBe(34);
      return true;
    }), { numRuns: 200, seed: 6 });
  });
});

describe('hysteresis, chia lưu lượng, đổi xanh', () => {
  it('bảng hysteresis 2.3 (k_c = 20, bật > 14, tắt < 12)', () => {
    let a = false;
    const out: boolean[] = [];
    for (const k of [13, 14, 14.1, 13, 12.5, 12, 11.9, 13, 14.1]) { a = nextActive(a, k, 20); out.push(a); }
    expect(out).toEqual([false, false, true, true, true, true, false, false, true]);
    fc.assert(fc.property(fc.double({ min: 5, max: 60, noNaN: true }), (kc) => {
      expect(nextActive(false, 0.6 * kc, kc)).toBe(false);
      expect(nextActive(false, 0.7 * kc, kc)).toBe(false);
      expect(nextActive(true, 0.6 * kc, kc)).toBe(true);
      expect(nextActive(true, 0.7 * kc, kc)).toBe(true);
      return true;
    }), { numRuns: 200, seed: 7 });
  });

  it('ví dụ 2.D: chia theo λ, đổi xanh và kẹp [gMin, gCap]; λ = 0 chia đều', () => {
    const gws = [{ nodeId: 'a', lambda: 30 }, { nodeId: 'b', lambda: 20 }, { nodeId: 'c', lambda: 10 }];
    const m = allocateInflow(30, gws);
    expect(m.get('a')).toBeCloseTo(15, 9);
    expect(m.get('b')).toBeCloseTo(10, 9);
    expect(m.get('c')).toBeCloseTo(5, 9);
    const eq = allocateInflow(30, gws.map((g) => ({ ...g, lambda: 0 })));
    expect(eq.get('a')).toBeCloseTo(10, 9);
    const geom = (nodeId: string, lanes: number): GatewayGeometry => ({ nodeId, cycleS: 60, lanes, gMin: 7, gCap: 45 });
    const g1 = inflowToGreen(m.get('a')!, geom('a', 1), 0.5, 60);
    const g2 = inflowToGreen(m.get('b')!, geom('b', 1), 0.5, 60);
    const g3 = inflowToGreen(m.get('c')!, geom('c', 2), 0.5, 60);
    expect([g1, g2, g3]).toEqual([30, 20, 7]);
    expect(inflowGreenRaw(m.get('c')!, geom('c', 2), 0.5, 60)).toBeCloseTo(5, 9);
    const sep = allocateInflow(30, gws.slice(0, 2));
    expect([...sep.values()].reduce((s, x) => s + x, 0)).toBeCloseTo(30, 9);
  });

  it('gatingStep: bật bumpless, giữ trục k_c, tắt trả null, kẹp xanh báo mã', () => {
    const cfg: GatingConfig = {
      kc: 20, kP: 10, kI: 1, uMin: 20, uMax: 150, on: 0.7, off: 0.6,
      gateways: [
        { nodeId: 'a', cycleS: 60, lanes: 1, gMin: 7, gCap: 45 },
        { nodeId: 'b', cycleS: 60, lanes: 1, gMin: 7, gCap: 45 },
      ],
    };
    const inflow = new Map([['a', 15], ['b', 10]]);
    let r = gatingStep(cfg, createGatingState(), { k: 13, inflowByNode: inflow, simTime: 60 });
    expect(r.state.active).toBe(false);
    expect(r.greenByNode).toBeNull();
    r = gatingStep(cfg, r.state, { k: 14.1, inflowByNode: inflow, simTime: 120 });
    expect(r.state.active).toBe(true);
    expect(r.state.u).toBeCloseTo(25, 9); // bumpless: tổng lưu lượng vào đo được
    expect(r.greenByNode!.get('a')).toBe(30);
    expect(r.greenByNode!.get('b')).toBe(20);
    r = gatingStep(cfg, r.state, { k: 17, inflowByNode: new Map([['a', 30], ['b', 1]]), simTime: 180 });
    // u = 25 + 10·(14,1 − 17) + 1·(20 − 17) = 25 − 29 + 3 = −1 → kẹp 20
    expect(r.state.u).toBe(20);
    expect(r.clamped).toEqual(['b']); // xanh vào nút b (1,3 s) nâng lên 7 s
    r = gatingStep(cfg, r.state, { k: 11.9, inflowByNode: inflow, simTime: 240 });
    expect(r.state.active).toBe(false);
    expect(r.greenByNode).toBeNull();
  });
});

describe('bể chứa tổng quát (hội tụ ±5% sau 30 chu kỳ)', () => {
  it('quét lưới 45 tổ hợp × 3 mức đầu và thuộc tính ngẫu nhiên', () => {
    for (const rho of [0.3, 0.4, 0.6, 0.8, 1.0]) {
      for (const kc of [8, 20, 40]) {
        for (const A of [5, 20, 100]) {
          for (const frac of [0.7, 1.0, 1.3]) {
            const peak = (rho * A * kc) / 2;
            const p: PiParams = { kP: 0.5 * A, kI: 0.05 * A, kc, uMin: 0.15 * peak, uMax: 1.25 * peak };
            let k = frac * kc;
            let kPrev = k;
            let u = p.uMax;
            for (let t = 0; t < 30; t++) {
              u = piStep(p, u, kPrev, k);
              const ra = rho * A * k * Math.max(0, 1 - k / (2 * kc));
              const next = k + (Math.min(1.25 * peak, u) - ra) / A;
              kPrev = k;
              k = next;
            }
            expect(Math.abs(k - kc) / kc, `ρ=${rho} kc=${kc} A=${A} frac=${frac} k=${k}`).toBeLessThanOrEqual(0.05);
          }
        }
      }
    }
  });
});
