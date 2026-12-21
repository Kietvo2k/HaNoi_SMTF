import type { NetEdge, NetNode, NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import { boundaryNodeOptions, nodeDirection, nodeDisplayName, normalizeStreetName } from './node-label.ts';

function node(id: string, boundary = false, pos: { lon?: number; lat?: number } = {}): NetNode {
  return {
    id, osmId: Number(id.replace(/^n/, '')) || 1, lon: pos.lon ?? 105.85, lat: pos.lat ?? 21.03, signal: false, boundary,
  };
}

function edge(id: string, from: string, to: string, name: string): NetEdge {
  return {
    id, from, to, osmWayId: 1, name, highway: 'residential', lanes: 1, speedKmh: 30, lengthM: 100,
    coords: [[105.85, 21.03], [105.851, 21.03]],
  };
}

function network(nodes: NetNode[], edges: NetEdge[]): NetworkData {
  return { version: 1, area: 'hoan-kiem', bbox: [105.84, 21.02, 105.86, 21.04], nodes, edges, movements: [], phases: [] };
}

describe('tên hiển thị nút giao từ tên các cạnh nối vào', () => {
  it('bỏ tiền tố Phố/Đường, ghép tên phố theo thứ tự tiếng Việt bằng dấu ×', () => {
    expect(normalizeStreetName(' Phố Đinh Tiên Hoàng ')).toBe('Đinh Tiên Hoàng');
    expect(normalizeStreetName('Đường Trần Quang Khải')).toBe('Trần Quang Khải');
    expect(normalizeStreetName('Ngõ Trạm')).toBe('Ngõ Trạm');
    const net = network(
      [node('n1', true)],
      [
        edge('e1', 'n1', 'n2', 'Phố Hàng Khay'),
        edge('e2', 'n3', 'n1', 'Phố Đinh Tiên Hoàng'),
        edge('e3', 'n1', 'n4', 'Phố Đinh Tiên Hoàng'),
      ],
    );
    expect(nodeDisplayName(net, 'n1')).toBe('Đinh Tiên Hoàng × Hàng Khay');
  });

  it('một tên phố thì trả đúng tên phố đó', () => {
    const net = network([node('n1', true)], [edge('e1', 'n1', 'n2', 'Phố Mã Mây')]);
    expect(nodeDisplayName(net, 'n1')).toBe('Mã Mây');
  });

  it('nút không có cạnh đặt tên không trả mã n…', () => {
    const net = network([node('n103012338', true)], [edge('e1', 'n103012338', 'n2', '  ')]);
    const label = nodeDisplayName(net, 'n103012338');
    expect(label).toBe('Nút giao không tên');
    expect(label).not.toMatch(/^n\d/);
  });

  it('danh sách cửa vào/ra giữ id nút làm value và nhãn là tên phố', () => {
    const net = network(
      [node('n103012338', true), node('n309635822', true), node('n9', false)],
      [
        edge('e1', 'n103012338', 'n2', 'Phố Cửa Đông'),
        edge('e2', 'n2', 'n309635822', 'Ngõ Trạm'),
      ],
    );
    expect(boundaryNodeOptions(net)).toEqual([
      { id: 'n103012338', label: 'Cửa Đông' },
      { id: 'n309635822', label: 'Ngõ Trạm' },
    ]);
  });
});

describe('phân biệt cửa vào/ra trùng tên', () => {
  const bbox: NetworkData['bbox'] = [105, 21, 106, 22];

  it('hướng theo trục lệch lớn hơn so với tâm bbox mạng', () => {
    expect(nodeDirection(bbox, { lon: 105.5, lat: 21.8 })).toBe('phía Bắc');
    expect(nodeDirection(bbox, { lon: 105.5, lat: 21.2 })).toBe('phía Nam');
    expect(nodeDirection(bbox, { lon: 105.8, lat: 21.5 })).toBe('phía Đông');
    expect(nodeDirection(bbox, { lon: 105.2, lat: 21.5 })).toBe('phía Tây');
    expect(nodeDirection(bbox, { lon: 105.7, lat: 21.55 })).toBe('phía Đông');
    expect(nodeDirection(bbox, { lon: 105.3, lat: 21.95 })).toBe('phía Bắc');
  });

  it('nhãn trùng thêm hướng; vẫn trùng thì thêm số thứ tự · 2', () => {
    const net = network(
      [
        node('n1', true, { lon: 105.855, lat: 21.03 }),
        node('n2', true, { lon: 105.858, lat: 21.028 }),
        node('n3', true, { lon: 105.85, lat: 21.035 }),
      ],
      [
        edge('e1', 'n1', 'n50', 'Phố Trần Quang Khải'),
        edge('e2', 'n2', 'n51', 'Phố Trần Quang Khải'),
        edge('e3', 'n3', 'n52', 'Phố Hàng Khay'),
      ],
    );
    expect(boundaryNodeOptions(net)).toEqual([
      { id: 'n1', label: 'Trần Quang Khải (phía Đông)' },
      { id: 'n2', label: 'Trần Quang Khải (phía Đông) · 2' },
      { id: 'n3', label: 'Hàng Khay' },
    ]);
  });

  it('mạng thật Hồ Gươm: 33 cửa vào/ra, mọi nhãn duy nhất', () => {
    const opts = boundaryNodeOptions(networkJson as unknown as NetworkData);
    expect(opts).toHaveLength(33);
    expect(new Set(opts.map((o) => o.label)).size).toBe(opts.length);
    expect(opts.some((o) => o.label === 'Trần Quang Khải (phía Đông) · 2')).toBe(true);
    expect(opts.some((o) => o.label === 'Hồng Hà (phía Bắc)')).toBe(true);
    expect(opts.some((o) => o.label === 'Hai Bà Trưng (phía Nam)')).toBe(true);
  });
});
