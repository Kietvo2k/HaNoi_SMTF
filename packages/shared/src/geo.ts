export type LonLat = readonly [number, number];
export type Turn = 'left' | 'straight' | 'right' | 'uturn';

const EARTH_RADIUS_M = 6_371_008.8;
const rad = (deg: number): number => (deg * Math.PI) / 180;

export function haversineM(a: LonLat, b: LonLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDeg(a: LonLat, b: LonLat): number {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1]))
    - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Góc lệch d trong [-180, 180): |d| ≤ 35 đi thẳng, |d| > 150 quay đầu, d > 0 rẽ phải.
export function turnOf(inBearing: number, outBearing: number): Turn {
  const d = ((outBearing - inBearing + 540) % 360) - 180;
  if (Math.abs(d) > 150) return 'uturn';
  if (Math.abs(d) <= 35) return 'straight';
  return d > 0 ? 'right' : 'left';
}
