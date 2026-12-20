// Khung toạ độ phẳng cục bộ (mét, x hướng Đông, y hướng Bắc) quanh một gốc [lon, lat].
// Sim dùng để tính vị trí xe trong ảnh chụp; web dùng hàm ngược để vẽ lên bản đồ.
export const M_PER_DEG_LAT = 111_320;
export type Origin = readonly [number, number];

const cosLat = (lat: number): number => Math.cos((lat * Math.PI) / 180);

export function lonLatToLocal(origin: Origin, lon: number, lat: number): [number, number] {
  return [(lon - origin[0]) * M_PER_DEG_LAT * cosLat(origin[1]), (lat - origin[1]) * M_PER_DEG_LAT];
}

export function localToLonLat(origin: Origin, x: number, y: number): [number, number] {
  return [origin[0] + x / (M_PER_DEG_LAT * cosLat(origin[1])), origin[1] + y / M_PER_DEG_LAT];
}
