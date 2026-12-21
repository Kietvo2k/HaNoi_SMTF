import type { NetEdge, NetNode, NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { boundaryNodeOptions, nodeDisplayName, normalizeStreetName } from './node-label.ts';

function node(id: string, boundary = false): NetNode {
  return { id, osmId: Number(id.replace(/^n/, '')) || 1, lon: 105.85, lat: 21.03, signal: false, boundary };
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
