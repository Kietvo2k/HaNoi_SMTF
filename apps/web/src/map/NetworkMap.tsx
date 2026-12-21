import type { Basemap, NetworkData } from '@smtf/shared';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { edgesToGeoJson, signalsToGeoJson, type EdgeProps } from './network-geojson.ts';

type Props = {
  network: NetworkData;
  basemap: Basemap;
  onSelectEdge: (edge: EdgeProps) => void;
  onMapReady?: (map: maplibregl.Map | null) => void; // lớp vẽ xe (M2) cần bản đồ để chiếu toạ độ
};

export function NetworkMap({ network, basemap, onSelectEdge, onMapReady }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const onWindowError = (event: ErrorEvent): void => {
      if (!/Could not compile (fragment|vertex) shader/i.test(event.message ?? '')) return;
      // SwiftShader legacy (--use-gl=swiftshader) có thể ném lỗi biên dịch shader nội bộ MapLibre
      // ngay trước khi mất ngữ cảnh WebGL. Chặn lỗi chưa bắt; MapLibre sẽ tự khôi phục khi context trở lại.
      event.preventDefault();
    };
    window.addEventListener('error', onWindowError);
    const [w, s, e, n] = network.bbox;
    const map = new maplibregl.Map({
      container: container.current,
      style: { version: 8, sources: {}, layers: [{ id: 'nen', type: 'background', paint: { 'background-color': '#f4f1ea' } }] },
      bounds: [[w, s], [e, n]],
      fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: false, customAttribution: '© OpenStreetMap contributors (ODbL)' },
    });
    map.on('webglcontextlost', () => setWebglLost(true));
    map.on('webglcontextrestored', () => setWebglLost(false));
    map.on('load', () => {
      map.addSource('nuoc', { type: 'geojson', data: basemap });
      map.addLayer({ id: 'nuoc', type: 'fill', source: 'nuoc', paint: { 'fill-color': '#a9cfe8' } });
      map.addSource('duong', { type: 'geojson', data: edgesToGeoJson(network) });
      map.addLayer({
        id: 'duong', type: 'line', source: 'duong',
        paint: {
          'line-color': ['match', ['get', 'highway'], 'primary', '#c0392b', 'secondary', '#e67e22', 'tertiary', '#d4ac0d', '#7f8c8d'],
          'line-width': ['+', 1, ['get', 'lanes']],
        },
      });
      map.addSource('den', { type: 'geojson', data: signalsToGeoJson(network) });
      map.addLayer({
        id: 'den', type: 'circle', source: 'den',
        paint: { 'circle-radius': 5, 'circle-color': '#27ae60', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 },
      });
      map.on('click', 'duong', (ev) => {
        const f = ev.features?.[0];
        if (f) onSelectEdge(f.properties as EdgeProps);
      });
      map.on('idle', () => {
        const el = container.current;
        if (!el) return;
        el.dataset.renderedDuong = String(map.queryRenderedFeatures({ layers: ['duong'] }).length);
        el.dataset.renderedDen = String(map.queryRenderedFeatures({ layers: ['den'] }).length);
        el.dataset.renderedNuoc = String(map.queryRenderedFeatures({ layers: ['nuoc'] }).length);
      });
      setReady(true);
      onMapReady?.(map);
    });
    return () => {
      window.removeEventListener('error', onWindowError);
      onMapReady?.(null);
      map.remove();
    };
  }, [network, basemap, onSelectEdge, onMapReady]);

  return (
    <>
      <div ref={container} className="map" data-map-ready={ready ? 'true' : 'false'} role="region" aria-label="Bản đồ mạng đường khu Hồ Gươm" />
      {webglLost && (
        <div className="map-webgl-fallback" role="status" data-testid="map-webgl-fallback">
          WebGL tạm gián đoạn — đang khôi phục bản đồ…
        </div>
      )}
    </>
  );
}
