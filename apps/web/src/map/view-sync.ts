// Quy đổi góc nhìn giữa bản đồ 2D (tâm, mức phóng, xoay, nghiêng) và cảnh 3D (điểm nhìn, khoảng cách, góc).
export interface MapView { lon: number; lat: number; zoom: number; bearing: number; pitch: number }
export type FlatView = Pick<MapView, 'lon' | 'lat' | 'zoom'>
export interface OrbitView { x: number; y: number; dist: number; polar: number; azimuth: number }

const EARTH_M = 40_075_016.686;
const TILE_PX = 512;
const CITY_FOV_HALF = (45 * Math.PI) / 360;  // PerspectiveCamera(45) trong scene.ts
export const FLAT_TO_3D_POLAR = 58;          // bản đồ đang nhìn thẳng thì vào 3D nghiêng sẵn cho thấy nhà cửa
const RATIO = Math.tan(CITY_FOV_HALF);

const metresPerPx = (zoom: number, lat: number): number => (EARTH_M * Math.cos((lat * Math.PI) / 180)) / (TILE_PX * 2 ** zoom);

/** Khoảng cách camera 3D để chiều cao khung nhìn phủ đúng số mét như trên bản đồ. */
export function orbitFromMap(v: MapView, heightPx: number, toLocal: (lon: number, lat: number) => readonly [number, number]): OrbitView {
  const [x, y] = toLocal(v.lon, v.lat);
  const dist = (heightPx * metresPerPx(v.zoom, v.lat)) / 2 / RATIO;
  return { x, y, dist, polar: v.pitch < 20 ? FLAT_TO_3D_POLAR : v.pitch, azimuth: -v.bearing };
}

/** Về 2D: bản đồ luôn phẳng nên chỉ lấy lại tâm và mức phóng. */
export function mapFromOrbit(o: OrbitView, heightPx: number, toLonLat: (x: number, y: number) => readonly [number, number]): FlatView {
  const [lon, lat] = toLonLat(o.x, o.y);
  const mpp = (o.dist * 2 * RATIO) / heightPx;
  const zoom = Math.log2((EARTH_M * Math.cos((lat * Math.PI) / 180)) / (TILE_PX * mpp));
  return { lon, lat, zoom };
}

