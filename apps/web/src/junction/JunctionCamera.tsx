import { SNAPSHOT_STRIDE, type NetworkData, type SignalView } from '@smtf/shared';
import { useEffect, useRef } from 'react';
import { edgeAt, LANE_M } from '../city3d/road-map.ts';
import { approachStates, buildApproachIndex } from '../city3d/signal-logic.ts';
import { stopMarkSpecs } from '../city3d/stoplines.ts';
import { displayedVehicles, roadMap } from '../sim/display.ts';
import type { Frame, FramePair } from '../sim/frames.ts';
import { incomingVehicles, type Approach, type Junction } from './model.ts';
import { depthOf, junctionCamera, projectPolygon, vehicleSolid, type Camera, type Solid, type V3 } from './projection.ts';

// Khung nhìn "camera AI" của giao lộ: dựng lại cảnh từ vị trí xe trong mô phỏng và vẽ khung nhận diện cho từng xe.
const SIZE: readonly V3[] = [[1.9, 0.7, 1.5], [4.4, 1.8, 1.5], [11, 2.5, 3]];
const NAME = ['Xe máy', 'Ô tô', 'Buýt'];
const PAINT = [['#4b5357', '#7c3b34', '#2f4d63', '#5d5a4c'], ['#c9cdce', '#3a4146', '#8d2f2a', '#e5e6e3', '#51626d'], ['#c98a1b']];
const LAMP = ['--signal-red', '--signal-amber', '--signal-green'];
const REACH_M = 95;
const FRAME_MS = 50;
const TRAIL_STEP_M = 0.8;
const TRAIL_POINTS = 30;
const TRAIL_JUMP_M = 15; // tua thời gian làm xe nhảy chỗ thì bỏ vệt cũ

interface Props {
  network: NetworkData; junction: Junction; approach: Approach | null; frames: FramePair;
  signals: SignalView | null; violators: ReadonlySet<number>; ambulances: readonly number[]; trackedId: number | null;
}

export function JunctionCamera({ network, junction, approach, frames, signals, violators, ambulances, trackedId }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ signals, violators, ambulances, trackedId });
  live.current = { signals, violators, ambulances, trackedId };

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const css = getComputedStyle(document.documentElement);
    const col = (n: string): string => css.getPropertyValue(n).trim();
    const lamp = LAMP.map(col);
    const [ground, asphalt, paint, box, alarm] = ['--cam-ground', '--cam-road', '--cam-paint', '--cam-box', '--cam-alarm'].map(col) as [string, string, string, string, string];
    const near = (x: number, y: number): boolean => Math.hypot(x - junction.x, y - junction.y) < REACH_M;
    const strips = roadStrips(network, near);
    const marks = stopMarkSpecs(network as Parameters<typeof stopMarkSpecs>[0]).filter((m) => near(m.a[0], m.a[1]));
    const index = buildApproachIndex(network);
    const dir = approach?.dir ?? ([0, 1] as const);
    const trails = new Map<number, Array<[number, number]>>();
    let raf = 0;
    let last = -Infinity;
    let counted: { frame: Frame | null; ids: Set<number> } = { frame: null, ids: new Set() };

    const poly = (pts: Array<[number, number]>, fill: string): void => {
      if (pts.length < 3) return;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };

    const draw = (now: number): void => {
      raf = requestAnimationFrame(draw);
      if (now - last < FRAME_MS) return;
      last = now;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w === 0 || h === 0) return;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cam = junctionCamera(junction.x, junction.y, dir, w, h);
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, w, h);
      for (const s of strips) poly(projectPolygon(cam, s), asphalt);
      for (const m of marks) poly(projectPolygon(cam, ribbon(m.a, m.b, m.halfW)), paint);
      const states = approachStates(index, live.current.signals);
      for (const a of junction.approaches) {
        if (states.has(a.edgeId)) drawLamp(cam, a, states.get(a.edgeId) ?? 0);
      }
      const seen = drawVehicles(cam, now, w, h);
      el.dataset.detected = String(seen);
    };

    const drawVehicles = (cam: Camera, now: number, w: number, h: number): number => {
      const { buf, count } = displayedVehicles(frames, now);
      const list: Array<{ depth: number; solid: Solid; id: number; cls: number; x: number; y: number }> = [];
      for (let k = 0; k < count; k++) {
        const o = k * SNAPSHOT_STRIDE;
        const x = buf[o + 1]!;
        const y = buf[o + 2]!;
        if (!near(x, y)) continue;
        const cls = SIZE[buf[o + 4]!] ? buf[o + 4]! : 1;
        const solid = vehicleSolid(cam, x, y, buf[o + 3]!, SIZE[cls]!);
        if (!solid) continue;
        const [x0, y0, x1, y1] = solid.box;
        if (x1 < 0 || y1 < 0 || x0 > w || y0 > h) continue;
        list.push({ depth: depthOf(cam, [x, y, 0]), solid, id: buf[o]!, cls, x, y });
      }
      list.sort((a, b) => b.depth - a.depth);
      if (frames.curr && frames.curr !== counted.frame) {
        counted = { frame: frames.curr, ids: new Set(incomingVehicles(junction, roadMap(), frames.curr).map((v) => v.id)) };
      }
      drawTrails(cam, list);
      for (const v of list) {
        const colors = PAINT[v.cls]!;
        for (const f of v.solid.faces) poly(f.pts, shade(colors[v.id % colors.length]!, f.shade));
      }
      const used: Array<[number, number, number, number]> = [];
      const boxes = list.map((v) => v.solid.box);
      ctx.font = '500 11px "Be Vietnam Pro", sans-serif';
      ctx.textBaseline = 'middle';
      let boxed = 0;
      for (const v of [...list].reverse()) {
        const bad = live.current.violators.has(v.id);
        const rescue = live.current.ambulances.includes(v.id);
        if (!bad && !rescue && !counted.ids.has(v.id)) continue; // xe đã qua nút: vẽ xe, không khoanh
        boxed++;
        const tracked = v.id === live.current.trackedId;
        const [x0, y0, x1, y1] = v.solid.box;
        ctx.strokeStyle = bad ? alarm : box;
        ctx.lineWidth = bad || tracked ? 3 : 1.25;
        ctx.strokeRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2);
        if (!bad && !tracked && y1 - y0 < 15) continue;
        const kind = rescue ? 'Cứu thương' : NAME[v.cls]!;
        const text = bad ? 'Vượt đèn đỏ' : `${kind} #${v.id}`;
        const tw = ctx.measureText(text).width + 8;
        const r: [number, number, number, number] = [x0 - 1, y0 - 17, x0 - 1 + tw, y0 - 1];
        if (r[0] < 0 || r[1] < 0 || r[2] > w || used.some((u) => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1])) continue;
        // Nhãn không được che xe khác; xe nào hết chỗ thì chỉ giữ khung.
        if (!bad && !tracked && boxes.some((q) => q !== v.solid.box && r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
        used.push(r);
        ctx.fillStyle = bad ? alarm : box;
        ctx.fillRect(r[0], r[1], tw, 16);
        ctx.fillStyle = bad ? '#fff' : '#111';
        ctx.fillText(text, r[0] + 4, r[1] + 8.5);
      }
      return boxed;
    };

    /** Vệt đường vừa đi của từng xe đang theo dõi, vẽ sát mặt đường và nằm dưới thân xe. */
    const drawTrails = (cam: Camera, list: ReadonlyArray<{ id: number; x: number; y: number }>): void => {
      const seen = new Set<number>();
      for (const v of list) {
        if (!counted.ids.has(v.id)) continue;
        seen.add(v.id);
        let t = trails.get(v.id);
        const end = t?.at(-1);
        const step = end ? Math.hypot(v.x - end[0], v.y - end[1]) : Infinity;
        if (!t || step > TRAIL_JUMP_M) trails.set(v.id, (t = [[v.x, v.y]]));
        else if (step > TRAIL_STEP_M) t.push([v.x, v.y]);
        if (t.length > TRAIL_POINTS) t.shift();
        const half = v.id === live.current.trackedId ? 0.35 : 0.14;
        for (let k = 1; k < t.length; k++) poly(projectPolygon(cam, ribbon(t[k - 1]!, t[k]!, half)), box);
      }
      for (const id of trails.keys()) if (!seen.has(id)) trails.delete(id);
    };

    const drawLamp = (cam: Camera, a: Approach, state: number): void => {
      const e = roadMap().byId.get(a.edgeId);
      if (!e) return;
      const p = edgeAt(e, Math.max(0, e.length - e.s1));
      const side = e.lanes * LANE_M + 1.2;
      const x = p.x + p.hy * side;
      const y = p.y - p.hx * side;
      const pole = projectPolygon(cam, [[x, y, 0], [x + 0.12, y, 0], [x + 0.12, y, 5.4], [x, y, 5.4]]);
      const head = projectPolygon(cam, [[x, y, 5.4], [x + 0.1, y, 5.4], [x, y, 5.5]])[0];
      const foot = pole[0];
      if (!head || !foot) return;
      ctx.strokeStyle = '#23282b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(foot[0], foot[1]);
      ctx.lineTo(head[0], head[1]);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(head[0], head[1], 5, 0, Math.PI * 2);
      ctx.fillStyle = lamp[state]!;
      ctx.fill();
      ctx.stroke();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [network, junction, approach, frames]);

  return <canvas ref={canvas} className="junction-camera" data-testid="junction-camera" data-detected="0" role="img" aria-label={`Khung nhìn giao lộ ${junction.name}, mỗi xe có một khung nhận diện`} />;
}

type P2 = readonly [number, number];

function ribbon(a: P2, b: P2, half: number): V3[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = (-(b[1] - a[1]) / l) * half;
  const ny = ((b[0] - a[0]) / l) * half;
  return [[a[0] + nx, a[1] + ny, 0], [b[0] + nx, b[1] + ny, 0], [b[0] - nx, b[1] - ny, 0], [a[0] - nx, a[1] - ny, 0]];
}

/** Mặt đường quanh nút: mỗi đoạn thẳng một dải, kéo dài nửa bề rộng ở hai đầu cho kín chỗ gập và lòng nút. */
function roadStrips(net: NetworkData, near: (x: number, y: number) => boolean): V3[][] {
  const pairs = new Set(net.edges.map((e) => `${e.from}|${e.to}`));
  const lanes = new Map(net.edges.map((e) => [e.id, e.lanes]));
  const out: V3[][] = [];
  for (const e of roadMap().edges) {
    const half = ((pairs.has(`${e.to}|${e.from}`) ? 2 : 1) * (lanes.get(e.id) ?? 1) * LANE_M) / 2 + 0.6;
    for (let k = 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1]!;
      const b = e.pts[k]!;
      if (!near(a[0], a[1]) && !near(b[0], b[1]) && !near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ex = ((b[0] - a[0]) / l) * half * 0.6;
      const ey = ((b[1] - a[1]) / l) * half * 0.6;
      out.push(ribbon([a[0] - ex, a[1] - ey], [b[0] + ex, b[1] + ey], half));
    }
  }
  return out;
}

function shade(hex: string, k: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${[16, 8, 0].map((s) => Math.round(((n >> s) & 255) * k)).join(',')})`;
}
