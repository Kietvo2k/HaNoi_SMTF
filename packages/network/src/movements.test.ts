import { describe, expect, it } from 'vitest';
import { buildGraph } from './build-graph.ts';
import { buildMovements } from './movements.ts';
import { indexOsm } from './osm.ts';
import { buildPhases } from './phases.ts';
import { parseRestrictions } from './restrictions.ts';
import { markSignals } from './signals.ts';
import { FIXTURE_BBOX, FIXTURE_ELEMENTS, FIXTURE_RULES } from './test-fixture.ts';

const index = indexOsm(FIXTURE_ELEMENTS);
const raw = buildGraph(index, FIXTURE_BBOX);
const nodes = markSignals(raw.nodes, raw.edges, [[105.85002, 21.03002]], 25);
const restrictions = parseRestrictions(index.relations);
const movements = buildMovements(nodes, raw.edges, restrictions, FIXTURE_RULES);
const phases = buildPhases(nodes, raw.edges, movements);
const from = (edgeId: string) => movements.filter((m) => m.fromEdge === edgeId);

describe('parseRestrictions', () => {
  it('đọc restriction from-via-to dạng node', () => {
    expect(restrictions).toEqual([{ from: 101, via: 1, to: 100, kind: 'no', turn: 'left' }]);
  });
});

describe('markSignals', () => {
  it('chỉ nút 1 có đèn (bậc 4, cách đèn ~3 m)', () => {
    expect(nodes.filter((n) => n.signal).map((n) => n.id)).toEqual(['n1']);
  });
});

describe('buildMovements', () => {
  it('từ Phố Ngang tại nút 1: cấm rẽ trái lên Bắc, vẫn được rẽ phải xuống Nam và đi thẳng', () => {
    expect(from('101:0:f').map((m) => [m.toEdge, m.turn])).toEqual([['100:2:f', 'right'], ['101:1:f', 'straight']]);
  });

  it('only_* chỉ giữ lối được phép; only_* trỏ tới way không có trong mạng thì bỏ qua', () => {
    const only = (to: number) => buildMovements(nodes, raw.edges, [{ from: 101, via: 1, to, kind: 'only', turn: 'straight' }], FIXTURE_RULES);
    expect(only(101).filter((m) => m.fromEdge === '101:0:f').map((m) => m.toEdge)).toEqual(['101:1:f']);
    expect(only(104).filter((m) => m.fromEdge === '101:0:f')).toHaveLength(3);
  });

  it('từ phía Bắc vào nút 1: đi thẳng xuống Nam và rẽ trái sang Đông, không quay đầu', () => {
    expect(from('100:1:f').map((m) => [m.toEdge, m.turn]).sort()).toEqual([
      ['100:2:f', 'straight'], ['101:1:f', 'left'],
    ]);
  });

  it('ngõ cụt cho quay đầu vì không còn lối khác', () => {
    expect(from('103:0:f').map((m) => [m.toEdge, m.turn])).toEqual([['103:0:b', 'uturn']]);
  });

  it('nút biên không có chuyển động', () => {
    expect(movements.some((m) => m.node === 'n12')).toBe(false);
  });

  it('luật cấm rẽ theo tên phố được áp dụng', () => {
    const banned = buildMovements(nodes, raw.edges, restrictions, {
      ...FIXTURE_RULES, bannedTurns: [{ fromName: 'Phố Dọc', toName: 'Phố Ngang', turn: 'left' }],
    });
    expect(banned.some((m) => m.fromEdge === '100:1:f' && m.toEdge === '101:1:f')).toBe(false);
  });
});

describe('buildPhases', () => {
  it('nút 1 có 2 pha: trục Bắc–Nam và hướng Tây vào', () => {
    const p = phases.filter((x) => x.node === 'n1');
    expect(p.map((x) => x.id)).toEqual(['n1:A', 'n1:B']);
    expect(p[0]!.movements).toHaveLength(4);
    expect(p[1]!.movements).toEqual(['101:0:f>100:2:f', '101:0:f>101:1:f']);
  });

  it('mọi chuyển động ở nút có đèn thuộc đúng một pha', () => {
    const at1 = movements.filter((m) => m.node === 'n1').map((m) => m.id);
    const inPhases = phases.flatMap((p) => p.movements);
    expect([...inPhases].sort()).toEqual([...at1].sort());
  });
});
