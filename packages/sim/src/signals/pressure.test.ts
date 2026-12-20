import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SimNetwork } from '../engine/network.ts';
import type { SignalCounts } from './detect.ts';
import {
  choosePressureGroup, groupPressure, MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S, TRANSITION_S,
} from './pressure.ts';

const fakeSn = { moveTo: Int32Array.of(10, 11, 12) } as unknown as SimNetwork;

function counts(occ: number[], queue: number[]): SignalCounts {
  return {
    occPcu: Float64Array.from(occ),
    queuePcu: Float64Array.from(queue),
    queueCount: Int32Array.from(queue, (q) => (q > 0 ? 1 : 0)),
    nearLine: Int32Array.from(queue, (q) => (q > 0 ? 1 : 0)),
  };
}

describe('groupPressure', () => {
  it('áp lực = Σ (hàng chờ PCU cạnh vào − PCU trên cạnh ra) theo chuyển động của nhóm pha', () => {
    const c = counts([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 1, 2], [3, 2, 1]);
    expect(groupPressure(fakeSn, [0, 1], c)).toBeCloseTo(3 - 0.5 + (2 - 1), 12);
    expect(groupPressure(fakeSn, [2], c)).toBeCloseTo(1 - 2, 12);
  });
});

describe('choosePressureGroup', () => {
  const base = { activeGroup: 0, greenElapsedS: 7, pressures: [1, 5], groupWaitsS: [0, 0] };

  it('chưa đủ xanh tối thiểu 7 s thì giữ pha', () => {
    expect(MAX_PRESSURE_MIN_GREEN_S).toBe(7);
    expect(choosePressureGroup({ ...base, greenElapsedS: 6.5 })).toBeNull();
    expect(choosePressureGroup({ ...base, greenElapsedS: 7 })).toBe(1);
  });

  it('chọn nhóm áp lực lớn nhất; hoà hoặc đang là nhóm mạnh nhất thì giữ pha', () => {
    expect(choosePressureGroup({ ...base, pressures: [5, 5] })).toBeNull();
    expect(choosePressureGroup({ ...base, pressures: [8, 5] })).toBeNull();
    expect(choosePressureGroup({ ...base, pressures: [5, 8] })).toBe(1);
  });

  it('chống bỏ đói: nhóm chờ + chuyển pha ≥ 90 s được ưu tiên dù áp lực thấp hơn', () => {
    expect(TRANSITION_S).toBe(4);
    expect(MAX_WAIT_S).toBe(90);
    expect(choosePressureGroup({ ...base, pressures: [100, 0], groupWaitsS: [0, 85.5] })).toBeNull();
    expect(choosePressureGroup({ ...base, pressures: [100, 0], groupWaitsS: [0, 86] })).toBe(1);
  });

  it('nhiều nhóm cùng quá hạn thì chọn nhóm chờ lâu nhất', () => {
    expect(choosePressureGroup({ activeGroup: 0, greenElapsedS: 20, pressures: [0, 10, 1], groupWaitsS: [0, 87, 88] })).toBe(2);
  });

  it('mọi đầu vào: luôn tôn trọng xanh tối thiểu và quy tắc áp lực/chống bỏ đói (kiểm theo thuộc tính)', () => {
    const gen = fc.integer({ min: 2, max: 4 }).chain((n) => fc.record({
      activeGroup: fc.integer({ min: 0, max: n - 1 }),
      greenElapsedS: fc.double({ min: 0, max: 80, noNaN: true }),
      pressures: fc.array(fc.double({ min: -20, max: 20, noNaN: true }), { minLength: n, maxLength: n }),
      groupWaitsS: fc.array(fc.double({ min: 0, max: 95, noNaN: true }), { minLength: n, maxLength: n }),
    }));
    fc.assert(fc.property(gen, (x) => {
      const r = choosePressureGroup(x);
      if (x.greenElapsedS + 1e-9 < MAX_PRESSURE_MIN_GREEN_S) return r === null;
      if (r === null) return true;
      if (r === x.activeGroup || r < 0 || r >= x.pressures.length) return false;
      const forced = x.groupWaitsS
        .map((w, g) => (g !== x.activeGroup && w + TRANSITION_S >= MAX_WAIT_S - 1e-9 ? g : -1))
        .filter((g) => g >= 0);
      if (forced.length > 0) {
        return forced.includes(r) && forced.every((g) => x.groupWaitsS[r]! >= x.groupWaitsS[g]! - 1e-12);
      }
      return x.pressures[r]! > x.pressures[x.activeGroup]! &&
        x.pressures.every((p) => x.pressures[r]! >= p - 1e-12);
    }));
  });
});
