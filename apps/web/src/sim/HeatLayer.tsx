import type { NetworkData, Origin } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo } from 'react';
import { roadOffsetExpression, roadWidthExpression, twoWayEdgeIds } from '../map/landmarks-geojson.ts';
import type { FramePair } from './frames.ts';
import { buildHeatIndex, HEAT_TAU_S, sampleHeat, type HeatIndex, type HeatSmoothState } from './heat.ts';

// Lớp nhiệt kẹt trên bản đồ (spec mục 6): tô màu từng cạnh theo v/c đã làm mượt 10 s.
const REFRESH_MS = 400;
const LANE_WIDTH_M = 3.2;
const FULL_WEIGHT_M = 50;
const LEVELS = 20; // chỉ cập nhật cạnh đổi ít nhất 1/20 thang, khỏi dựng lại cả lớp mỗi nhịp

function heatShape(network: NetworkData, twoWay: Set<string>) {
  return {
    type: 'FeatureCollection' as const,
    features: network.edges.map((e) => {
      const lanes = Math.max(1, e.lanes);
      return {
        type: 'Feature' as const,
        properties: { id: e.id, widthM: lanes * LANE_WIDTH_M, offsetM: twoWay.has(e.id) ? (lanes * LANE_WIDTH_M) / 2 : 0 },
        geometry: { type: 'LineString' as const, coordinates: e.coords },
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
      map.addSource('nhiet', { type: 'geojson', promoteId: 'id', data: heatShape(network, twoWay) });
    }
    if (!map.getLayer('nhiet')) {
      const css = getComputedStyle(document.documentElement);
      const col = (name: string): string => css.getPropertyValue(name).trim();
      map.addLayer({
        id: 'nhiet', type: 'line', source: 'nhiet',
        layout: { 'line-join': 'round', 'line-cap': 'butt' },
        paint: {
          'line-color': ['interpolate', ['linear'], ['coalesce', ['feature-state', 'vc'], 0], 0.3, col('--heat-free'), 0.55, col('--heat-mid'), 0.9, col('--heat-busy')],
          'line-width': roadWidthExpression('widthM', 2.5),
          'line-offset': roadOffsetExpression('offsetM'),
          // Đường thông thì để nguyên màu mặt đường; chỉ đoạn đang chậm mới tô.
          'line-opacity': ['interpolate', ['linear'], ['coalesce', ['feature-state', 'vc'], 0], 0.18, 0, 0.35, 0.85],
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
      // Đoạn vài mét trong nút chỉ cần một ô tô là mật độ vọt lên; hãm theo chiều dài để không báo kẹt giả.
      const damp = index.edges.map((e) => Math.min(1, e.lengthM / FULL_WEIGHT_M));
      const shown = new Int8Array(index.edges.length).fill(-1);
      const sample = (): void => {
        const f = frames.curr;
        if (!f) return;
        // Làm mượt theo thời gian mô phỏng (dt = chênh simTimeS giữa hai khung), không theo đồng hồ thật.
        const next = sampleHeat(index, f.buf, f.count, f.simTimeS, smoothed, HEAT_TAU_S);
        if (next === smoothed) return;
        smoothed = next;
        if (!map.getSource('nhiet')) return;
        smoothed.values.forEach((v, i) => {
          const level = Math.round(Math.min(1, Math.max(0, v * damp[i]!)) * LEVELS);
          if (shown[i] === level) return;
          shown[i] = level;
          map.setFeatureState({ source: 'nhiet', id: network.edges[i]!.id }, { vc: level / LEVELS });
        });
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
    <div className="heat-legend" data-testid="heat-legend" aria-label="Thang mức kẹt" title="Mật độ xe so với mật độ kẹt giả định 0,14 PCU/m/làn">
      <span>Chậm</span>
      <span className="heat-scale" aria-hidden="true"><i /><i /><i /></span>
      <span>Kẹt</span>
    </div>
  );
}
