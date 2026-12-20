import { describe, expect, it } from 'vitest';
import type { Sample } from './harness.ts';
import { formatReport, KPI_KEYS, smartBeatsBaseline, summarizeScenario } from './report.ts';
import { runBenchmark } from './run.ts';
import { parseScenario, GATES, makeGridNetwork } from '@smtf/sim';

const sample = (avgWaitS: number | null): Sample => ({
  avgWaitS, maxQueue: 10, throughputPcuPerMin: 50, avgTripS: 100, avoidedJams: 0, pendingVehicles: 0,
});

describe('tổng hợp KPI và tiêu chí thắng', () => {
  it('mỗi chế độ có đủ 5 KPI trung bình ± nửa rộng; chênh rõ thì thắng, chồng nhau thì không', () => {
    const win = summarizeScenario('thu', 'Thử', [
      { mode: 'fixed' as const, samples: [20, 21, 22, 20, 21] },
      { mode: 'max-pressure' as const, samples: [10, 11, 10, 11, 10] },
    ].map((x) => ({ mode: x.mode, samples: x.samples.map(sample) })));
    expect(win.modes).toHaveLength(2);
    expect(Object.keys(win.modes[0]!.kpi).sort()).toEqual([...KPI_KEYS].sort());
    expect(smartBeatsBaseline(win)).toBe(true);
    expect(formatReport([win], { seeds: 5, simSeconds: 900 })).toContain('max-pressure THẮNG fixed');

    const overlap = summarizeScenario('thu', 'Thử', [
      { mode: 'fixed' as const, samples: [10, 15, 20].map(sample) },
      { mode: 'max-pressure' as const, samples: [9, 13, 18].map(sample) },
    ]);
    expect(smartBeatsBaseline(overlap)).toBe(false);
    expect(formatReport([overlap], { seeds: 3, simSeconds: 900 })).toContain('KHÔNG THẮNG');
  });

  it('thiếu chế độ thì không khẳng định thắng', () => {
    const s = summarizeScenario('thu', 'Thử', [{ mode: 'fixed' as const, samples: [1, 2].map(sample) }]);
    expect(smartBeatsBaseline(s)).toBe(false);
  });

  it('mẫu null ở KPI tiêu chí không bị coi là 0: không khẳng định thắng, báo cáo ghi "thiếu số liệu"', () => {
    const s = summarizeScenario('thu', 'Thử', [
      { mode: 'fixed' as const, samples: [20, 21, 20].map(sample) },
      { mode: 'max-pressure' as const, samples: [10, null, 11].map(sample) },
    ]);
    expect(s.modes[1]!.kpi.avgWaitS).toBeNull();
    expect(s.modes[1]!.kpi.maxQueue?.mean).toBe(10);
    expect(smartBeatsBaseline(s)).toBe(false);
    const text = formatReport([s], { seeds: 3, simSeconds: 900 });
    expect(text).toContain('thiếu số liệu');
    expect(text).not.toContain('max-pressure THẮNG fixed');
  });
});

describe('runBenchmark', () => {
  const grid = makeGridNetwork({ cols: 2, rows: 2, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
  const scenario = parseScenario({
    id: 'luoi', name: 'Lưới', description: 'Thử', source: 'giả định cho test',
    mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
    od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 120 }))),
    closedStreets: [], warmStartVehicles: 20,
  });

  it('chạy đủ chế độ × seed × kịch bản, báo tiến độ, đủ mẫu thô', () => {
    const progress: number[] = [];
    const r = runBenchmark(grid, [{ id: 'luoi', name: 'Lưới', scenario }], {
      seeds: [1, 2], simSeconds: 30, modes: ['fixed', 'max-pressure'],
      onProgress: (done) => progress.push(done),
    });
    expect(progress).toEqual([1, 2, 3, 4]);
    expect(r.raw).toHaveLength(4);
    expect(r.summaries).toHaveLength(1);
    expect(r.summaries[0]!.modes.map((m) => m.mode)).toEqual(['fixed', 'max-pressure']);
    expect(r.summaries[0]!.modes[0]!.runs).toBe(2);
  });

  it('từ chối cấu hình thiếu seed hoặc chế độ', () => {
    expect(() => runBenchmark(grid, [], { seeds: [1], simSeconds: 30, modes: ['fixed'] })).toThrow('2 seed');
    expect(() => runBenchmark(grid, [], { seeds: [1, 2], simSeconds: 30, modes: [] })).toThrow('chế độ');
  });
});
