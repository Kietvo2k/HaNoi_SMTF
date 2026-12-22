import type { CityPoly, CityRoad } from './city-types.ts';
import { sampleDistanceField, type DistanceField } from './distance-field.ts';
import { rand01 } from './rand.ts';
import { maxScaleAt, MIN_TREE_SCALE, RoadEdgeIndex, treeClearanceM } from './road-edge.ts';
import { PolyIndex, RoadMask } from './spatial.ts';

// Rải cây và cột đèn tất định: cây OSM + dọc vỉa hè + trong công viên + quanh hồ; cột đèn dọc đường lớn.
export interface ScatterInput {
  roads: readonly CityRoad[];
  buildings: PolyIndex;
  water: PolyIndex;
  roadMask: RoadMask;
  green: readonly CityPoly[];
  waterPolys: readonly CityPoly[];
  osmTrees: readonly number[];
  osmLamps: readonly number[];
  /** 0..1: tỉ lệ cây rải thêm (nấc chất lượng). */
  density: number;
  /** Bãi sông: bụi cây rải ở nơi cách nước ≤ maxDist (m), xác suất giảm dần theo khoảng cách. */
  bush?: { df: DistanceField; maxDist: number };
}

const TREE_ROADS: Readonly<Record<string, { every: number; p: number; side: number }>> = {
  primary: { every: 11, p: 0.85, side: 1.5 }, trunk: { every: 11, p: 0.85, side: 1.5 },
  secondary: { every: 12, p: 0.75, side: 1.4 }, tertiary: { every: 13, p: 0.6, side: 1.2 },
  residential: { every: 16, p: 0.3, side: 0.9 }, unclassified: { every: 18, p: 0.25, side: 0.9 }, living_street: { every: 18, p: 0.25, side: 0.9 },
};
const LAMP_ROADS: Readonly<Record<string, number>> = { primary: 36, trunk: 36, secondary: 40, tertiary: 48 };
const LAKE_MAX_AREA = 600_000;

const area = (r: readonly number[]): number => {
  let s = 0;
  const n = r.length / 2;
  for (let i = 0; i < n; i++) s += r[i * 2]! * r[((i + 1) % n) * 2 + 1]! - r[((i + 1) % n) * 2]! * r[i * 2 + 1]!;
  return Math.abs(s) / 2;
};

/** Mỗi điểm dọc đường gấp khúc cách nhau `step` m: [x, y, hướng đơn vị x, hướng đơn vị y, thứ tự]. */
export function walkLine(p: readonly number[], step: number, start = 0): Array<[number, number, number, number, number]> {
  const out: Array<[number, number, number, number, number]> = [];
  let next = start;
  let acc = 0;
  let k = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i]!, ay = p[i + 1]!, bx = p[i + 2]!, by = p[i + 3]!;
    const l = Math.hypot(bx - ax, by - ay);
    if (l === 0) continue;
    while (next <= acc + l) {
      const t = (next - acc) / l;
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t, (bx - ax) / l, (by - ay) / l, k++]);
      next += step;
    }
    acc += l;
  }
  return out;
}

/** Tỉ lệ cây thường theo hạt giống (0,8–1,3). */
const treeScale = (seed: number): number => 0.8 + rand01(seed, 1) * 0.5;
/** Dư an toàn khi thu nhỏ cây sát đường (làm tròn float32 không làm tán chìa quá giới hạn). */
const FIT_MARGIN = 0.01;

export function scatterTrees(inp: ScatterInput): Float32Array {
  const out: number[] = [];
  const edges = new RoadEdgeIndex(inp.roads);
  const taken = new Set<string>();
  const free = (x: number, y: number, minDist: number): boolean => {
    const cx = Math.floor(x / minDist);
    const cy = Math.floor(y / minDist);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (taken.has(`${minDist}:${cx + a},${cy + b}`)) return false;
    return true;
  };
  const add = (x: number, y: number, seed: number, minDist = 3, bush = false): void => {
    if (!free(x, y, minDist)) return;
    // Cây sát lòng đường: thu nhỏ tán cho vừa (tán phủ vào đường ≤ 1 m), quá sát thì không đặt.
    const scale = bush ? 0.5 + rand01(seed, 1) * 0.6 : Math.min(treeScale(seed), maxScaleAt(edges.edgeDistance(x, y)) - FIT_MARGIN);
    if (!bush && scale < MIN_TREE_SCALE) return;
    taken.add(`${minDist}:${Math.floor(x / minDist)},${Math.floor(y / minDist)}`);
    out.push(x, -y, scale, bush ? (rand01(seed, 3) < 0.12 ? 2 : 3) : Math.floor(rand01(seed, 2) * 3));
  };
  const ok = (x: number, y: number): boolean => !inp.buildings.has(x, y) && !inp.water.has(x, y) && !inp.roadMask.has(x, y);

  for (let i = 0; i + 1 < inp.osmTrees.length; i += 2) {
    const x = inp.osmTrees[i]!, y = inp.osmTrees[i + 1]!;
    if (ok(x, y)) add(x, y, i + 7, 1.5);
  }

  for (const r of inp.roads) {
    const rule = TREE_ROADS[r.k];
    if (!rule || r.b === 1 || r.w < 4) continue;
    for (const [x, y, dx, dy, k] of walkLine(r.p, rule.every, rule.every * rand01(r.i, 9))) {
      const sign = k % 2 === 0 ? 1 : -1;
      if (rand01(r.i, k + 100) > rule.p * inp.density) continue;
      // Cách mép lòng đường đủ để tán (theo tỉ lệ của chính cây này) không chìa ra đường.
      const off = r.w / 2 + Math.max(0.35 + rule.side, treeClearanceM(treeScale(r.i * 131 + k)) + 0.05);
      const px = x - dy * off * sign;
      const py = y + dx * off * sign;
      if (ok(px, py)) add(px, py, r.i * 131 + k);
    }
  }

  for (const g of inp.green) {
    const o = g.p[0]!;
    const spacing = g.k === 'wood' ? 7 : g.k === 'park' ? 9 : 22;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < o.length; k += 2) {
      x0 = Math.min(x0, o[k]!); x1 = Math.max(x1, o[k]!);
      y0 = Math.min(y0, o[k + 1]!); y1 = Math.max(y1, o[k + 1]!);
    }
    if ((x1 - x0) * (y1 - y0) > 4e6) continue;
    const idx = new PolyIndex([g.p], 1e9);
    for (let x = x0; x <= x1; x += spacing) {
      for (let y = y0; y <= y1; y += spacing) {
        const jx = x + (rand01(g.i, Math.round(x * 7 + y)) - 0.5) * spacing * 0.8;
        const jy = y + (rand01(g.i, Math.round(y * 13 + x)) - 0.5) * spacing * 0.8;
        if (rand01(g.i, Math.round(x * 3 + y * 5)) > inp.density) continue;
        if (idx.has(jx, jy) && ok(jx, jy)) add(jx, jy, Math.round(jx * 31 + jy * 17), 4);
      }
    }
  }

  for (const w of inp.waterPolys) {
    const o = w.p[0]!;
    if (area(o) > LAKE_MAX_AREA) continue;
    const idx = new PolyIndex([w.p], 1e9);
    for (const [x, y, dx, dy, k] of walkLine([...o, o[0]!, o[1]!], 9)) {
      for (const side of [1, -1]) {
        const px = x - dy * 3 * side;
        const py = y + dx * 3 * side;
        if (!idx.has(px, py) && ok(px, py) && rand01(w.i, k) < 0.9 * inp.density) add(px, py, w.i * 17 + k, 5);
      }
    }
  }
  if (inp.bush) scatterBushes(inp, ok, add);
  return Float32Array.from(out);
}

const BUSH_STEP_M = 13;

/** Bụi cây (biến thể 3) và vài cây lẻ trên bãi sông: lưới có jitter, loại nhà/nước/lòng đường. */
function scatterBushes(
  inp: ScatterInput, ok: (x: number, y: number) => boolean, add: (x: number, y: number, seed: number, minDist?: number, bush?: boolean) => void,
): void {
  const { df, maxDist } = inp.bush!;
  for (let gx = df.x0; gx < df.x1; gx += BUSH_STEP_M) {
    for (let gy = df.y0; gy < df.y1; gy += BUSH_STEP_M) {
      const x = gx + rand01(Math.round(gx), Math.round(gy) + 1000) * BUSH_STEP_M;
      const y = gy + rand01(Math.round(gy), Math.round(gx) + 2000) * BUSH_STEP_M;
      const d = sampleDistanceField(df, x, y);
      if (d <= 0 || d > maxDist) continue;
      const p = (1 - d / maxDist) * 0.55 * inp.density;
      if (rand01(Math.round(x * 3), Math.round(y * 5)) > p || !ok(x, y)) continue;
      add(x, y, Math.round(x * 7 + y * 11), 4, true);
    }
  }
}

export function scatterLamps(inp: ScatterInput): Float32Array {
  const out: number[] = [];
  for (let i = 0; i + 1 < inp.osmLamps.length; i += 2) out.push(inp.osmLamps[i]!, -inp.osmLamps[i + 1]!, 0);
  for (const r of inp.roads) {
    const every = LAMP_ROADS[r.k];
    if (!every || r.b === 1 || r.w < 6) continue;
    for (const [x, y, dx, dy, k] of walkLine(r.p, every, every * rand01(r.i, 3))) {
      const sign = k % 2 === 0 ? 1 : -1;
      const off = r.w / 2 + 1.1;
      const px = x - dy * off * sign;
      const py = y + dx * off * sign;
      if (inp.buildings.has(px, py) || inp.water.has(px, py) || inp.roadMask.has(px, py)) continue;
      // Tay đèn quay vào lòng đường (trong cảnh z = −Bắc); góc đo quanh trục Y.
      out.push(px, -py, Math.atan2(-dx * sign, dy * sign));
    }
  }
  return Float32Array.from(out);
}
