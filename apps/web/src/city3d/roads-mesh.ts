import { makeBridgeElevation } from './bridges.ts';
import type { CityRoad } from './city-types.ts';
import { MeshBuilder } from './mesh-builder.ts';
import type { LayerId } from './protocol.ts';
import { addDisc, addRibbon, densify, miterOffsets, type P } from './ribbon.ts';

// Mặt đường theo lớp chồng nhau (vỉa hè < bó vỉa < nhựa < vạch): cùng vật liệu gộp một mesh/lớp.
const VEHICULAR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'track']);
const PATHS = new Set(['footway', 'pedestrian', 'cycleway', 'path', 'steps']);
const SIDEWALK_W: Readonly<Record<string, number>> = { trunk: 2.6, primary: 2.6, secondary: 2.4, tertiary: 2.0, unclassified: 1.4, residential: 1.5, living_street: 1.2 };
const MARKED = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified']);
export const Y = { sidewalk: 0.1, curb: 0.12, asphalt: 0.14, marking: 0.16, path: 0.11, rail: 0.13 } as const;
const DECK_DEPTH = 1.3;

export type RoadLayers = Map<LayerId, MeshBuilder>;

const pairs = (flat: readonly number[]): P[] => {
  const out: P[] = [];
  for (let k = 0; k < flat.length; k += 2) out.push([flat[k]!, flat[k + 1]!]);
  return out;
};

/** Đoạn con của đường gấp khúc từ s0 đến s1 (m theo chiều dài). */
export function sliceLine(pts: readonly P[], s0: number, s1: number): P[] {
  const out: P[] = [];
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + l > s0 && acc < s1 && l > 0) {
      const t0 = Math.max(0, (s0 - acc) / l);
      const t1 = Math.min(1, (s1 - acc) / l);
      const pa: P = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const pb: P = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      if (out.length === 0) out.push(pa);
      out.push(pb);
    }
    acc += l;
  }
  return out;
}

function addStrip(mb: MeshBuilder, pts: readonly P[], yAt: (i: number) => number, dy: number): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / l;
    const nz = (b[0] - a[0]) / l;
    const v0 = mb.vertex(a[0], yAt(i), -a[1], nx, 0, nz);
    const v1 = mb.vertex(b[0], yAt(i + 1), -b[1], nx, 0, nz);
    const v2 = mb.vertex(b[0], yAt(i + 1) + dy, -b[1], nx, 0, nz);
    const v3 = mb.vertex(a[0], yAt(i) + dy, -a[1], nx, 0, nz);
    mb.tri(v0, v1, v2);
    mb.tri(v0, v2, v3);
  }
}

function dashes(mb: MeshBuilder, pts: readonly P[], lateral: number, yAt: (x: number, y: number) => number, dash: number, gap: number): void {
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) total += Math.hypot(pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]);
  for (let s = gap / 2; s + dash < total; s += dash + gap) {
    const seg = sliceLine(pts, s, s + dash);
    if (seg.length >= 2) addRibbon(mb, seg, 0.09, (i) => yAt(seg[i]![0], seg[i]![1]) + Y.marking, lateral);
  }
}

export function buildRoadLayers(roads: readonly CityRoad[]): RoadLayers {
  const layers: RoadLayers = new Map();
  const get = (id: LayerId): MeshBuilder => {
    let m = layers.get(id);
    if (!m) layers.set(id, (m = new MeshBuilder()));
    return m;
  };
  const elev = makeBridgeElevation(roads);

  for (const r of roads) {
    const bridge = r.b === 1;
    const raw = pairs(r.p);
    if (raw.length < 2) continue;
    const pts = bridge ? densify(raw, 12) : raw;
    const ground = (x: number, y: number): number => (bridge ? elev(r, x, y) : 0);
    const yAt = (base: number) => (i: number): number => base + ground(pts[i]![0], pts[i]![1]);
    const half = r.w / 2;

    if (VEHICULAR.has(r.k)) {
      const sw = SIDEWALK_W[r.k] ?? 0;
      if (!bridge && sw > 0 && r.w >= 4) {
        addRibbon(get('sidewalk'), pts, half + sw, yAt(Y.sidewalk));
        for (const e of [pts[0]!, pts.at(-1)!]) addDisc(get('sidewalk'), e, half + sw, Y.sidewalk);
      }
      if (!bridge) {
        addRibbon(get('curb'), pts, half + 0.35, yAt(Y.curb));
        for (const e of [pts[0]!, pts.at(-1)!]) addDisc(get('curb'), e, half + 0.35, Y.curb);
      }
      addRibbon(get('asphalt'), pts, half, yAt(Y.asphalt));
      if (!bridge) for (const e of [pts[0]!, pts.at(-1)!]) addDisc(get('asphalt'), e, half, Y.asphalt);
      if (MARKED.has(r.k) && r.w >= 5.5) {
        const mk = get('marking');
        if (!r.o) dashes(mk, pts, 0, ground, 3, 4);
        if (r.w >= 10) {
          dashes(mk, pts, r.w / 4, ground, 3, 5);
          dashes(mk, pts, -r.w / 4, ground, 3, 5);
        }
      }
      if (bridge) {
        const deck = get('deck');
        const off = miterOffsets(pts, half);
        const edge = (sign: number): P[] => pts.map((p, i) => [p[0] + sign * off[i]![0], p[1] + sign * off[i]![1]] as P);
        for (const sgn of [1, -1]) {
          const e = edge(sgn);
          addStrip(deck, e, yAt(Y.asphalt - DECK_DEPTH), DECK_DEPTH);
          addStrip(deck, e, yAt(Y.asphalt), 0.9);
        }
        addRibbon(deck, pts, half, yAt(Y.asphalt - DECK_DEPTH));
      }
    } else if (PATHS.has(r.k)) {
      addRibbon(get('path'), pts, Math.max(0.8, half), yAt(Y.path));
    } else if (r.k === 'crossing') {
      const a = pts[0]!;
      const b = pts.at(-1)!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 3 || len > 40) continue;
      const dx = (b[0] - a[0]) / len;
      const dy = (b[1] - a[1]) / len;
      for (let s = 0.6; s < len - 0.4; s += 1.0) {
        const c: P = [a[0] + dx * s, a[1] + dy * s];
        addRibbon(get('marking'), [[c[0] - dy * 1.5, c[1] + dx * 1.5], [c[0] + dy * 1.5, c[1] - dx * 1.5]], 0.25, () => Y.marking);
      }
    } else if (r.k === 'rail') {
      addRibbon(get('rail'), pts, 1.5, yAt(Y.rail));
    }
  }
  return layers;
}
