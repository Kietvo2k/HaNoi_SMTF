import { describe, expect, it } from 'vitest';
import { buildNetwork } from './build.ts';
import { loadBasemap, loadNetwork } from './load.ts';
import { FIXTURE_BBOX, FIXTURE_ELEMENTS, FIXTURE_RULES } from './test-fixture.ts';
import { validateNetwork } from './validate.ts';

const opts = { area: 'thu', bbox: FIXTURE_BBOX };
const { network, basemap } = buildNetwork(FIXTURE_ELEMENTS, FIXTURE_RULES, opts);

describe('buildNetwork', () => {
  it('dựng mạng mẫu hợp lệ', () => {
    expect(validateNetwork(network, FIXTURE_RULES)).toEqual([]);
    expect(network.version).toBe(1);
    expect(network.nodes).toHaveLength(7);
    expect(network.edges).toHaveLength(18);
    expect(network.phases.map((p) => p.id)).toEqual(['n1:A', 'n1:B']);
  });

  it('xác định: dựng hai lần ra cùng JSON', () => {
    const again = buildNetwork(FIXTURE_ELEMENTS, FIXTURE_RULES, opts);
    expect(JSON.stringify(again.network)).toBe(JSON.stringify(network));
  });

  it('nền có hồ mẫu', () => {
    expect(basemap.features.map((f) => f.properties.name)).toEqual(['Hồ Thử']);
    expect(basemap.features[0]!.geometry.coordinates[0]).toHaveLength(4);
  });

  it('ném lỗi khi luật nhắc tên phố không có', () => {
    expect(() => buildNetwork(FIXTURE_ELEMENTS, { ...FIXTURE_RULES, pedestrianWeekend: ['Phố Không Có'] }, opts))
      .toThrow(/Mạng đường không hợp lệ[\s\S]*Phố Không Có/);
  });
});

describe('validateNetwork', () => {
  it('bắt cạnh trỏ tới nút không có', () => {
    const broken = { ...network, edges: [...network.edges, { ...network.edges[0]!, id: 'x', to: 'n999' }] };
    expect(validateNetwork(broken, FIXTURE_RULES).join('\n')).toContain('Cạnh x trỏ tới nút không có');
  });

  it('bắt chuyển động ở nút có đèn không thuộc pha nào', () => {
    expect(validateNetwork({ ...network, phases: [] }, FIXTURE_RULES).join('\n')).toContain('thuộc 0 pha');
  });

  it('bắt cạnh vào nút trong mà không đi tiếp được', () => {
    const noMoves = { ...network, movements: network.movements.filter((m) => m.fromEdge !== '101:0:f') };
    expect(validateNetwork(noMoves, FIXTURE_RULES).join('\n')).toContain('Cạnh 101:0:f vào nút n1 nhưng không đi tiếp được');
  });
});

describe('loadNetwork / loadBasemap', () => {
  it('nhận JSON đúng dạng', () => {
    expect(loadNetwork(JSON.parse(JSON.stringify(network))).edges).toHaveLength(18);
    expect(loadBasemap(JSON.parse(JSON.stringify(basemap))).features).toHaveLength(1);
  });

  it('từ chối JSON sai dạng', () => {
    expect(() => loadNetwork({ version: 2 })).toThrow('network.json sai định dạng');
    expect(() => loadNetwork(null)).toThrow('network.json sai định dạng');
    expect(() => loadBasemap({ type: 'Feature' })).toThrow('basemap.json sai định dạng');
  });
});
