import type { NetworkData, Origin } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo } from 'react';
import { roadOffsetExpression, roadWidthExpression, twoWayEdgeIds } from '../map/landmarks-geojson.ts';
import type { FramePair } from './frames.ts';
import { buildHeatIndex, HEAT_TAU_S, sampleHeat, type HeatIndex, type HeatSmoothState } from './heat.ts';

// Lớp nhiệt kẹt trên bản đồ (spec mục 6): tô màu từng cạnh theo v/c đã làm mượt 10 s.
const REFRESH_MS = 400;
const LANE_WIDTH_M = 3.2;
type HeatFC = {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: { id: string; lanes: number; widthM: number; offsetM: number; vc: number };
    geometry: { type: 'LineString'; coordinates: Array<[number, number]> };
  }>;
};

function heatData(network: NetworkData, twoWay: Set<string>, values: Float32Array): HeatFC {
  return {
    type: 'FeatureCollection',
    features: network.edges.map((e, i) => {
      const lanes = Math.max(1, e.lanes);
      return {
        type: 'Feature',
        properties: {
          id: e.id,
          lanes: e.lanes,
          widthM: lanes * LANE_WIDTH_M + 0.6,
          offsetM: twoWay.has(e.id) ? (lanes * LANE_WIDTH_M) / 2 : 0,
          vc: Math.min(1, Math.max(0, values[i] ?? 0)),
        },
        geometry: { type: 'LineString', coordinates: e.coords },
      };
    }),
  };
}

type Props = { map: MapLibreMap | null; frames: FramePair; origin: Origin | null; network: NetworkData; visible: boolean };

export function HeatLayer({ map, frames, origin, network, visible }: Props) {
  const index: HeatIndex | null = useMemo(
    () => (origin ? buildHeatIndex(network, origin) : null),
    [network, origin],
  );
  const twoWay = useMemo(() => twoWayEdgeIds(network), [network]);

  useEffect(() => {
    if (!map || !index) return;
    const container = map.getContainer();
    if (!map.getSource('nhiet')) {
      map.addSource('nhiet', { type: 'geojson', data: heatData(network, twoWay, new Float32Array(index.edges.length)) });
    }
    if (!map.getLayer('nhiet')) {
      const css = getComputedStyle(document.documentElement);
      const col = (name: string): string => css.getPropertyValue(name).trim();
      map.addLayer({
        id: 'nhiet', type: 'line', source: 'nhiet',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['interpolate', ['linear'], ['get', 'vc'], 0, col('--heat-free'), 0.5, col('--heat-mid'), 1, col('--heat-busy')],
          'line-width': roadWidthExpression('widthM', 2.5),
          'line-offset': roadOffsetExpression('offsetM'),
          'line-opacity': 0.72,
        },
      }, map.getLayer('pho-di-bo') ? 'pho-di-bo' : undefined);
    }
    try { map.setLayoutProperty('nhiet', 'visibility', visible ? 'visible' : 'none'); } catch { /* bản đồ đang tháo */ }
    container.dataset.heatVisible = String(visible);
    container.dataset.heatEdges = String(index.edges.length);
    container.dataset.heatMaxVc = '0';
    container.dataset.heatMeanVc = '0';

    let timer: ReturnType<typeof setInterval> | null = null;
    if (visible) {
      let smoothed: HeatSmoothState | null = null;
      const sample = (): void => {
        const f = frames.curr;
        if (!f) return;
        // Làm mượt theo thời gian mô phỏng (dt = chênh simTimeS giữa hai khung), không theo đồng hồ thật.
        const next = sampleHeat(index, f.buf, f.count, f.simTimeS, smoothed, HEAT_TAU_S);
        if (next === smoothed) return;
        smoothed = next;
        const src = map.getSource('nhiet') as unknown as { setData(d: unknown): void } | undefined;
        src?.setData(heatData(network, twoWay, smoothed.values));
        let max = 0;
        let sum = 0;
        for (const v of smoothed.values) { if (v > max) max = v; sum += v; }
        container.dataset.heatMaxVc = max.toFixed(3);
        container.dataset.heatMeanVc = (sum / Math.max(1, smoothed.values.length)).toFixed(3);
      };
      sample();
      timer = setInterval(sample, REFRESH_MS);
    }

    return () => {
      if (timer) clearInterval(timer);
      try {
        if (map.getLayer('nhiet')) map.removeLayer('nhiet');
        if (map.getSource('nhiet')) map.removeSource('nhiet');
      } catch { /* bản đồ đã tháo */ }
      delete container.dataset.heatVisible;
      delete container.dataset.heatEdges;
      delete container.dataset.heatMaxVc;
      delete container.dataset.heatMeanVc;
    };
  }, [map, index, twoWay, frames, network, visible]);

  if (!visible) return null;
  return (
    <div className="heat-legend" data-testid="heat-legend" aria-label="Thang nhiệt kẹt">
      <span>Thông thoáng</span>
      <span className="heat-scale" aria-hidden="true" />
      <span>Kẹt</span>
      <p className="heat-legend-note" data-testid="heat-proxy-note">
        v/c là proxy: mật độ PCU / mật độ kẹt giả định 0,14 PCU/m/làn.
      </p>
    </div>
  );
}
