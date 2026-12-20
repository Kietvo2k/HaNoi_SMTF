import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import rulesJson from '../../../../data/hoan-kiem/rules.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import toiJson from '../../../../data/hoan-kiem/scenarios/toi-cuoi-tuan.json' with { type: 'json' };
import truaJson from '../../../../data/hoan-kiem/scenarios/trua.json' with { type: 'json' };
import { compileNetwork } from '../engine/network.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { compileDemand } from './demand.ts';
import { GATES, gateOf, parseScenario, resolveGates, totalVehPerHour, type Scenario } from './scenario.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 1, speedKmh: 36, signals: true });
const base = {
  id: 'thu', name: 'Thử', description: 'Kịch bản thử', source: 'giả định',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: [{ from: 'bac', to: 'nam', vehPerHour: 3600 }], closedStreets: [], warmStartVehicles: 0,
};

describe('parseScenario', () => {
  it('nhận kịch bản đúng', () => {
    const s = parseScenario(base);
    expect(s.od).toEqual([{ from: 'bac', to: 'nam', vehPerHour: 3600 }]);
    expect(totalVehPerHour(s)).toBe(3600);
  });

  it.each([
    [{ ...base, id: 'Có Dấu' }, 'id'],
    [{ ...base, mix: { motorbike: 0.5, car: 0.2, bus: 0.1 } }, 'tổng mix'],
    [{ ...base, od: [] }, 'od phải là mảng'],
    [{ ...base, od: [{ from: 'bac', to: 'bac', vehPerHour: 1 }] }, 'trùng'],
    [{ ...base, od: [{ from: 'len', to: 'nam', vehPerHour: 1 }] }, 'from/to'],
    [{ ...base, od: [{ from: 'bac', to: 'nam', vehPerHour: -5 }] }, 'vehPerHour'],
    [{ ...base, warmStartVehicles: 1.5 }, 'warmStartVehicles'],
    [{ ...base, source: '' }, 'source'],
  ])('từ chối kịch bản sai (%#)', (json, msg) => {
    expect(() => parseScenario(json)).toThrow(msg);
  });
});

describe('cửa vào/ra', () => {
  it('gateOf theo hướng từ tâm bbox', () => {
    const [w, s, e, n] = grid.bbox;
    expect(gateOf(grid, (w + e) / 2, n + 0.01)).toBe('bac');
    expect(gateOf(grid, e + 0.01, (s + n) / 2)).toBe('dong');
    expect(gateOf(grid, (w + e) / 2, s - 0.01)).toBe('nam');
    expect(gateOf(grid, w - 0.01, (s + n) / 2)).toBe('tay');
  });

  it('lưới 3×3: mỗi cửa có 3 cạnh vào và 3 cạnh ra', () => {
    const g = resolveGates(grid);
    for (const k of GATES) {
      expect(g.entries[k]).toHaveLength(3);
      expect(g.exits[k]).toHaveLength(3);
    }
    expect(g.entries.bac).toEqual(['bN0~g0_2', 'bN1~g1_2', 'bN2~g2_2']);
  });
});

describe('compileDemand', () => {
  const sn = compileNetwork(grid);
  const d = compileDemand(sn, parseScenario(base));

  it('chia đều lưu lượng cho các cạnh vào của cửa', () => {
    expect(d.streams).toHaveLength(3);
    for (const s of d.streams) {
      expect(s.ratePerS).toBeCloseTo(1 / 3, 12);
      expect(s.routes).toHaveLength(3);
    }
  });

  it('mixCum và PCU trung bình: 0,75·0,3 + 0,22·1 + 0,03·2 = 0,505', () => {
    expect(Array.from(d.mixCum)).toEqual([0.75, 0.97, 1]);
    expect(d.avgPcu).toBeCloseTo(0.505, 12);
  });

  it('lưu lượng trên chuyển động cộng lại đúng tổng lưu lượng đi vào nút', () => {
    // Tuyến từ cửa Bắc cột i tới cửa Nam cột j qua 3 + |i − j| nút trong; 9 cặp chia đều nên trung bình 3 + 8/9 nút.
    // Tổng PCU/giờ qua mọi chuyển động = 3600 × 0,505 × (3 + 8/9) = 7070.
    const total = [...d.movementFlowPcuh.values()].reduce((s, q) => s + q, 0);
    expect(total).toBeCloseTo(3600 * 0.505 * (3 + 8 / 9), 6);
  });

  it('phố bị đóng không có trong tuyến nào; tên phố lạ thì ném lỗi', () => {
    const closed = compileDemand(sn, parseScenario({ ...base, closedStreets: ['Phố Dọc 1'] }));
    for (const r of closed.routes.list) for (const e of r.edges) expect(sn.edgeName[e]).not.toBe('Phố Dọc 1');
    expect(() => compileDemand(sn, parseScenario({ ...base, closedStreets: ['Phố Ma'] }))).toThrow('Phố "Phố Ma"');
  });
});

describe('ba kịch bản khu Hồ Gươm', () => {
  const net = loadNetwork(networkJson as unknown);
  const sn = compileNetwork(net);
  const files: Array<[string, unknown]> = [['sang-cao-diem', sangJson], ['trua', truaJson], ['toi-cuoi-tuan', toiJson]];
  const parsed = new Map<string, Scenario>(files.map(([name, json]) => [name, parseScenario(json)]));

  it.each(files)('%s: hợp lệ, id khớp tên tệp, có ghi nguồn, tỉ lệ xe máy ≥ 70%%', (name) => {
    const s = parsed.get(name)!;
    expect(s.id).toBe(name);
    expect(s.source).toContain('giả định');
    expect(s.mix.motorbike).toBeGreaterThanOrEqual(0.7);
  });

  it.each(files)('%s: mọi dòng OD có đường đi trên mạng thật', (name) => {
    const d = compileDemand(sn, parsed.get(name)!);
    expect(d.streams.length).toBeGreaterThanOrEqual(parsed.get(name)!.od.length);
    expect(d.movementFlowPcuh.size).toBeGreaterThan(50);
  });

  it('sáng cao điểm > trưa > tối cuối tuần về tổng lưu lượng', () => {
    const t = (n: string): number => totalVehPerHour(parsed.get(n)!);
    expect(t('sang-cao-diem')).toBeGreaterThan(t('trua'));
    expect(t('trua')).toBeGreaterThan(t('toi-cuoi-tuan'));
  });

  it('tối cuối tuần đóng đúng các phố đi bộ của rules.json', () => {
    const want = (rulesJson.pedestrianWeekend as string[]).map((s) => s.normalize('NFC'));
    expect(parsed.get('toi-cuoi-tuan')!.closedStreets).toEqual(want);
  });
});
