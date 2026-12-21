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

/** Hướng của điểm so với tâm bbox mạng, theo trục lệch lớn hơn (Bắc/Nam/Đông/Tây). */
export function nodeDirection(bbox: NetworkData['bbox'], pos: { lon: number; lat: number }): string {
  const cx = (bbox[0] + bbox[2]) / 2;
  const cy = (bbox[1] + bbox[3]) / 2;
  const dx = pos.lon - cx;
  const dy = pos.lat - cy;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'phía Đông' : 'phía Tây';
  return dy >= 0 ? 'phía Bắc' : 'phía Nam';
}

export interface NodeOption { id: string; label: string }

/** Cửa vào/ra cho ô chọn: value vẫn là id nút gửi cho sim, nhãn hiển thị là tên phố (thêm hướng/số nếu trùng). */
export function boundaryNodeOptions(network: NetworkData): NodeOption[] {
  const base = network.nodes
    .filter((n) => n.boundary)
    .map((n) => ({ node: n, label: nodeDisplayName(network, n.id) }));
  const counts = new Map<string, number>();
  for (const item of base) counts.set(item.label, (counts.get(item.label) ?? 0) + 1);
  const used = new Set<string>();
  return base.map(({ node, label }) => {
    let final = label;
    if ((counts.get(label) ?? 0) > 1) final = `${label} (${nodeDirection(network.bbox, node)})`;
    if (used.has(final)) {
      let n = 2;
      while (used.has(`${final} · ${n}`)) n++;
      final = `${final} · ${n}`;
    }
    used.add(final);
    return { id: node.id, label: final };
  });
}
