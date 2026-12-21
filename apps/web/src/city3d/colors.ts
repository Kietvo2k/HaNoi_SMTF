import { Color } from 'three';
import { rand01 } from './rand.ts';

// Bảng màu nhà theo vùng/loại: phố cổ (tường vàng kem, mái ngói đỏ nâu cho nhà nhỏ), khu Pháp (vàng ochre, cửa chớp xanh),
// nhà lớn (mái phẳng xám), cao tầng (kính). Mọi biến thiên tất định theo id.
const OLD_WALL = ['#e8d9a8', '#e2c777', '#d9cbb0', '#efe6d2', '#d4ae62', '#c9b7a4', '#e6d3a3', '#ddc08a', '#cfc2a8', '#eadfc4', '#e7c7a6', '#d7dcc6', '#c9d3d6', '#e9cfc8'];
const OLD_ROOF = ['#97502f', '#82432a', '#a15a38', '#74392a', '#8c4c33', '#9a5b40'];
const COLONIAL_WALL = ['#e6c27a', '#dcb066', '#eed395', '#e4c283', '#efd9a6', '#dfbb78', '#f2e3bc', '#d9bd8e'];
const COLONIAL_ROOF = ['#7d4a35', '#6e422f', '#6d7075', '#6c4e3c'];
const GLASS_WALL = ['#6f8ea4', '#7d9ab0', '#86a3b5', '#6a8799', '#7b8fa0', '#8aa6a8'];
const MODERN_WALL = ['#d9d0c0', '#cfc6b4', '#e6ddca', '#bdb5a5', '#c9bfae', '#e3cfa0', '#d8c2a0', '#cdd2c6', '#d6d9d9', '#e4d6c4', '#c8b9a6', '#e8e0d0', '#bfae96', '#d4c5ae'];
const APT_WALL = ['#d6c9b0', '#c8c2b5', '#cbb8a0', '#d9c7a8', '#e0d4b8', '#b9c0b4', '#d3b9a0', '#cfc8a8'];
const PUBLIC_WALL = ['#e9e0c8', '#e4d8b4', '#ded5c3', '#eadfbd', '#d9d2c0'];
const FLAT_ROOF = ['#8a857c', '#77726a', '#9a948a', '#a59f93', '#6f6a63', '#8e8f8a', '#b0a99b', '#7a7d80', '#8b7f73', '#9c9a8c'];
const GRAY_WALL = ['#b8b4aa', '#a9a59b', '#c4bfb3', '#b2b0a4', '#bcb7a6'];

/** Mái ngói đỏ (khoá màu) — nhà lớn không được dùng. */
export const ROOF_TILE_KEYS: ReadonlySet<string> = new Set([...OLD_ROOF, ...COLONIAL_ROOF.filter((c) => c !== '#6d7075')]);
export const TILE_AREA_MAX_M2 = 260;
export const TILE_HEIGHT_MAX_M = 18;

const cache = new Map<string, Color>();
function lin(hex: string): Color {
  let c = cache.get(hex);
  if (!c) {
    c = new Color(hex);
    cache.set(hex, c);
  }
  return c;
}
const pickKey = (list: readonly string[], r: number): string => list[Math.floor(r * list.length) % list.length]!;

/** 0 = không cửa sổ, 1 = cửa sổ thường, 2 = cửa chớp xanh (khu Pháp), 3 = mặt dựng kính. */
export type WindowKind = 0 | 1 | 2 | 3;
export interface BuildingColor {
  wall: [number, number, number];
  roof: [number, number, number];
  tile: boolean;
  wallKey: string;
  roofKey: string;
  windowKind: WindowKind;
}

const rgb = (hex: string, shade: number): [number, number, number] => {
  const c = lin(hex);
  return [c.r * shade, c.g * shade, c.b * shade];
};

/** Màu tường/mái (tuyến tính) theo loại, vùng, chiều cao, diện tích; biến thiên sáng nhẹ theo id. */
export function buildingColor(id: number, t: string, z: number, h: number, area: number): BuildingColor {
  const r1 = rand01(id, 11);
  const r2 = rand01(id, 23);
  const shade = 0.93 + rand01(id, 37) * 0.14;
  const small = area <= TILE_AREA_MAX_M2 && h <= TILE_HEIGHT_MAX_M;
  let wallKey: string;
  let roofKey: string;
  let tile = false;
  let kind: WindowKind = 1;
  if (h >= 40 || (t === 'com' && h >= 28)) {
    wallKey = pickKey(GLASS_WALL, r1);
    roofKey = pickKey(FLAT_ROOF, r2);
    kind = 3;
  } else if (t === 'ind') {
    wallKey = pickKey(GRAY_WALL, r1);
    roofKey = pickKey(FLAT_ROOF, r2);
  } else if (t === 'rel') {
    wallKey = pickKey(PUBLIC_WALL, r1);
    roofKey = small ? pickKey(OLD_ROOF, r2) : pickKey(FLAT_ROOF, r2);
    tile = small;
  } else if (z === 2) {
    wallKey = pickKey(COLONIAL_WALL, r1);
    roofKey = small ? pickKey(COLONIAL_ROOF, r2) : pickKey(FLAT_ROOF, r2);
    tile = small && ROOF_TILE_KEYS.has(roofKey);
    kind = 2;
  } else if (z === 1) {
    wallKey = pickKey(OLD_WALL, r1);
    roofKey = small ? pickKey(OLD_ROOF, r2) : pickKey(FLAT_ROOF, r2);
    tile = small;
  } else if (t === 'apt') {
    wallKey = pickKey(APT_WALL, r1);
    roofKey = pickKey(FLAT_ROOF, r2);
  } else if (t === 'pub') {
    wallKey = pickKey(PUBLIC_WALL, r1);
    roofKey = pickKey(FLAT_ROOF, r2);
  } else {
    wallKey = pickKey(MODERN_WALL, r1);
    const red = small && r2 < 0.3;
    roofKey = red ? pickKey(OLD_ROOF, r1) : pickKey(FLAT_ROOF, r2);
    tile = red;
  }
  return { wall: rgb(wallKey, shade), roof: rgb(roofKey, shade), tile, wallKey, roofKey, windowKind: kind };
}
