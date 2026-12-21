import type { NetworkData } from '@smtf/shared';

// Tên nút giao suy từ tên các cạnh nối vào (NetNode không có tên): bỏ tiền tố hành chính, ghép bằng ×.
const STREET_PREFIX = /^(?:Phố|Đường)\s+/u;

export function normalizeStreetName(name: string): string {
  return name.normalize('NFC').trim().replace(STREET_PREFIX, '').trim();
}

export function nodeDisplayName(network: NetworkData, nodeId: string): string {
  const names = new Set<string>();
  for (const e of network.edges) {
    if (e.from !== nodeId && e.to !== nodeId) continue;
    const name = normalizeStreetName(e.name);
    if (name !== '') names.add(name);
  }
  if (names.size === 0) return 'Nút giao không tên';
  return [...names].sort((a, b) => a.localeCompare(b, 'vi')).join(' × ');
}

export interface NodeOption { id: string; label: string }

/** Cửa vào/ra cho ô chọn: value vẫn là id nút gửi cho sim, nhãn hiển thị là tên phố. */
export function boundaryNodeOptions(network: NetworkData): NodeOption[] {
  return network.nodes
    .filter((n) => n.boundary)
    .map((n) => ({ id: n.id, label: nodeDisplayName(network, n.id) }));
}
