import type { MfdView } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { dispatchStatus, gateRows, gaugeOf } from './dispatch-view.ts';

const base: MfdView = {
  k: 3, q: 100, kc: 7.5, active: false, enabled: true, u: 0, uMin: 0, uMax: 0, areaKm: 1, method: 'thử',
  gatewayNodeIds: ['a'], greenByNode: null, meterNodeIds: ['b', 'c'], meterGreenS: null, meterOpen: null, history: [],
};

describe('dispatchStatus', () => {
  it('bốn trạng thái: tắt, theo dõi, điều phối, quá tải', () => {
    expect(dispatchStatus({ ...base, enabled: false }, 3).tone).toBe('off');
    const watch = dispatchStatus(base, 3);
    expect(watch.tone).toBe('watch');
    expect(watch.detail).toContain('còn thông');
    expect(dispatchStatus({ ...base, active: true, k: 7.5 }, 3).tone).toBe('active');
    const over = dispatchStatus({ ...base, active: true, k: 15 }, 3);
    expect(over.tone).toBe('over');
    expect(over.detail).toContain('2,0 lần');
    expect(over.detail).toContain('3 lối vào');
  });
});

describe('gaugeOf', () => {
  it('mốc nằm đúng tỉ lệ và không tràn khi mật độ rất cao', () => {
    expect(gaugeOf(7.5, 7.5)).toEqual({ fill: 50, on: 35, target: 50 });
    const g = gaugeOf(40, 7.5);
    expect(g.fill).toBeLessThanOrEqual(100);
    expect(g.target).toBeLessThan(g.fill);
  });
});

describe('gateRows', () => {
  it('rỗng khi chưa bật; lối siết nhất đứng trước, tên trùng đánh số', () => {
    expect(gateRows(base, () => 'X')).toEqual([]);
    const rows = gateRows({
      ...base, active: true, greenByNode: { a: 20 }, meterGreenS: { b: 30, c: 3 }, meterOpen: { b: true, c: false },
    }, (id) => (id === 'a' ? 'Tràng Tiền' : 'Hàng Bài'));
    expect(rows.map((r) => [r.id, r.name, r.open])).toEqual([
      ['c', 'Hàng Bài (2)', false], ['a', 'Tràng Tiền', null], ['b', 'Hàng Bài', true],
    ]);
  });
});
