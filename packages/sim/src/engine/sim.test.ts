import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import toiJson from '../../../../data/hoan-kiem/scenarios/toi-cuoi-tuan.json' with { type: 'json' };
import truaJson from '../../../../data/hoan-kiem/scenarios/trua.json' with { type: 'json' };
import { GATES, parseScenario } from '../demand/scenario.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { conservation, findOverlaps, laneConsistency } from './invariants.ts';
import { LIGHT_RED } from './params.ts';
import { RECKLESS_RED } from '../violations/reckless.ts';
import { createSim, type Sim } from './sim.ts';

const grid = makeGridNetwork({ cols: 4, rows: 4, blockM: 120, lanes: 2, speedKmh: 40, signals: true });
const gridScenario = parseScenario({
  id: 'luoi-deu', name: 'Lưới đều', description: 'Mọi cặp cửa 600 xe/giờ', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 600 }))),
  closedStreets: [], warmStartVehicles: 150,
});
const hk = loadNetwork(networkJson as unknown);

/** Chạy n bước, kiểm bất biến mỗi `every` bước và kiểm không xe nào qua nút khi đèn đỏ ở mọi bước. */
function runChecked(sim: Sim, n: number, every: number): void {
  const s = sim.state.store;
  const edgeBefore = new Map<number, number>();
  for (let k = 0; k < n; k++) {
    edgeBefore.clear();
    for (let i = 0; i < s.cap; i++) if (s.alive[i]) edgeBefore.set(s.id[i]!, s.edge[i]!);
    sim.step();
    for (let i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      const old = edgeBefore.get(s.id[i]!);
      if (old === undefined || old === s.edge[i]) continue;
      const mv = sim.demand.routes.list[s.route[i]!]!.moves[s.step[i]! - 1]!;
      // M5: xe liều vượt đỏ cố ý (có test riêng); xe thường không bao giờ vượt đỏ.
      if (s.reckless[i] === RECKLESS_RED) continue;
      expect(sim.signals.moveState[mv], `xe ${s.id[i]} qua nút khi đèn đỏ ở bước ${k + 1}`).not.toBe(LIGHT_RED);
    }
    if ((k + 1) % every === 0) {
      expect(conservation(sim.state).ok).toBe(true);
      expect(findOverlaps(sim.state)).toEqual([]);
      expect(laneConsistency(sim.net, sim.state, sim.demand.routes)).toEqual([]);
    }
  }
}

describe('createSim trên lưới tổng hợp', () => {
  it('3.600 bước: bất biến giữ suốt, không vượt đỏ, xe đến được đích', () => {
    const sim = createSim({ network: grid, scenario: gridScenario, seed: 2026 });
    runChecked(sim, 3600, 1);
    const c = sim.counters();
    expect(c.timeS).toBe(1800);
    expect(c.arrived).toBeGreaterThan(2000);
    expect(c.avgTripS).toBeGreaterThan(30);
  });

  it('hash cố định sau 3.600 bước cùng seed (golden), khác seed thì khác', () => {
    const run = (seed: number): string => {
      const sim = createSim({ network: grid, scenario: gridScenario, seed });
      sim.step(3600);
      return sim.hash();
    };
    const a = run(2026);
    expect(run(2026)).toBe(a);
    expect(run(2027)).not.toBe(a);
    // Hash golden ghim cứng: lệch phải là thay đổi hành vi có chủ ý, kèm lý do trong báo cáo.
    // M3+M4: cập nhật vì định tuyến động (A*/Yen/logit/đổi đường 30 s) và thêm dest/app/lastReroute;
    // lưới đối xứng nên offset làn sóng xanh bằng 0, hash trùng bản M3.
    // M3 sửa + M5: ENGINE_ON bật shuffle tất định theo seed (khớp DEFAULT_REROUTE_CONFIG, spec 5.1),
    // thu hồi/tái dùng chỉ số tuyến động, thêm xe liều mặc định (2%) và trường emg/reckless trong hash.
    expect(a).toBe('afa337ef');
  }, 30_000);

  it('đèn Webster tính từ OD: chu kỳ trong [30, 120] s, mọi chuyển động ở nút có đèn đều có nhóm pha', () => {
    const sim = createSim({ network: grid, scenario: gridScenario, seed: 1 });
    expect(sim.signals.controllers).toHaveLength(16);
    for (const t of sim.signals.timings) {
      expect(t.cycleS).toBeGreaterThanOrEqual(30);
      expect(t.cycleS).toBeLessThanOrEqual(120);
    }
    expect(Array.from(sim.signals.moveCtrl).every((c) => c >= 0)).toBe(true);
  });

  it('step từ chối số bước không hợp lệ', () => {
    const sim = createSim({ network: grid, scenario: gridScenario, seed: 1 });
    expect(() => sim.step(0)).toThrow('Số bước phải nguyên ≥ 1');
  });
});

describe('createSim trên mạng Hồ Gươm, 3 kịch bản', () => {
  const files: Array<[string, unknown]> = [['sang-cao-diem', sangJson], ['trua', truaJson], ['toi-cuoi-tuan', toiJson]];
  // Hash golden Hồ Gươm phụ thuộc data/hoan-kiem/network.json (git blob bb1bbc8715827ebad89cab4031be0c77a70a3291).
  // Dựng lại mạng thì phải cập nhật hash kèm lý do.
  // M3+M4: định tuyến động + offset làn sóng xanh (offset khác 0 tại c:n75618029) cho chế độ cố định (spec mục 5.2).
  // M3 sửa + M5: ENGINE_ON bật shuffle tất định theo seed (khớp DEFAULT_REROUTE_CONFIG), thu hồi/tái dùng
  // chỉ số tuyến động, thêm xe liều mặc định (2%, chỉ sinh vi phạm) và trường emg/reckless trong hash.
  const HK_HASH: Record<string, string> = { 'sang-cao-diem': '767f801f', trua: 'a168191c', 'toi-cuoi-tuan': 'c7c68db6' };

  // M3: mỗi kịch bản chạy 2 lần 3.600 bước kèm kiểm bất biến từng bước; định tuyến A* + Yen mỗi 30 s
  // làm test dài hơn 5 s mặc định của Vitest nên đặt hạn tường minh.
  // Đo thật 2026-12-21 (Node 24.18.1, worktree m3-proto): sang-cao-diem 14,1 s; trua 6,9 s; toi-cuoi-tuan 7,5 s.
  // Hạn ≈ 3× số đo lớn nhất (14,1 × 3 = 42,3 s) → chọn 45 s.
  it.each(files)('%s: 3.600 bước giữ bất biến; chạy lại cùng seed ra cùng hash', (_name, json) => {
    const scenario = parseScenario(json);
    const a = createSim({ network: hk, scenario, seed: 42 });
    runChecked(a, 3600, 1);
    const c = a.counters();
    expect(c.arrived).toBeGreaterThan(1000);
    expect(c.arrived).toBeGreaterThanOrEqual(0.6 * c.spawned);
    expect(c.pending).toBeLessThan(100);
    const b = createSim({ network: hk, scenario, seed: 42 });
    b.step(3600);
    expect(b.hash()).toBe(a.hash());
    expect(a.hash()).toBe(HK_HASH[_name]!);
  }, 45_000);

  it('mọi chuyển động ở nút có đèn trên Hồ Gươm đều có nhóm pha', () => {
    const sim = createSim({ network: hk, scenario: parseScenario(sangJson), seed: 1 });
    const signalNodes = new Set(hk.nodes.filter((n) => n.signal).map((n) => n.id));
    const atSignal = hk.movements.filter((m) => signalNodes.has(m.node));
    expect(atSignal).toHaveLength(173);
    for (const m of atSignal) {
      const idx = sim.net.movementIndex.get(m.id)!;
      expect(sim.signals.moveGroup[idx], `chuyển động ${m.id} ở nút có đèn chưa có nhóm pha`).toBeGreaterThanOrEqual(0);
    }
  });

  it('khởi động nóng đặt đúng số xe của kịch bản; tắt thì mạng rỗng', () => {
    const scenario = parseScenario(sangJson);
    expect(createSim({ network: hk, scenario, seed: 1 }).counters().active).toBe(scenario.warmStartVehicles);
    expect(createSim({ network: hk, scenario, seed: 1, warmStart: false }).counters().active).toBe(0);
  });
});
