// Dữ liệu điều tiết lối vào không đèn (M8). Phương pháp (cố định, chạy lại cho cùng kết quả):
//   1. Nút "trong vùng" = nút đầu hoặc cuối của ít nhất một cạnh vùng (regionEdgeIds).
//   2. Meter = nút trong vùng KHÔNG có đèn (signal ≠ true), không phải cửa ngõ có đèn sẵn.
//   3. Cạnh vào của meter = cạnh không thuộc vùng, nút đầu NGOÀI vùng, nút cuối là meter, và có ít nhất
//      một chuyển động đi vào một cạnh vùng (để chuyển động đó đếm được là dòng vào vùng).
//   4. Sắp xếp theo id để kết quả xác định.
export interface RegionLike { regionEdgeIds: string[]; gateways: { nodeId: string }[] }
export interface MeterData { nodeId: string; inboundEdgeIds: string[] }
interface NetLike {
  nodes: { id: string; signal?: boolean }[];
  edges: { id: string; from: string; to: string }[];
  movements: { fromEdge: string; toEdge: string }[];
}

export function computeMeters(net: NetLike, region: RegionLike): MeterData[] {
  const edgeById = new Map(net.edges.map((e) => [e.id, e]));
  const regionEdges = new Set(region.regionEdgeIds);
  const regionNodes = new Set<string>();
  for (const id of region.regionEdgeIds) {
    const e = edgeById.get(id);
    if (!e) throw new Error(`cạnh vùng "${id}" không có trong mạng`);
    regionNodes.add(e.from);
    regionNodes.add(e.to);
  }
  const gateways = new Set(region.gateways.map((g) => g.nodeId));
  const signal = new Map(net.nodes.map((n) => [n.id, n.signal === true]));
  const byNode = new Map<string, Set<string>>();
  for (const mv of net.movements) {
    if (!regionEdges.has(mv.toEdge) || regionEdges.has(mv.fromEdge)) continue;
    const f = edgeById.get(mv.fromEdge);
    if (!f || regionNodes.has(f.from)) continue;
    if (!regionNodes.has(f.to) || signal.get(f.to) === true || gateways.has(f.to)) continue;
    if (!byNode.has(f.to)) byNode.set(f.to, new Set());
    byNode.get(f.to)!.add(f.id);
  }
  return [...byNode.keys()].sort().map((nodeId) => ({ nodeId, inboundEdgeIds: [...byNode.get(nodeId)!].sort() }));
}
