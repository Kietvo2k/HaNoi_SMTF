import type { NetworkData } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo } from 'react';
import { useClosedEdges } from './closed-store.ts';

// Lớp vẽ cạnh đang chặn (đỏ gạch) và đoạn đường của xe đang chọn (cam đậm) trên bản đồ.
type EdgeFC = {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: { id: string };
    geometry: { type: 'LineString'; coordinates: Array<[number, number]> };
  }>;
};

function edgeFC(network: NetworkData, keep: (id: string) => boolean): EdgeFC {
  return {
    type: 'FeatureCollection',
    features: network.edges.filter((e) => keep(e.id)).map((e) => ({
      type: 'Feature',
      properties: { id: e.id },
      geometry: { type: 'LineString', coordinates: e.coords },
    })),
  };
}

type Props = { map: MapLibreMap | null; network: NetworkData; highlightEdgeId: string | null };

export function MapOverlays({ map, network, highlightEdgeId }: Props) {
  const closed = useClosedEdges((s) => s.closed);
  const closedData = useMemo(() => edgeFC(network, (id) => Boolean(closed[id])), [network, closed]);
  const hiData = useMemo(() => edgeFC(network, (id) => id === highlightEdgeId), [network, highlightEdgeId]);

  useEffect(() => {
    if (!map) return;
    if (!map.getSource('dong')) {
      map.addSource('dong', { type: 'geojson', data: edgeFC(network, () => false) });
    }
    const css = getComputedStyle(document.documentElement);
    const col = (name: string): string => css.getPropertyValue(name).trim();
    if (!map.getLayer('dong')) {
      map.addLayer({
        id: 'dong', type: 'line', source: 'dong',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': col('--overlay-closed'), 'line-width': 5, 'line-opacity': 0.85, 'line-dasharray': [2, 2] },
      });
    }
    if (!map.getSource('chon')) {
      map.addSource('chon', { type: 'geojson', data: edgeFC(network, () => false) });
    }
    if (!map.getLayer('chon')) {
      map.addLayer({
        id: 'chon', type: 'line', source: 'chon',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': col('--overlay-selected'), 'line-width': 7, 'line-opacity': 0.9 },
      });
    }
    return () => {
      try {
        if (map.getLayer('chon')) map.removeLayer('chon');
        if (map.getSource('chon')) map.removeSource('chon');
        if (map.getLayer('dong')) map.removeLayer('dong');
        if (map.getSource('dong')) map.removeSource('dong');
      } catch { /* bản đồ đã tháo */ }
    };
  }, [map, network]);

  useEffect(() => {
    if (!map) return;
    const src = map.getSource('dong') as unknown as { setData(d: unknown): void } | undefined;
    src?.setData(closedData);
  }, [map, closedData]);

  useEffect(() => {
    if (!map) return;
    const src = map.getSource('chon') as unknown as { setData(d: unknown): void } | undefined;
    src?.setData(hiData);
  }, [map, hiData]);

  return null;
}
