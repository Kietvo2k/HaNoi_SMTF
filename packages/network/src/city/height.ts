import type { Tags } from '../osm.ts';

export type HeightQuality = 'height' | 'levels' | 'estimated';

const num = (v: string | undefined): number | null => {
  const n = Number.parseFloat((v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Biến thiên tất định trong [-1,3; +1,3] m theo id (băm số nguyên). */
function jitter(id: number): number {
  let x = (Math.imul(id | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  return (x % 2601) / 1000 - 1.3;
}

/** Quy tắc như City Lab Sài Gòn: height, rồi building:levels × 3,2 m, rồi ước theo diện tích (chỉnh cho Hà Nội: nhà ống). */
export function buildingHeight(tags: Tags, areaM2: number, id: number): { h: number; q: HeightQuality } {
  const height = num(tags.height);
  if (height) return { h: Math.round(height * 100) / 100, q: 'height' };
  const levels = num(tags['building:levels']);
  if (levels) return { h: Math.round(levels * 3.2 * 100) / 100, q: 'levels' };
  const base = areaM2 < 40 ? 7.5 : areaM2 < 120 ? 10.5 : areaM2 < 400 ? 14 : areaM2 < 1200 ? 18 : 25;
  return { h: Math.round((base + jitter(id)) * 100) / 100, q: 'estimated' };
}
