import { describe, expect, it } from 'vitest';
import { compileNetwork, type SimNetwork } from '../engine/network.ts';
import { LIGHT_RED } from '../engine/params.ts';
import type { SimState } from '../engine/state.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { ViolationMonitor } from './monitor.ts';

function fixtureNetwork(): SimNetwork {
  const base = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
  const removedEdge = 'g1_1~g0_1';
  const removedMoves = new Set(['g0_1~g1_1>g1_1~g1_2', 'g2_1~g1_1>g1_1~g1_0']);
  const movements = base.movements.filter((m) => m.fromEdge !== removedEdge && m.toEdge !== removedEdge && !removedMoves.has(m.id));
  const kept = new Set(movements.map((m) => m.id));
  const phases = base.phases
    .map((p) => ({ ...p, movements: p.movements.filter((id) => kept.has(id)) }))
    .filter((p) => p.movements.length > 0);
  return compileNetwork({ ...base, edges: base.edges.filter((e) => e.id !== removedEdge), movements, phases });
}

const sn = fixtureNetwork();
const shadow = sn.edgeIds.findIndex((id) => id.startsWith('sh:'));

describe('ViolationMonitor: giới hạn vòng đệm + đếm tổng theo loại', () => {
  it('vòng đệm giữ bản ghi mới nhất, đếm tổng theo loại không mất khi cắt', () => {
    const mon = new ViolationMonitor(sn, [], 0.5, 3);
    const st = { time: 0 } as SimState;
    for (let id = 1; id <= 5; id++) {
      mon.onCross(st, id, 0, shadow, 0, 1, 0, 0, 0);
    }
    expect(mon.records.map((r) => r.id)).toEqual(['V-000003', 'V-000004', 'V-000005']);
    expect(mon.records.every((r) => r.kind === 'wrong_way')).toBe(true);
    expect(mon.total).toBe(5);
    expect(mon.byKind).toEqual({ red_light: 0, wrong_way: 5, banned_left_turn: 0 });
    expect(mon.count).toBe(3);

    // Thêm một vượt đèn đỏ: tổng theo loại tăng đúng loại, vòng đệm vẫn giữ 3 bản ghi mới nhất.
    const moves = new Uint8Array(sn.movementIds.length).fill(LIGHT_RED);
    mon.beforeStep(st, moves);
    const m = 0;
    const from = sn.moveFrom[m]!;
    const to = sn.moveTo[m]!;
    const L = sn.edgeLength[from]!;
    mon.onCross(st, 6, from, to, m, 1, L - 1, L + 1, 0);
    expect(mon.records.map((r) => r.id)).toEqual(['V-000004', 'V-000005', 'V-000006']);
    expect(mon.records[2]!.kind).toBe('red_light');
    expect(mon.total).toBe(6);
    expect(mon.byKind).toEqual({ red_light: 1, wrong_way: 5, banned_left_turn: 0 });
  });

  it('mặc định giữ tối đa 2.000 bản ghi trong vòng đệm', () => {
    const mon = new ViolationMonitor(sn, []);
    const st = { time: 0 } as SimState;
    for (let id = 1; id <= 2005; id++) mon.onCross(st, id, 0, shadow, 0, 1, 0, 0, 0);
    expect(mon.records).toHaveLength(2000);
    expect(mon.records[0]!.id).toBe('V-000006');
    expect(mon.records.at(-1)!.id).toBe('V-002005');
    expect(mon.total).toBe(2005);
    expect(mon.byKind.wrong_way).toBe(2005);
  });
});
