import { describe, expect, it } from 'vitest';
import { buildGraph } from './build-graph.ts';
import { indexOsm } from './osm.ts';
import { FIXTURE_BBOX, FIXTURE_ELEMENTS } from './test-fixture.ts';

const graph = buildGraph(indexOsm(FIXTURE_ELEMENTS), FIXTURE_BBOX);
const edge = (id: string) => graph.edges.find((e) => e.id === id);

describe('buildGraph', () => {
  it('chỉ lấy nút giao và đầu mút của đường cho xe', () => {
    expect(graph.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n12']);
  });

  it('đánh dấu nút ngoài bbox là nút biên', () => {
    expect(graph.nodes.filter((n) => n.boundary).map((n) => n.id)).toEqual(['n12']);
  });

  it('cắt way tại nút giao, tạo cạnh theo hướng cho phép', () => {
    expect(graph.edges).toHaveLength(18);
    expect(edge('101:0:f')).toMatchObject({ from: 'n5', to: 'n1', name: 'Phố Ngang', lanes: 1 });
    expect(edge('101:0:b')).toBeUndefined();
    expect(edge('100:1:f')).toMatchObject({ from: 'n2', to: 'n1', lanes: 2, speedKmh: 40 });
    expect(edge('100:1:b')).toMatchObject({ from: 'n1', to: 'n2' });
  });

  it('toạ độ theo hướng đi và độ dài bằng mét', () => {
    const e = edge('100:1:f');
    expect(e?.coords).toEqual([[105.85, 21.0305], [105.85, 21.03]]);
    expect(e?.lengthM).toBeCloseTo(55.6, 0);
    expect(edge('100:1:b')?.coords).toEqual([[105.85, 21.03], [105.85, 21.0305]]);
  });

  it('chưa gán đèn ở bước này', () => {
    expect(graph.nodes.every((n) => !n.signal)).toBe(true);
  });
});
