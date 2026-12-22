import { localToLonLat, type NetworkData, type Origin, type SignalView } from '@smtf/shared';
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo, useRef } from 'react';
import { approachStates, buildApproachIndex } from '../city3d/signal-logic.ts';
import { stopMarkSpecs } from '../city3d/stoplines.ts';
import type { Junction } from '../junction/model.ts';

// Đèn trên bản đồ: màu nằm ngay trên vạch dừng của từng hướng (đỏ/vàng/xanh thật của sim), mỗi giao lộ một chấm để bấm.
// Chấm là Marker của MapLibre nên tự đi theo bản đồ, không phải dựng lại React khi kéo hay xoay.
type Props = {
  map: MapLibreMap | null; network: NetworkData; origin: Origin | null; junctions: readonly Junction[];
  signals: SignalView | null; selectedId: string | null; onSelect: (id: string) => void;
};

export function SignalLayer({ map, network, origin, junctions, signals, selectedId, onSelect }: Props) {
  const index = useMemo(() => buildApproachIndex(network), [network]);
  const shown = useRef(new Map<string, number>());
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (!map || !origin) return;
    const css = getComputedStyle(document.documentElement);
    const col = (n: string): string => css.getPropertyValue(n).trim();
    const features = stopMarkSpecs(network as Parameters<typeof stopMarkSpecs>[0]).filter((m) => m.edgeId).map((m) => ({
      type: 'Feature' as const, properties: { id: m.edgeId },
      geometry: { type: 'LineString' as const, coordinates: [m.a, m.b].map((p) => localToLonLat(origin, p[0], p[1])) },
    }));
    if (map.getLayer('vach')) map.removeLayer('vach');
    if (map.getSource('vach')) map.removeSource('vach');
    map.addSource('vach', { type: 'geojson', promoteId: 'id', data: { type: 'FeatureCollection', features } });
    map.addLayer({
      id: 'vach', type: 'line', source: 'vach', minzoom: 14,
      paint: {
        'line-color': ['match', ['coalesce', ['feature-state', 'st'], 0], 2, col('--signal-green'), 1, col('--signal-amber'), col('--signal-red')],
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2, 17, 4, 19, 7],
      },
    }, map.getLayer('ten-duong') ? 'ten-duong' : undefined);
    const states = shown.current;
    return () => {
      states.clear();
      try {
        map.removeLayer('vach');
        map.removeSource('vach');
      } catch { /* bản đồ đã tháo */ }
    };
  }, [map, network, origin]);

  useEffect(() => {
    if (!map?.getSource('vach')) return;
    for (const [id, st] of approachStates(index, signals)) {
      if (shown.current.get(id) === st) continue;
      shown.current.set(id, st);
      map.setFeatureState({ source: 'vach', id }, { st });
    }
  }, [map, index, signals, origin]);

  useEffect(() => {
    if (!map || !origin) return;
    const els = buttons.current;
    const markers = junctions.filter((j) => j.signal).map((j) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'junction-dot';
      b.dataset.testid = `signal-ring-${j.id}`;
      b.title = j.name;
      b.addEventListener('click', (e) => { e.stopPropagation(); onSelect(j.id); });
      els.set(j.id, b);
      const marker = new maplibregl.Marker({ element: b }).setLngLat(localToLonLat(origin, j.x, j.y)).addTo(map);
      b.setAttribute('aria-label', `Xem giao lộ ${j.name}`); // sau addTo: Marker tự gán nhãn mặc định
      return marker;
    });
    return () => {
      for (const m of markers) m.remove();
      els.clear();
    };
  }, [map, origin, junctions, onSelect]);

  useEffect(() => {
    for (const [id, b] of buttons.current) b.setAttribute('aria-pressed', String(id === selectedId));
  }, [selectedId, junctions, map, origin]);

  return <span hidden data-testid="signal-layer" data-controllers={signals?.controllers.length ?? 0} />;
}
