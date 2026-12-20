import { M_PER_DEG_LAT, type Origin } from '@smtf/shared';

// Chuyển toạ độ sang hệ Mercator của MapLibre (cùng công thức MercatorCoordinate.fromLngLat).
// Vùng Hồ Gươm nhỏ (~1,5 km) nên khung cục bộ (mét) là affine quanh gốc; dùng chung một tỉ lệ
// cho x/y/z để khối hộp không bị méo.
export const EARTH_RADIUS_M = 6_371_008.8;
export const EARTH_CIRCUMFERENCE_M = 2 * Math.PI * EARTH_RADIUS_M;

export type Vec3 = [number, number, number];

export function mercatorX(lon: number): number {
  return (lon + 180) / 360;
}

export function mercatorY(lat: number): number {
  return (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
}

export function mercatorZ(altitudeM: number, lat: number): number {
  return altitudeM / (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180));
}

export function lonLatToMercator(lon: number, lat: number, altitudeM = 0): Vec3 {
  return [mercatorX(lon), mercatorY(lat), mercatorZ(altitudeM, lat)];
}

/** Mercator trên mỗi mét của khung cục bộ `lonLatToLocal` (khớp vị trí ảnh chụp của sim). */
export function mercatorPerLocalMeter(originLat: number): number {
  return 1 / (360 * M_PER_DEG_LAT * Math.cos((originLat * Math.PI) / 180));
}

/** Vị trí tương đối (đông/bắc/cao độ, mét so với gốc) sang Mercator: đông → +x, bắc → −y, lên → +z. */
export function localMetersToMercatorRelative(
  origin: Origin, eastM: number, northM: number, altitudeM = 0,
): Vec3 {
  const u = mercatorPerLocalMeter(origin[1]);
  return [eastM * u, 0 - northM * u, altitudeM * u];
}
