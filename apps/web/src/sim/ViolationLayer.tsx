import type { NetworkData, ViolationRecord } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';
import { useSimStore } from './store.ts';

// Lớp vi phạm trên bản đồ (spec mục 6): chấm đỏ tại nút/cạnh ghi nhận vi phạm.
const KIND_LABEL: Record<string, string> = { red_light: 'Vượt đèn đỏ', wrong_way: 'Đi sai chiều', banned_left_turn: 'Rẽ trái cấm' };

type Props = { map: MapLibreMap | null; network: NetworkData };

type Marker = { key: string; lon: number; lat: number; label: string };

function resolveMarkers(network: NetworkData, violations: readonly ViolationRecord[]): Marker[] {
  const nodes = new Map(network.nodes.map((n) => [n.id, n]));
  const edges = new Map(network.edges.map((e) => [e.id, e]));
  const out: Marker[] = [];
  for (const v of violations.slice(-40)) {
    let lon: number | null = null;
    let lat: number | null = null;
    if (v.nodeId) {
      const n = nodes.get(v.nodeId);
      if (n) { lon = n.lon; lat = n.lat; }
    }
    if (lon === null && v.edgeId) {
      const e = edges.get(v.edgeId);
      if (e && e.coords.length > 0) {
        const mid = e.coords[Math.floor(e.coords.length / 2)]!;
        lon = mid[0]; lat = mid[1];
      }
    }
    if (lon === null || lat === null) continue;
    out.push({ key: v.id, lon, lat, label: `${KIND_LABEL[v.kind] ?? v.kind} · ${v.plate}` });
  }
  return out;
}

export function ViolationLayer({ map, network }: Props) {
  const violations = useSimStore((s) => s.violations);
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

  const markers = useMemo(() => resolveMarkers(network, violations), [network, violations]);
  const positioned = useMemo(() => {
    if (!map) return [];
    void tick;
    return markers.map((m) => ({ ...m, p: map.project([m.lon, m.lat]) }));
  }, [map, markers, tick]);

  return (
    <div className="violation-layer" data-testid="violation-layer" data-count={positioned.length}>
      {positioned.map((m) => (
        <span key={m.key} className="violation-marker" data-testid="violation-marker" title={m.label} style={{ left: m.p.x, top: m.p.y }} />
      ))}
    </div>
  );
}
