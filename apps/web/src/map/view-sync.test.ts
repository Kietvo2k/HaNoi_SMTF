import { loadNetwork } from '@smtf/network';
import { localToLonLat, lonLatToLocal, type Origin } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import { streetLabelsToGeoJson } from './street-labels.ts';
import { FLAT_TO_3D_POLAR, mapFromOrbit, orbitFromMap } from './view-sync.ts';

const origin: Origin = [105.8455, 21.0235];
const toLocal = (lon: number, lat: number) => lonLatToLocal(origin, lon, lat);
const toLonLat = (x: number, y: number) => localToLonLat(origin, x, y);

describe('đồng bộ góc nhìn 2D và 3D', () => {
  it('vào 3D rồi về 2D giữ nguyên tâm, mức phóng, hướng xoay và độ nghiêng', () => {
    const v = { lon: 105.852, lat: 21.029, zoom: 16.4, bearing: 37, pitch: 45 };
    const back = mapFromOrbit(orbitFromMap(v, 720, toLocal), 720, false, toLonLat);
    expect(back.lon).toBeCloseTo(v.lon, 7);
    expect(back.lat).toBeCloseTo(v.lat, 7);
    expect(back.zoom).toBeCloseTo(v.zoom, 6);
    expect(back.bearing).toBeCloseTo(37, 6);
    expect(back.pitch).toBeCloseTo(45, 6);
  });

  it('bản đồ nhìn thẳng: 3D nghiêng sẵn, về 2D lại phẳng', () => {
    const o = orbitFromMap({ lon: 105.852, lat: 21.029, zoom: 15, bearing: 0, pitch: 0 }, 720, toLocal);
    expect(o.polar).toBe(FLAT_TO_3D_POLAR);
    expect(mapFromOrbit(o, 720, true, toLonLat).pitch).toBe(0);
  });
});

describe('nhãn tên phố', () => {
  const net = loadNetwork(networkJson as unknown);
  const fc = streetLabelsToGeoJson(net);

  it('đủ mọi tên phố có trong dữ liệu, không bịa tên', () => {
    const real = new Set(net.edges.map((e) => e.name.normalize('NFC').trim()).filter((n) => n !== ''));
    expect(new Set(fc.features.map((f) => f.properties.name))).toEqual(real);
    expect(real.has('Phố Tràng Tiền')).toBe(true);
  });

  it('nối đoạn thành tuyến: số tuyến ít hơn hẳn số cạnh có tên', () => {
    expect(fc.features.length).toBeLessThan(net.edges.length / 3);
  });
});
