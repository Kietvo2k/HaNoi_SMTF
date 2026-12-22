import { makeBridgeElevation } from './bridges.ts';
import type { CityRoad } from './city-types.ts';
import { densify, type P } from './ribbon.ts';

// Lưới cao độ mặt cầu cho đường xe chạy: xe sim (chỉ có x, y) bám đúng độ cao khi lên cầu.
export interface DeckGrid { x0: number; y0: number; cell: number; nx: number; ny: number; data: Float32Array }

const VEHICULAR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track']);

export function buildDeckGrid(
  roads: readonly CityRoad[], elev: ReturnType<typeof makeBridgeElevation>,
  box: { x0: number; y0: number; x1: number; y1: number }, cell = 4,
): DeckGrid {
  const nx = Math.ceil((box.x1 - box.x0) / cell) + 1;
  const ny = Math.ceil((box.y1 - box.y0) / cell) + 1;
  const g: DeckGrid = { x0: box.x0, y0: box.y0, cell, nx, ny, data: new Float32Array(nx * ny) };
  for (const r of roads) {
    if (r.b !== 1 || !VEHICULAR.has(r.k)) continue;
    const raw: P[] = [];
    for (let k = 0; k + 1 < r.p.length; k += 2) raw.push([r.p[k]!, r.p[k + 1]!]);
    const rad = Math.ceil((r.w / 2 + 0.5) / cell);
    for (const [x, y] of densify(raw, cell * 0.7)) {
      const cx = Math.floor((x - box.x0) / cell);
      const cy = Math.floor((y - box.y0) / cell);
      const h = elev(r, x, y);
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dy = -rad; dy <= rad; dy++) {
          const gx = cx + dx;
          const gy = cy + dy;
          if (gx < 0 || gy < 0 || gx >= nx || gy >= ny) continue;
          if (Math.hypot(dx, dy) * cell > r.w / 2 + 0.5 + cell * 0.5) continue;
          g.data[gy * nx + gx] = Math.max(g.data[gy * nx + gx]!, h);
        }
      }
    }
  }
  return g;
}

export function deckHeightAt(g: DeckGrid | null, x: number, north: number): number {
  if (!g) return 0;
  const gx = Math.floor((x - g.x0) / g.cell);
  const gy = Math.floor((north - g.y0) / g.cell);
  if (gx < 0 || gy < 0 || gx >= g.nx || gy >= g.ny) return 0;
  return g.data[gy * g.nx + gx]!;
}

/** Hàm cao độ mặt cầu cho cả thành phố: dựng lưới từ toàn bộ đường cầu (dùng chung worker và test). */
export function makeDeckSampler(
  roads: readonly CityRoad[], box: { x0: number; y0: number; x1: number; y1: number }, cell = 4,
  elev: ReturnType<typeof makeBridgeElevation> = makeBridgeElevation(roads),
): (x: number, north: number) => number {
  const g = buildDeckGrid(roads, elev, box, cell);
  return (x, north) => deckHeightAt(g, x, north);
}
