import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { emergencyEdgeCost, preemptionThresholdS, shouldRequest } from './emergency.ts';

describe('chi phí cạnh cho xe cứu thương (BPR giảm trọng số kẹt)', () => {
  it('ví dụ 3.A: v/c = 1, 2, 3 (trần 2); ω = 0 ⇒ t₀', () => {
    expect(emergencyEdgeCost(20, 1)).toBeCloseTo(20.75, 9);
    expect(emergencyEdgeCost(20, 1, 1)).toBeCloseTo(23, 9);
    expect(emergencyEdgeCost(20, 2)).toBeCloseTo(32, 9);
    expect(emergencyEdgeCost(20, 2, 1)).toBeCloseTo(68, 9);
    expect(emergencyEdgeCost(20, 3)).toBeCloseTo(32, 9);
    expect(emergencyEdgeCost(20, 0, 0)).toBe(20);
    expect(emergencyEdgeCost(20, 5, 0)).toBe(20);
    expect(() => emergencyEdgeCost(-1, 1)).toThrow();
    expect(() => emergencyEdgeCost(20, -1)).toThrow();
    expect(() => emergencyEdgeCost(20, Number.NaN)).toThrow();
    expect(() => emergencyEdgeCost(20, 1, -0.1)).toThrow();
  });

  it('thuộc tính P-EM-1: không giảm theo v/c và ω, ≥ t₀, ≤ 1,6·t₀ khi ω = 0,25', () => {
    fc.assert(fc.property(
      fc.double({ min: 0, max: 500, noNaN: true }), fc.double({ min: 0, max: 10, noNaN: true }),
      fc.double({ min: 0, max: 10, noNaN: true }), fc.double({ min: 0, max: 0.9, noNaN: true }),
      (t0, a, b, omega) => {
        const x1 = Math.min(a, b);
        const x2 = Math.max(a, b);
        const c1 = emergencyEdgeCost(t0, x1, omega);
        const c2 = emergencyEdgeCost(t0, x2, omega);
        expect(c1).toBeGreaterThanOrEqual(t0 - 1e-9);
        expect(c2).toBeGreaterThanOrEqual(c1 - 1e-9);
        expect(emergencyEdgeCost(t0, x1, omega + 0.1)).toBeGreaterThanOrEqual(c1 - 1e-9);
        expect(emergencyEdgeCost(t0, x1)).toBeLessThanOrEqual(t0 * 1.6 + 1e-9);
        expect(emergencyEdgeCost(t0, x1, 0)).toBeCloseTo(t0, 12);
        return true;
      }), { numRuns: 200, seed: 21 });
  });
});

describe('ngưỡng phát ưu tiên và điều kiện yêu cầu', () => {
  it('ví dụ 3.B: Q = 6, n = 1 ⇒ 20 s; biên ETA = 20 phát; Q = 0 ⇒ 8 s; 100 m ở 10 m/s ⇒ 10 > 8', () => {
    const tau = preemptionThresholdS(6, 1, 0.5);
    expect(tau).toBe(20);
    expect(shouldRequest(25, tau)).toBe(false);
    expect(shouldRequest(20, tau)).toBe(true);
    const tau0 = preemptionThresholdS(0, 1, 0.5);
    expect(tau0).toBe(8);
    expect(shouldRequest(100 / 10, tau0)).toBe(false);
    expect(() => preemptionThresholdS(-1, 1)).toThrow();
    expect(() => preemptionThresholdS(1, 0)).toThrow();
    expect(() => shouldRequest(Number.NaN, 10)).toThrow();
  });

  it('thuộc tính P-EM-5: shouldRequest = eta ≤ tau; τ_pre tăng theo hàng chờ, giảm theo làn', () => {
    fc.assert(fc.property(
      fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, max: 100, noNaN: true }), (a, b) => {
        const eta = Math.min(a, b);
        const tau = Math.max(a, b);
        expect(shouldRequest(eta, tau)).toBe(eta <= tau);
        expect(shouldRequest(tau, eta)).toBe(tau <= eta);
        return true;
      }), { numRuns: 200, seed: 22 });
    fc.assert(fc.property(
      fc.double({ min: 0, max: 50, noNaN: true }), fc.double({ min: 0, max: 50, noNaN: true }),
      fc.integer({ min: 1, max: 4 }), (qa, qb, lanes) => {
        const q1 = Math.min(qa, qb);
        const q2 = Math.max(qa, qb);
        expect(preemptionThresholdS(q1, lanes)).toBeLessThanOrEqual(preemptionThresholdS(q2, lanes) + 1e-9);
        expect(preemptionThresholdS(q2, lanes + 1)).toBeLessThanOrEqual(preemptionThresholdS(q2, lanes) + 1e-9);
        return true;
      }), { numRuns: 200, seed: 23 });
  });
});
