import { describe, expect, it } from 'vitest';
import { greenBands, waveWindowS } from './green-wave-chart.ts';

describe('greenBands', () => {
  it('kế hoạch 30 s, xanh [11, 11], lệch pha 0: nhóm 0 xanh 0–11, 30–41; nhóm 1 xanh 11+4 = 15–26, 45–56', () => {
    expect(greenBands(30, 0, [11, 11], 0, 60)).toEqual([{ startS: 0, endS: 11 }, { startS: 30, endS: 41 }]);
    expect(greenBands(30, 0, [11, 11], 1, 60)).toEqual([{ startS: 15, endS: 26 }, { startS: 45, endS: 56 }]);
  });

  it('lệch pha 5 s dịch dải xanh lên 5 s và cắt phần ngoài cửa sổ [0, windowS]', () => {
    expect(greenBands(30, 5, [11, 11], 0, 60)).toEqual([
      { startS: 0, endS: 6 }, { startS: 25, endS: 36 }, { startS: 55, endS: 60 },
    ]);
  });

  it('nhóm duy nhất luôn xanh; cửa sổ hoặc chu kỳ không hợp lệ trả rỗng', () => {
    expect(greenBands(30, 7, [11], 0, 20)).toEqual([{ startS: 0, endS: 20 }]);
    expect(greenBands(0, 0, [11, 11], 0, 60)).toEqual([]);
    expect(greenBands(30, 0, [11, 11], 0, 0)).toEqual([]);
    expect(greenBands(30, 0, [11, 0], 1, 60)).toEqual([]);
  });
});

describe('waveWindowS', () => {
  it('cửa sổ là 2 chu kỳ lớn nhất, tối thiểu 60 s', () => {
    const plan = (cycleS: number) => ({ id: 'x', distanceM: 0, axisGroup: 0, cycleS, offsetS: 0, greensS: [10, 10] });
    expect(waveWindowS([plan(30)])).toBe(60);
    expect(waveWindowS([plan(30), plan(21.3)])).toBe(60);
    expect(waveWindowS([plan(54.3)])).toBeCloseTo(108.6, 9);
  });
});
