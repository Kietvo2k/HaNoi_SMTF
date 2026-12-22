import type { MfdView, NetworkData } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';
import regionJson from '../../../../data/hoan-kiem/gating-region.json';
import { fmtSo } from './format.ts';
import { nodeDisplayName } from './node-label.ts';

// Lớp viền vùng điều tiết + biểu tượng nút cửa ngõ (đậm khi đang gating) trên bản đồ (spec 5.3, 6),
// cộng điểm meter (lối vào không đèn có đèn điều tiết lắp thêm, M8): xanh/đỏ theo trạng thái thật.
type Props = { map: MapLibreMap | null; network: NetworkData; mfd: MfdView | null };
type Pt = [number, number];

function convexHull(points: Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length <= 2) return pts;
  const cross = (o: Pt, a: Pt, b: Pt): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

export function GatingLayer({ map, network, mfd }: Props) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!map) return;
    const bump = (): void => setTick((t) => t + 1);
    bump();
    map.on('move', bump);
    map.on('resize', bump);
    return () => {
      map.off('move', bump);
      map.off('resize', bump);
    };
  }, [map]);

  const hull = useMemo(() => {
    const ids = new Set(regionJson.regionEdgeIds);
    const nodeById = new Map(network.nodes.map((n) => [n.id, n]));
    const coords: Pt[] = [];
    for (const e of network.edges) {
      if (!ids.has(e.id)) continue;
      for (const id of [e.from, e.to]) {
        const n = nodeById.get(id);
        if (n) coords.push([n.lon, n.lat]);
      }
    }
    return convexHull(coords);
  }, [network]);

  const gatewayNodes = useMemo(() => {
    const gw = new Set<string>((regionJson as { gateways: Array<{ nodeId: string }> }).gateways.map((g) => g.nodeId));
    return network.nodes.filter((n) => gw.has(n.id) || (mfd?.gatewayNodeIds.includes(n.id) ?? false));
  }, [network, mfd]);

  const meterNodes = useMemo(() => {
    const ids = new Set<string>((regionJson as { meters?: Array<{ nodeId: string }> }).meters?.map((m) => m.nodeId) ?? []);
    for (const id of mfd?.meterNodeIds ?? []) ids.add(id);
    return network.nodes.filter((n) => ids.has(n.id));
  }, [network, mfd]);

  const projected = useMemo(() => {
    if (!map) return [];
    void tick;
    return hull.map(([lon, lat]) => map.project([lon, lat]));
  }, [map, hull, tick]);

  const gateways = useMemo(() => {
    if (!map) return [];
    void tick;
    return gatewayNodes.map((n) => ({ node: n, p: map.project([n.lon, n.lat]) }));
  }, [map, gatewayNodes, tick]);

  const meters = useMemo(() => {
    if (!map) return [];
    void tick;
    return meterNodes.map((n) => ({ node: n, p: map.project([n.lon, n.lat]) }));
  }, [map, meterNodes, tick]);

  return (
    <div className="gating-layer" data-testid="gating-layer" data-active={String(mfd?.active ?? false)}>
      <svg className="gating-svg" aria-hidden="true">
        {projected.length >= 3 && (
          <polygon
            data-testid="gating-region"
            className={`gating-polygon${mfd?.active ? ' is-active' : ''}`}
            points={projected.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
          />
        )}
      </svg>
      {gateways.map(({ node, p }) => {
        const active = Boolean(mfd?.active && mfd.greenByNode && node.id in mfd.greenByNode);
        const green = active && mfd?.greenByNode ? mfd.greenByNode[node.id] : null;
        const name = nodeDisplayName(network, node.id);
        return (
          <div
            key={node.id}
            className={`gating-badge${active ? ' active' : ''}`}
            data-testid={`gating-badge-${node.id}`}
            data-active={String(active)}
            style={{ left: p.x, top: p.y }}
            title={active ? `${name}: đèn xanh vào ${fmtSo(green ?? 0)} giây` : `${name}: chưa giữ xe`}
          >
            {active ? fmtSo(green ?? 0) : ''}
          </div>
        );
      })}
      {meters.map(({ node, p }) => {
        const green = mfd?.active ? mfd.meterGreenS?.[node.id] : undefined;
        const state = green === undefined ? 'off' : mfd?.meterOpen?.[node.id] ? 'green' : 'red';
        return (
          <div
            key={node.id}
            className={`gating-meter ${state}`}
            data-testid={`gating-meter-${node.id}`}
            data-state={state}
            style={{ left: p.x, top: p.y }}
            title={`${nodeDisplayName(network, node.id)}: ${green === undefined ? 'chưa giữ xe' : green < 1 ? 'gần như đóng' : `đèn xanh ${fmtSo(green)} giây mỗi 30 giây`}`}
          />
        );
      })}
      <div className="gating-legend">
        <span><i className="gating-badge active" />Đèn có sẵn, số giây xanh</span>
        <span><i className="gating-meter green" />Cho vào</span>
        <span><i className="gating-meter red" />Đang giữ</span>
      </div>
    </div>
  );
}
