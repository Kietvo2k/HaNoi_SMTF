import { describe, expect, it } from 'vitest';
import { isReckless } from './reckless.ts';
import { looksLikeRealPlate } from './plate.ts';
import { GATES, parseScenario, resolveGates } from '../demand/scenario.ts';
import { createSim, type Sim } from '../engine/sim.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';

// Fixture có chủ đích: một cạnh một chiều (bỏ chiều ngược g1_1→g0_1) và nút cấm rẽ trái
// (Phố Ngang 1 → Phố Dọc 1 tại g1_1, bỏ chuyển động khỏi movements/phases như bộ dựng M1 làm).
function fixture() {
  const base = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
  const removedEdge = 'g1_1~g0_1';
  const removedMoves = new Set(['g0_1~g1_1>g1_1~g1_2', 'g2_1~g1_1>g1_1~g1_0']);
  const movements = base.movements.filter((m) => m.fromEdge !== removedEdge && m.toEdge !== removedEdge && !removedMoves.has(m.id));
  const kept = new Set(movements.map((m) => m.id));
  const phases = base.phases
    .map((p) => ({ ...p, movements: p.movements.filter((id) => kept.has(id)) }))
    .filter((p) => p.movements.length > 0);
  const network = { ...base, edges: base.edges.filter((e) => e.id !== removedEdge), movements, phases };
  const bannedTurns = [{ fromName: 'Phố Ngang 1', toName: 'Phố Dọc 1', turn: 'left' as const }];
  return { network, bannedTurns };
}

const { network, bannedTurns } = fixture();
const scenario = parseScenario({
  id: 'vi-pham', name: 'Khu vi phạm', description: 'Fixture 1 chiều + cấm rẽ trái', source: 'giả định cho test',
  mix: { motorbike: 0.6, car: 0.35, bus: 0.05 },
  od: [
    { from: 'tay', to: 'dong', vehPerHour: 2400 },
    { from: 'nam', to: 'bac', vehPerHour: 1200 },
    { from: 'dong', to: 'tay', vehPerHour: 600 },
  ],
  closedStreets: [], warmStartVehicles: 80,
});

function run(seed: number, recklessShare: number, steps: number): Sim {
  const sim = createSim({ network, scenario, seed, recklessShare, bannedTurns, signalMode: 'max-pressure' });
  sim.step(steps);
  return sim;
}

describe('vi phạm chỉ sinh từ xe liều (fixture 1 chiều + cấm rẽ trái)', () => {
  it('p = 0: không có bản ghi nào; không xe nào mang cờ liều', () => {
    const sim = run(3, 0, 1200);
    expect(sim.violations()).toEqual([]);
    const s = sim.state.store;
    for (let i = 0; i < s.cap; i++) if (s.alive[i]) expect(s.reckless[i]).toBe(0);
  }, 30_000);

  it('p = 1: đủ cả 3 loại vi phạm; biển giả không trùng mẫu thật; id liên tục; cùng seed tất định', () => {
    const sim = run(11, 1, 1500);
    const recs = sim.violations();
    const kinds = new Set(recs.map((r) => r.kind));
    expect(kinds.has('red_light')).toBe(true);
    expect(kinds.has('wrong_way')).toBe(true);
    expect(kinds.has('banned_left_turn')).toBe(true);
    recs.forEach((r, k) => {
      expect(r.id).toBe(`V-${String(k + 1).padStart(6, '0')}`);
      expect(looksLikeRealPlate(r.plate)).toBe(false);
      expect(r.plate).toMatch(/^GIẢ-[MOB]-\d{6,}$/);
      expect(r.simTime).toBeGreaterThanOrEqual(0);
      expect(r.simTime).toBeLessThanOrEqual(sim.counters().timeS + 1e-9);
      expect(['motorbike', 'car', 'bus']).toContain(r.vehicleClass);
      expect(r.vehicleClass).not.toBe('bus');
      if (r.kind === 'wrong_way') expect(r.edgeId).toBeTypeOf('string');
      if (r.kind === 'banned_left_turn') expect(r.nodeId).toBeTypeOf('string');
    });
    const red = recs.filter((r) => r.kind === 'red_light');
    expect(red.length).toBeGreaterThan(0);
    const sim2 = run(11, 1, 1500);
    expect(sim2.violations()).toEqual(recs);
    // p = 1 với 2 seed khác nhau vẫn tất định theo seed
    const other = run(12, 1, 400);
    expect(other.violations().map((r) => r.id)).toEqual(other.violations().map((_, k) => `V-${String(k + 1).padStart(6, '0')}`));
  }, 45_000);

  it('cạnh đóng: xe liều không vượt đèn đỏ giả để đi vào cạnh đóng, không ghi red_light giả', () => {
    const tiny = makeGridNetwork({ cols: 1, rows: 1, blockM: 120, lanes: 1, speedKmh: 36, signals: true });
    const gates = resolveGates(tiny);
    const entryId = gates.entries.bac[0]!;
    const exitId = gates.exits.tay[0]!;
    const nodeId = entryId.split('~')[1]!;
    const sc = parseScenario({
      id: 'co-lap-dich-lieu', name: 'Cô lập đích (xe liều)', description: 'Một cửa vào, một cửa ra', source: 'giả định cho test',
      mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
      od: [{ from: 'bac', to: 'tay', vehPerHour: 3600 }],
      closedStreets: [], warmStartVehicles: 0,
    });
    const sim = createSim({ network: tiny, scenario: sc, seed: 1, guidanceShare: 0.5, recklessShare: 1 });
    const closedIdx = sim.net.edgeIndex.get(exitId)!;
    sim.setEdgeClosed(exitId, true);
    const s = sim.state.store;
    let entered = 0;
    for (let k = 0; k < 240; k++) {
      sim.step();
      for (let i = 0; i < s.cap; i++) if (s.alive[i] && s.edge[i] === closedIdx) entered++;
    }
    expect(entered).toBe(0);
    const fakeRed = sim.violations().filter((r) => r.kind === 'red_light' && r.nodeId === nodeId && r.edgeId === entryId);
    expect(fakeRed).toEqual([]);
  }, 30_000);

  it('thuộc tính: p = 0,05 nhiều seed, mọi bản ghi thuộc tập xe liều tính độc lập bằng isReckless', () => {
    let total = 0;
    for (const seed of [5, 9, 42]) {
      const sim = run(seed, 0.05, 900);
      for (const r of sim.violations()) {
        expect(isReckless(seed, r.vehicleId, 0.05), `seed ${seed} xe ${r.vehicleId}`).toBe(true);
        total++;
      }
    }
    expect(total).toBeGreaterThan(0);
    // kiểm thêm: p nhỏ hơn ⇒ tập xe liều con, và không vi phạm nào mang id ngoài tập p lớn hơn
    const small = run(7, 0.02, 600);
    for (const r of small.violations()) expect(isReckless(7, r.vehicleId, 0.1)).toBe(true);
    expect(GATES.length).toBe(4);
  }, 45_000);
});
