import type { Basemap, LandmarksData, NetworkData, Rules } from '@smtf/shared';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { landmarks as defaultLandmarks, rules as defaultRules } from '../data/hoan-kiem.ts';
import {
  bridgesToGeoJson, edgesWithWidthToGeoJson, islandsToGeoJson, pedestrianToGeoJson, roadWidthExpression,
} from './landmarks-geojson.ts';
import { MAP_THEME } from './map-theme.ts';
import { lakeLabel, streetLabelsToGeoJson } from './street-labels.ts';
import { signalsToGeoJson, type EdgeProps } from './network-geojson.ts';

type Props = {
  network: NetworkData;
  basemap: Basemap;
  landmarks?: LandmarksData;
  rules?: Rules;
  scenarioId?: string;
  hidePedestrianLegend?: boolean;
  onSelectEdge: (edge: EdgeProps) => void;
  onMapReady?: (map: maplibregl.Map | null) => void;
};

export function NetworkMap({
  network, basemap, landmarks = defaultLandmarks, rules = defaultRules, scenarioId = '', hidePedestrianLegend = false, onSelectEdge, onMapReady,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const mapRef = useRef<maplibregl.Map | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const onWindowError = (event: ErrorEvent): void => {
      if (!/Could not compile (fragment|vertex) shader/i.test(event.message ?? '')) return;
      event.preventDefault();
    };
    window.addEventListener('error', onWindowError);
    const [w, s, e, n] = network.bbox;
    const map = new maplibregl.Map({
      container: container.current,
      style: { version: 8, sources: {}, layers: [{ id: 'nen', type: 'background', paint: { 'background-color': MAP_THEME.background } }] },
      bounds: [[w, s], [e, n]],
      fitBoundsOptions: { padding: 24 },
      maxPitch: 60,
      dragRotate: false, // bản đồ 2D luôn phẳng, hướng bắc ở trên; muốn nghiêng và xoay thì sang 3D
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: { compact: false, customAttribution: '© OpenStreetMap contributors (ODbL)' },
    });
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    // GPU bị ngắt: gỡ mọi lớp phụ thuộc bản đồ cho tới khi dựng lại xong, không để cả trang hỏng theo.
    map.on('webglcontextlost', () => { setWebglLost(true); onMapReady?.(null); });
    map.on('webglcontextrestored', () => {
      setWebglLost(false);
      map.once('idle', () => onMapReady?.(map));
    });
    map.on('load', () => {
      map.addSource('nuoc', { type: 'geojson', data: basemap });
      map.addLayer({
        id: 'nuoc', type: 'fill', source: 'nuoc',
        paint: { 'fill-color': MAP_THEME.waterFill, 'fill-outline-color': MAP_THEME.waterOutline },
      });
      map.addSource('dao', { type: 'geojson', data: islandsToGeoJson(landmarks) });
      map.addLayer({
        id: 'dao', type: 'fill', source: 'dao',
        paint: { 'fill-color': MAP_THEME.parkFill, 'fill-outline-color': MAP_THEME.parkOutline },
      });
      map.addSource('duong', { type: 'geojson', data: edgesWithWidthToGeoJson(network) });
      map.addLayer({
        id: 'duong-vien', type: 'line', source: 'duong',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': MAP_THEME.roadCasing, 'line-width': roadWidthExpression('casingM', 3) },
      });
      map.addLayer({
        id: 'duong', type: 'line', source: 'duong',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['match', ['get', 'highway'], ['primary', 'secondary', 'tertiary'], MAP_THEME.roadMain, MAP_THEME.roadMinor],
          'line-width': roadWidthExpression('widthM', 1.6),
        },
      });
      map.addSource('cau', { type: 'geojson', data: bridgesToGeoJson(landmarks) });
      map.addLayer({
        id: 'cau-vien', type: 'line', source: 'cau',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': MAP_THEME.bridgeCasing, 'line-width': roadWidthExpression('widthM', 3.4) },
      });
      map.addLayer({
        id: 'cau', type: 'line', source: 'cau',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['match', ['get', 'kind'], 'footbridge', MAP_THEME.bridgeFoot, MAP_THEME.bridgeOther],
          'line-width': roadWidthExpression('widthM', 2.0),
        },
      });
      map.addSource('pho-di-bo', { type: 'geojson', data: pedestrianToGeoJson(network, rules) });
      map.addLayer({
        id: 'pho-di-bo', type: 'line', source: 'pho-di-bo',
        layout: { 'line-join': 'round', 'line-cap': 'round', visibility: 'none' },
        paint: { 'line-color': MAP_THEME.pedestrian, 'line-width': 5, 'line-dasharray': [2, 1.5], 'line-opacity': 0.9 },
      });
      map.addSource('den', { type: 'geojson', data: signalsToGeoJson(network) });
      map.addLayer({
        id: 'den', type: 'circle', source: 'den',
        paint: {
          'circle-radius': 3, 'circle-color': MAP_THEME.signalDot,
          'circle-stroke-color': MAP_THEME.signalDotStroke, 'circle-stroke-width': 1,
        },
      });
      // Style không có "glyphs" nên MapLibre tự vẽ chữ bằng phông của trang, không gọi mạng.
      void document.fonts.load('24px "Be Vietnam Pro"', 'Phố Tràng Tiền').catch(() => []).then(() => {
        if (mapRef.current !== map) return;
        const text = { 'text-color': MAP_THEME.label, 'text-halo-color': MAP_THEME.labelHalo, 'text-halo-width': 1.6 };
        map.addSource('ten-duong', { type: 'geojson', data: streetLabelsToGeoJson(network) });
        map.addLayer({
          id: 'ten-duong', type: 'symbol', source: 'ten-duong',
          filter: ['<=', ['get', 'rank'], ['step', ['zoom'], 1, 14.6, 2, 15.4, 3]],
          layout: {
            'symbol-placement': 'line', 'symbol-spacing': 420, 'symbol-sort-key': ['get', 'rank'], 'text-field': ['get', 'name'],
            'text-font': ['Be Vietnam Pro'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 17, 14], 'text-padding': 3,
            'text-offset': [0, 1], // nằm cạnh lòng đường: không đè xe, không bị chấm giao lộ che
          },
          paint: text,
        });
        map.addSource('ten-nuoc', { type: 'geojson', data: lakeLabel(basemap) });
        map.addLayer({
          id: 'ten-nuoc', type: 'symbol', source: 'ten-nuoc', minzoom: 14,
          layout: { 'text-field': ['get', 'name'], 'text-font': ['Be Vietnam Pro'], 'text-size': 13, 'text-max-width': 6 },
          paint: { ...text, 'text-color': MAP_THEME.waterLabel, 'text-halo-color': MAP_THEME.waterFill },
        });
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
      mapRef.current = null;
      onMapReady?.(null);
      map.remove();
    };
  }, [network, basemap, landmarks, rules, onSelectEdge, onMapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !map.getLayer('pho-di-bo')) return;
    map.setLayoutProperty('pho-di-bo', 'visibility', scenarioId === 'toi-cuoi-tuan' ? 'visible' : 'none');
  }, [ready, scenarioId]);

  const pedestrianOn = scenarioId === 'toi-cuoi-tuan' && !hidePedestrianLegend;

  return (
    <>
      <div ref={container} className="map" data-map-ready={ready ? 'true' : 'false'} role="region" aria-label="Bản đồ mạng đường khu Hồ Gươm" />
      {pedestrianOn && (
        <div className="pedestrian-legend" data-testid="pedestrian-legend">
          <span className="pedestrian-swatch" aria-hidden="true" />
          <span>Phố đi bộ cuối tuần quanh hồ</span>
        </div>
      )}
      {webglLost && (
        <div className="map-webgl-fallback" role="status" data-testid="map-webgl-fallback">
          Bản đồ tạm gián đoạn, đang khôi phục…
        </div>
      )}
    </>
  );
}
