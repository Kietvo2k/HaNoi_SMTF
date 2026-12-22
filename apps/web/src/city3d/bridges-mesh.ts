import { addBeam, addBox, type RGB, type V3 } from './box.ts';
import { addRailing, addSlab, pierStations, pointAtS, sampleDeck, trussMembers, type DeckSample } from './bridge-geom.ts';
import type { CityRoad } from './city-types.ts';
import type { MeshBuilder } from './mesh-builder.ts';
import type { LayerId } from './protocol.ts';
import { Y } from './road-consts.ts';
import type { P } from './ribbon.ts';

// Cầu dựng thật: bản mặt dày, lan can, trụ chỉ trên nước (dốc dẫn/cầu cạn trên cạn là tường chắn đặc), giàn thép Long Biên,
// dầm hộp bê tông Chương Dương, cầu gỗ cong đỏ Thê Húc.
export type BridgeStyle = 'truss' | 'truss-lane' | 'box' | 'plain' | 'wood';
export interface BridgeCtx {
  elev: (r: CityRoad, x: number, n: number) => number;
  /** Chỗ được đặt trụ: trên nước hoặc lòng sông/bãi sông. */
  pierOk: (x: number, n: number) => boolean;
  /** Trên lòng đường bên dưới (nới `pad` m): phải để trống gầm cầu, không đặt trụ. */
  under?: ((x: number, n: number, pad: number) => boolean) | undefined;
  /** 0 nhẹ, 1 cân bằng, 2 đẹp: mật độ cột lan can. */
  detail: 0 | 1 | 2;
}
type Get = (id: LayerId) => MeshBuilder;

export function bridgeStyle(r: CityRoad): BridgeStyle {
  const name = r.n ?? '';
  if (/Long Biên/.test(name)) return r.k === 'rail' ? 'truss' : 'truss-lane';
  if (/Thê Húc/.test(name)) return 'wood';
  if (r.k === 'primary' || r.k === 'trunk' || r.k === 'secondary') return r.w >= 6 ? 'box' : 'plain';
  return 'plain';
}

const STEEL: RGB = [0.95, 0.95, 0.95];
const WHITE: RGB = [1, 1, 1];
const POST_EVERY = [6, 3.4, 2.6] as const;
const TRUSS_HALF = 5.6;
const TRUSS_SPAN_M = 92;
export const DECK_STEP_M = 6;
const WALL_MAX_M = 3;
const UNDER_PAD_M = 3;

const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const crossV = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Một trụ đặc có đế rộng, theo hướng cầu tại mẫu `p` (từ cao độ nước tới đáy bản mặt). */
function addPier(mb: MeshBuilder, p: DeckSample, bottomY: number, along: number, across: number): void {
  const ex = norm([p.ny, 0, p.nx]);
  const ey: V3 = [0, 1, 0];
  const ez = crossV(ex, ey);
  const baseTop = Math.min(bottomY - 0.5, 1.2);
  addBox(mb, [p.x, (baseTop - 3.5) / 2, -p.n], ex, ey, ez, [along * 1.5, (baseTop + 3.5) / 2, across * 0.5 + 1.0]);
  addBox(mb, [p.x, (bottomY + baseTop) / 2, -p.n], ex, ey, ez, [along, (bottomY - baseTop) / 2 + 0.05, across * 0.5]);
}

function addWoodPosts(mb: MeshBuilder, samples: readonly DeckSample[], offset: number, pierOk: BridgeCtx['pierOk']): void {
  const total = samples.at(-1)!.s;
  for (let s = 1.5; s < total; s += 3.6) {
    const p = pointAtS(samples, s);
    if (!pierOk(p.x, p.n)) continue;
    for (const side of [1, -1]) {
      const x = p.x + p.nx * offset * side;
      const z = -(p.n + p.ny * offset * side);
      addBeam(mb, [x, -1.8, z], [x, p.y - 0.2, z], 0.3, 0.3);
    }
  }
}

function addTrussSpans(get: Get, samples: readonly DeckSample[], ctx: BridgeCtx, halfDeck: number, bottomOf: (s: DeckSample) => number): void {
  const truss = get('truss');
  const total = samples.at(-1)!.s;
  const ok = (s: number): boolean => {
    const p = pointAtS(samples, s);
    return p.y > 4 && ctx.pierOk(p.x, p.n);
  };
  let s = 0;
  while (s < total) {
    while (s < total && !ok(s)) s += 6;
    const start = s;
    while (s < total && ok(s)) s += 6;
    const len = s - start;
    if (len < 50) continue;
    const spans = Math.max(1, Math.round(len / TRUSS_SPAN_M));
    const spanLen = len / spans;
    for (let k = 0; k < spans; k++) {
      const s0 = start + k * spanLen;
      const members = trussMembers(spanLen, { panel: 7.6, h0: 5.4, h1: 9.4 });
      const pos = (u: number, v: number, side: number): V3 => {
        const p = pointAtS(samples, s0 + u);
        return [p.x + p.nx * TRUSS_HALF * side, p.y + v, -(p.n + p.ny * TRUSS_HALF * side)];
      };
      for (const side of [1, -1]) {
        for (const m of members) {
          const chord = m.kind === 'top' || m.kind === 'bottom';
          addBeam(truss, pos(m.u0, m.v0, side), pos(m.u1, m.v1, side), chord ? 0.55 : 0.4, chord ? 0.55 : 0.4, STEEL);
        }
      }
      // giằng ngang trên đỉnh ở mọi mắt chẵn
      members.filter((m) => m.kind === 'vertical').forEach((m, vi) => {
        if (vi % 2 === 0) addBeam(truss, pos(m.u0, m.v1, 1), pos(m.u0, m.v1, -1), 0.35, 0.35, STEEL);
      });
      const pierP = pointAtS(samples, s0);
      addPier(get('pier'), pierP, bottomOf(pierP), 1.9, halfDeck * 2);
    }
    addPier(get('pier'), pointAtS(samples, start + len), bottomOf(pointAtS(samples, start + len)), 1.9, halfDeck * 2);
  }
}

/** Dựng toàn bộ kết cấu của một way cầu. `pts` là tim đường [x, Bắc]. */
export function addBridge(get: Get, r: CityRoad, pts: readonly P[], ctx: BridgeCtx): void {
  const style = bridgeStyle(r);
  if (style === 'truss-lane') return;
  const yAt = (x: number, n: number): number => Y.asphalt + ctx.elev(r, x, n) - 0.05;
  const samples = sampleDeck(pts, yAt, DECK_STEP_M);
  const under = ctx.under ?? (() => false);
  // Trên cạn chỉ đoạn dốc thấp mới là tường chắn đặc; cao hơn thì là cầu cạn đứng trên trụ, gầm để trống cho đường chui.
  const wall = (x: number, n: number): boolean => !ctx.pierOk(x, n) && ctx.elev(r, x, n) < WALL_MAX_M && !under(x, n, UNDER_PAD_M);
  const pierHere = (x: number, n: number): boolean => ctx.pierOk(x, n) || (!wall(x, n) && !under(x, n, UNDER_PAD_M));
  const post = POST_EVERY[ctx.detail];

  if (style === 'wood') {
    const half = r.w / 2 + 0.55;
    const red = get('redwood');
    addSlab(red, samples, half, 0.38, 1, () => false);
    addRailing(red, samples, half - 0.08, post, 1.0, WHITE);
    addWoodPosts(red, samples, half - 0.3, ctx.pierOk);
    return;
  }
  const mb = get('deck');
  if (style === 'truss') {
    const half = 5.0;
    addSlab(mb, samples, half, 1.3, 1, wall);
    const bottomOf = (s: DeckSample): number => s.y - 1.3;
    addTrussSpans(get, samples, ctx, half, bottomOf);
    const steel = get('truss');
    for (const side of [0.72, -0.72]) {
      for (let i = 0; i + 1 < samples.length; i++) {
        const a = samples[i]!;
        const b = samples[i + 1]!;
        addBeam(steel, [a.x + a.nx * side, a.y + 0.22, -(a.n + a.ny * side)], [b.x + b.nx * side, b.y + 0.22, -(b.n + b.ny * side)], 0.09, 0.18, STEEL);
      }
    }
    addRailing(get('railing'), samples, half - 0.1, post * 1.6, 0.7, WHITE);
    return;
  }
  const half = r.w / 2 + 0.25;
  const box = style === 'box';
  const thick = box ? 2.0 : 1.0;
  addSlab(mb, samples, half, thick, box ? 0.72 : 1, wall);
  addRailing(get('railing'), samples, half - 0.08, post, 1.05, WHITE);
  const spacing = box ? 30 : 24;
  for (const p of pierStations(samples, spacing, pierHere, 2.2)) addPier(get('pier'), p, p.y - thick, box ? 1.2 : 0.8, half * 2 * (box ? 0.7 : 0.8));
}
