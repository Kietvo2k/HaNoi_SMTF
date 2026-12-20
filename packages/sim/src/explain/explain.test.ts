import * as fc from 'fast-check';
import type { DecisionRecord, NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { describeDecision, makeNodeLabel } from './describe.ts';
import { fmtVi } from './fmt.ts';
import { DecisionLog } from './log.ts';

const parseVi = (s: string): number => Number(s.replace(/\./g, '').replace(',', '.'));

describe('fmtVi', () => {
  it('vector ref 5.2', () => {
    expect(fmtVi(14.2, 1)).toBe('14,2');
    expect(fmtVi(9.8, 1)).toBe('9,8');
    expect(fmtVi(1234.5, 1)).toBe('1.234,5');
    expect(fmtVi(0.07, 2)).toBe('0,07');
    expect(fmtVi(-3.25, 1)).toBe('-3,3');
    expect(fmtVi(1234567, 0)).toBe('1.234.567');
    expect(fmtVi(0, 1)).toBe('0,0');
    expect(fmtVi(-0.04, 1)).toBe('0,0');
    expect(() => fmtVi(Number.NaN, 1)).toThrow();
    expect(() => fmtVi(1, -1)).toThrow();
  });

  it('thuộc tính P-LOG-2: parse lệch ≤ 0,5·10^-d + 1e-9; không NaN/Infinity/chấm thập phân kiểu Anh', () => {
    fc.assert(fc.property(fc.double({ min: -1e7, max: 1e7, noNaN: true }), fc.integer({ min: 0, max: 3 }), (x, d) => {
      const s = fmtVi(x, d);
      expect(s).not.toMatch(/NaN|Infinity/);
      expect(s).not.toMatch(/\d\.\d{1,2}(?!\d)/);
      expect(Math.abs(parseVi(s) - x)).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9);
      if (Object.is(x, -0)) expect(s).not.toMatch(/^-/);
      return true;
    }), { numRuns: 200, seed: 41 });
  });
});

describe('DecisionLog bộ đệm vòng', () => {
  const rec = (i: number, extra: Partial<DecisionRecord> = {}): Omit<DecisionRecord, 'seq'> => ({
    simTime: i, kind: 'signal_phase', nodeId: 'n1', choice: 'A', factors: { pressureChosen: 1, pressureNext: 0 }, code: 'maxpressure.argmax', ...extra,
  });

  it('thuộc tính P-LOG-1: size, dropped, seq nghiêm ngặt, since(x) đúng các bản ghi còn lại có seq > x', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 50 }), fc.integer({ min: 0, max: 120 }), (cap, m) => {
      const log = new DecisionLog(cap);
      for (let i = 0; i < m; i++) log.push(rec(i));
      expect(log.size).toBe(Math.min(m, cap));
      expect(log.dropped).toBe(Math.max(0, m - cap));
      const all = log.all();
      for (let k = 1; k < all.length; k++) expect(all[k]!.seq).toBeGreaterThan(all[k - 1]!.seq);
      const x = Math.floor(Math.max(0, m - cap) / 2);
      expect(log.since(x).map((d) => d.seq)).toEqual(all.filter((d) => d.seq > x).map((d) => d.seq));
      return true;
    }), { numRuns: 200, seed: 42 });
    expect(() => new DecisionLog(0)).toThrow();
    expect(() => new DecisionLog(10001)).toThrow();
    expect(() => new DecisionLog(1.5)).toThrow();
  });

  it('gộp theo (nodeId, code, vehicleId) tối đa 1 bản ghi / 5 s sim; reroute không gộp', () => {
    const log = new DecisionLog(10);
    expect(log.tryPush(rec(0))).toBe(1);
    expect(log.tryPush(rec(0.5))).toBeNull();
    expect(log.tryPush(rec(4.5))).toBeNull();
    expect(log.tryPush(rec(5))).toBe(2);
    expect(log.suppressed).toBe(2);
    expect(log.tryPush(rec(10, { kind: 'reroute', vehicleId: 3, factors: { costOld: 10, costNew: 8, gainPct: 20 }, code: 'reroute.accept' }))).toBe(3);
    expect(log.tryPush(rec(10, { kind: 'reroute', vehicleId: 4, factors: { costOld: 10, costNew: 8, gainPct: 20 }, code: 'reroute.accept' }))).toBe(4);
    expect(log.since(2).map((d) => d.seq)).toEqual([3, 4]);
  });

  it('khoá gộp gồm code và vehicleId: gating.on/off và cứu thương nhiều xe không bị nuốt', () => {
    const log = new DecisionLog(20);
    const gating = (t: number, code: string, k: number): Omit<DecisionRecord, 'seq'> => ({
      simTime: t, kind: 'gating', choice: code, code, factors: { k, threshold: 0.7 },
    });
    expect(log.tryPush(gating(0, 'gating.on', 1))).toBe(1);
    expect(log.tryPush(gating(1, 'gating.off', 0.5))).toBe(2);
    expect(log.tryPush(gating(2, 'gating.on', 1.1))).toBeNull(); // cùng code vẫn gộp trong 5 s
    expect(log.tryPush(gating(5, 'gating.on', 1.2))).toBe(3);
    const emg = (t: number, vehicleId: number, code: string): Omit<DecisionRecord, 'seq'> => ({
      simTime: t, kind: 'emergency', vehicleId, choice: 'A', code,
      factors: { estPriorityS: 20, estNoPriorityS: 30 },
    });
    expect(log.tryPush(emg(5, 10, 'emergency.spawn'))).toBe(4);
    expect(log.tryPush(emg(5, 11, 'emergency.spawn'))).toBe(5);
    expect(log.tryPush(emg(5.5, 10, 'emergency.spawn'))).toBeNull(); // cùng xe vẫn gộp
    expect(log.tryPush(emg(6, 10, 'emergency.request'))).toBe(6); // khác code không gộp
    const mp = (t: number, code: string): Omit<DecisionRecord, 'seq'> => ({
      simTime: t, kind: 'signal_phase', nodeId: 'n1', choice: 'B', code,
      factors: { pressureChosen: 5, pressureNext: 3 },
    });
    expect(log.tryPush(mp(7, 'maxpressure.argmax'))).toBe(7);
    expect(log.tryPush(mp(7.5, 'maxpressure.tie'))).toBe(8);
  });
});

describe('describeDecision và tên nút', () => {
  const net: NetworkData = {
    version: 1, area: 'x', bbox: [105.85, 21.03, 105.86, 21.04],
    nodes: [
      { id: 'n1', osmId: 1, lon: 105.852, lat: 21.029, signal: true, boundary: false },
      { id: 'n2', osmId: 2, lon: 105.853, lat: 21.029, signal: false, boundary: false },
      { id: 'n3', osmId: 3, lon: 105.854, lat: 21.029, signal: false, boundary: false },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2', osmWayId: 1, name: 'Phố Hàng Bài', highway: 'secondary', lanes: 2, speedKmh: 30, lengthM: 100, coords: [[105.852, 21.029], [105.853, 21.029]] },
      { id: 'e2', from: 'n1', to: 'n3', osmWayId: 2, name: 'Phố Tràng Tiền', highway: 'secondary', lanes: 2, speedKmh: 30, lengthM: 100, coords: [[105.852, 21.029], [105.854, 21.029]] },
    ],
    movements: [], phases: [],
  };
  const label = makeNodeLabel(net);

  it('tên nút suy từ cạnh kề: 2 tên ghép theo thứ tự chữ cái, 1 tên, không tên ⇒ id', () => {
    expect(label('n1')).toBe('Phố Hàng Bài – Phố Tràng Tiền');
    expect(label('n2')).toBe('Phố Hàng Bài');
    expect(label('n3')).toBe('Phố Tràng Tiền');
    expect(label('khong-co')).toBe('khong-co');
  });

  it('ví dụ spec: "Nút Tràng Tiền chọn pha B: áp lực 14,2 > 9,8" và các mẫu khác', () => {
    const base: DecisionRecord = {
      seq: 1, simTime: 10, kind: 'signal_phase', nodeId: 'x', choice: 'B',
      factors: { pressureChosen: 14.2, pressureNext: 9.8 }, code: 'maxpressure.argmax',
    };
    const tr = (): string => 'Tràng Tiền';
    expect(describeDecision(base, tr)).toBe('Nút Tràng Tiền chọn pha B: áp lực 14,2 > 9,8');
    expect(describeDecision({ ...base, code: 'maxpressure.starvation', factors: { waitS: 91.5, maxWaitS: 90 } }, tr))
      .toBe('Nút Tràng Tiền chọn pha B: hướng chờ 91,5 giây vượt trần 90 giây');
    expect(describeDecision({ ...base, kind: 'reroute', code: 'reroute.accept', vehicleId: 123, factors: { costOld: 401.8, costNew: 312.4, gainPct: 22.25 } }, tr))
      .toBe('Xe 123 đổi đường: chi phí 312,4 giây thấp hơn 401,8 giây (22,3%)');
    expect(describeDecision({ ...base, kind: 'gating', code: 'gating.on', factors: { k: 14.2, threshold: 14 } }, tr))
      .toBe('Bật điều tiết vùng: mật độ 14,2 > 0,7·k_c (14,0)');
    expect(describeDecision({ ...base, kind: 'gating', code: 'gating.off', factors: { k: 11.9, threshold: 12 } }, tr))
      .toBe('Tắt điều tiết vùng: mật độ 11,9 < 0,6·k_c (12,0)');
    expect(describeDecision({ ...base, kind: 'gating', code: 'gating.update', factors: { u: 76, k: 24, kc: 20 } }, tr))
      .toBe('Điều tiết: u = 76,0 PCU/chu kỳ (mật độ 24,0, mục tiêu 20,0)');
    expect(describeDecision({ ...base, kind: 'gating', code: 'gating.clamp', factors: { applied: 7, raw: 5 } }, tr))
      .toBe('Nút Tràng Tiền: xanh vào bị nâng lên tối thiểu 7,0 giây (cần 5,0)');
    expect(describeDecision({ ...base, kind: 'emergency', code: 'emergency.request', vehicleId: 7, factors: { etaS: 18, tauS: 20 } }, tr))
      .toBe('Nút Tràng Tiền chuyển xanh trước xe cứu thương 7: còn 18,0 giây tới nút (ngưỡng 20,0)');
  });

  it('thuộc tính P-LOG-3: mọi mã quyết định, mọi số trong factors xuất hiện với đúng fmtVi', () => {
    const base: DecisionRecord = {
      seq: 1, simTime: 0, kind: 'signal_phase', nodeId: 'n1', choice: 'B',
      factors: { pressureChosen: 14.2, pressureNext: 9.8 }, code: 'maxpressure.argmax',
    };
    const digitsOf = (k: string): number => (k === 'maxWaitS' || k === 'maxGreenS' ? 0 : 1);
    const samples: Array<Partial<DecisionRecord> & { code: string; factors: Record<string, number> }> = [
      { code: 'maxpressure.argmax', kind: 'signal_phase', factors: { pressureChosen: 14.2, pressureNext: 9.8 } },
      { code: 'maxpressure.tie', kind: 'signal_override', factors: { pressureChosen: 11.1, pressureNext: 22.2 } },
      { code: 'maxpressure.starvation', kind: 'signal_override', factors: { waitS: 91.5, maxWaitS: 90 } },
      { code: 'actuated.gap', kind: 'signal_phase', factors: { greenS: 31.5, gapS: 3.5 } },
      { code: 'actuated.maxgreen', kind: 'signal_phase', factors: { greenS: 57.5, maxGreenS: 60 } },
      { code: 'actuated.mingreen', kind: 'signal_phase', factors: { greenS: 6.5, minGreenS: 7.5 } },
      { code: 'manual.force', kind: 'signal_override', factors: { durationS: 13.5 } },
      { code: 'reroute.accept', kind: 'reroute', vehicleId: 31, factors: { costOld: 41.5, costNew: 32.5, gainPct: 21.5 } },
      { code: 'reroute.forced', kind: 'reroute', vehicleId: 32, factors: { costOld: 43.5, costNew: 34.5 } },
      { code: 'gating.on', kind: 'gating', factors: { k: 14.2, threshold: 12.2 } },
      { code: 'gating.off', kind: 'gating', factors: { k: 11.9, threshold: 10.9 } },
      { code: 'gating.update', kind: 'gating', factors: { u: 76.5, k: 24.5, kc: 20.5 } },
      { code: 'gating.clamp', kind: 'gating', factors: { applied: 7.5, raw: 5.5 } },
      { code: 'gating.clamp.max', kind: 'gating', factors: { applied: 48.5, raw: 52.5 } },
      { code: 'emergency.spawn', kind: 'emergency', vehicleId: 71, factors: { estPriorityS: 25.5, estNoPriorityS: 35.5 } },
      { code: 'emergency.request', kind: 'emergency', vehicleId: 72, factors: { etaS: 18.5, tauS: 20.5 } },
    ];
    const seen = new Set(samples.map((s) => s.code));
    expect(seen.size).toBe(16);
    for (const sm of samples) {
      const d: DecisionRecord = { ...base, ...sm };
      const s = describeDecision(d, label);
      for (const [k, v] of Object.entries(d.factors)) {
        expect(s, `${d.code}.${k}`).toContain(fmtVi(v, digitsOf(k)));
      }
      expect(s, d.code).not.toContain('NaN');
    }
    const d = base;
    expect(describeDecision(d, (id) => id)).toBe('Nút n1 chọn pha B: áp lực 14,2 > 9,8');
    fc.assert(fc.property(fc.double({ min: -99, max: 99, noNaN: true }), (x) => {
      const txt = describeDecision({ ...d, factors: { pressureChosen: x, pressureNext: 0 } }, label);
      expect(txt).toContain(fmtVi(x, 1));
      return true;
    }), { numRuns: 200, seed: 43 });
  });
});
