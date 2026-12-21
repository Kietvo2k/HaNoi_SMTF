import { Color } from 'three';
import { rand01 } from './rand.ts';

// Bảng màu nhà: phố cổ mái ngói đỏ nâu, thuộc địa vàng ochre, cao tầng kính xanh xám.
const OLD_WALL = ['#e6d6ae', '#e2c777', '#ddd1b9', '#eee7d8', '#d8b36a', '#cdb8a6', '#e9dcb8'];
const OLD_ROOF = ['#a8512f', '#8f4326', '#b55c36', '#7d3b25', '#9a4a2c'];
const COLONIAL_WALL = ['#e2bd6b', '#d9ac52', '#ecd9a0', '#d2a65a', '#e8c98a'];
const COLONIAL_ROOF = ['#8a4b32', '#7a4631', '#6d6f73'];
const GLASS_WALL = ['#7a95a8', '#86a0b0', '#8fa9b8', '#74909f'];
const MODERN_WALL = ['#d9d0c0', '#cfc6b4', '#e6ddca', '#bdb5a5', '#c9bfae', '#d4cab8'];
const APT_WALL = ['#d6c9b0', '#c8c2b5', '#cbb8a0', '#d9c7a8'];
const PUBLIC_WALL = ['#e9e0c8', '#e4d8b4', '#ded5c3'];
const CONCRETE_ROOF = ['#8a857c', '#77726a', '#9a948a'];
const GRAY_WALL = ['#b8b4aa', '#a9a59b', '#c4bfb3'];

const cache = new Map<string, Color>();
function lin(hex: string): Color {
  let c = cache.get(hex);
  if (!c) {
    c = new Color(hex);
    cache.set(hex, c);
  }
  return c;
}
const pick = (list: readonly string[], r: number): Color => lin(list[Math.floor(r * list.length) % list.length]!);

export interface BuildingColor { wall: [number, number, number]; roof: [number, number, number]; tile: boolean }

/** Màu tường/mái (tuyến tính) theo loại, vùng, chiều cao; biến thiên sáng nhẹ theo id. */
export function buildingColor(id: number, t: string, z: number, h: number): BuildingColor {
  const r1 = rand01(id, 11);
  const r2 = rand01(id, 23);
  const shade = 0.92 + rand01(id, 37) * 0.14;
  let wall: Color;
  let roof: Color;
  let tile = false;
  if (h >= 40 || (t === 'com' && h >= 28)) {
    wall = pick(GLASS_WALL, r1);
    roof = pick(CONCRETE_ROOF, r2);
  } else if (t === 'ind') {
    wall = pick(GRAY_WALL, r1);
    roof = pick(CONCRETE_ROOF, r2);
  } else if (t === 'rel') {
    wall = pick(PUBLIC_WALL, r1);
    roof = pick(OLD_ROOF, r2);
    tile = true;
  } else if (z === 2) {
    wall = pick(COLONIAL_WALL, r1);
    roof = pick(COLONIAL_ROOF, r2);
    tile = true;
  } else if (z === 1) {
    wall = pick(OLD_WALL, r1);
    roof = pick(OLD_ROOF, r2);
    tile = true;
  } else if (t === 'apt') {
    wall = pick(APT_WALL, r1);
    roof = pick(CONCRETE_ROOF, r2);
  } else if (t === 'pub') {
    wall = pick(PUBLIC_WALL, r1);
    roof = pick(CONCRETE_ROOF, r2);
  } else {
    wall = pick(MODERN_WALL, r1);
    roof = r2 < 0.35 ? pick(OLD_ROOF, r1) : pick(CONCRETE_ROOF, r2);
    tile = r2 < 0.35;
  }
  return { wall: [wall.r * shade, wall.g * shade, wall.b * shade], roof: [roof.r * shade, roof.g * shade, roof.b * shade], tile };
}
