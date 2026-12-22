import type { CityBuilding, CityPoly } from './city-types.ts';
import { inRing } from './spatial.ts';

// Cụm di tích Ngọc Sơn: OSM vẽ đền là khối nhà 12 m, Tháp Bút là trụ tròn 10 m và bọc cả hai bằng một "nhà" vô danh 17 m.
// Những khối đó bị ẩn, mô hình procedural (temple-model.ts) thay vào; dữ liệu nguồn không bị sửa.
type Pt = [number, number];

const centroid = (b: CityBuilding): Pt => {
  const o = b.p[0]!;
  const n = o.length / 2;
  let x = 0;
  let y = 0;
  for (let i = 0; i < o.length; i += 2) { x += o[i]!; y += o[i + 1]!; }
  return [x / n, y / n];
};

/** Vòng đảo: lỗ của một mặt nước chứa điểm `at` (m, [Đông, Bắc]); không có thì null. */
export function findIsland(water: readonly CityPoly[], at: Pt): number[] | null {
  for (const w of water) {
    if (!inRing(at[0], at[1], w.p[0] ?? [])) continue;
    for (let h = 1; h < w.p.length; h++) if (inRing(at[0], at[1], w.p[h]!)) return w.p[h]!;
  }
  return null;
}

/** Tâm khối OSM tên "Tháp Bút" (null nếu dữ liệu không có). */
export function towerSites(buildings: readonly CityBuilding[]): { pen: Pt | null } {
  const pen = buildings.find((b) => b.n === 'Tháp Bút');
  return { pen: pen ? centroid(pen) : null };
}

/** Khối OSM cần ẩn: tâm trong đảo, chính khối Tháp Bút, và nhà vô danh bao trùm Tháp Bút. */
export function makeHeritageHide(buildings: readonly CityBuilding[], island: readonly number[]): (b: CityBuilding) => boolean {
  const pen = towerSites(buildings).pen;
  return (b) => {
    const [cx, cy] = centroid(b);
    if (inRing(cx, cy, island)) return true;
    if (b.n === 'Tháp Bút') return true;
    return !b.n && pen !== null && inRing(pen[0], pen[1], b.p[0]!);
  };
}
