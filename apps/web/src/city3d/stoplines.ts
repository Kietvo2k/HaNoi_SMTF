import { lonLatToLocal } from '@smtf/shared';
import type { MeshBuilder } from './mesh-builder.ts';
import { addRibbon, type P } from './ribbon.ts';
import { Y } from './road-consts.ts';

interface NetNode { id: string; lon: number; lat: number; signal: boolean }
interface NetEdge { id: string; from: string; to: string; lanes: number; coords: Array<[number, number]> }
export interface NetLite { bbox: number[]; nodes: NetNode[]; edges: NetEdge[] }

export interface StopMark { kind: 'line' | 'zebra'; a: P; b: P; halfW: number }

const LANE_M = 3.2;           // cùng LANE_WIDTH_M của sim
const LINE_BAND_M = 0.4;      // vạch dừng: dải 0..0,4 m ngay trước nút
const ZEBRA_NEAR_M = 5.0;     // vạch đi bộ: từ 5 m đến 8 m trước nút
const ZEBRA_FAR_M = 8.0;

/**
 * Vạch dừng và vạch đi bộ cho mỗi cạnh đi vào nút có đèn. Sim dừng xe khi đầu xe tới cuối cạnh (STOP_EPS_M = 0,05 m
 * trước nút), nên vạch dừng đặt sát nút để đầu xe nằm đúng trước vạch. Xe đi bên phải: hai chiều thì các làn nằm
 * bên phải tim (0 … lanes × 3,2 m); một chiều thì đối xứng quanh tim.
 */
export function stopMarkSpecs(net: NetLite): StopMark[] {
  const origin = [net.bbox[0]!, net.bbox[1]!] as const;
  const nodes = new Map(net.nodes.map((n) => [n.id, n]));
  const pairs = new Set(net.edges.map((e) => `${e.from}|${e.to}`));
  const out: StopMark[] = [];
  for (const e of net.edges) {
    const node = nodes.get(e.to);
    if (!node?.signal || e.coords.length < 2) continue;
    const a = lonLatToLocal(origin, e.coords.at(-2)![0], e.coords.at(-2)![1]);
    const b = lonLatToLocal(origin, e.coords.at(-1)![0], e.coords.at(-1)![1]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 6) continue;
    const dx = (b[0] - a[0]) / l;
    const dy = (b[1] - a[1]) / l;
    const rx = dy;
    const ry = -dx;
    const two = pairs.has(`${e.to}|${e.from}`);
    const l0 = two ? 0.12 : (-e.lanes * LANE_M) / 2;
    const l1 = two ? e.lanes * LANE_M : (e.lanes * LANE_M) / 2;
    const at = (back: number, lat: number): P => [b[0] - dx * back + rx * lat, b[1] - dy * back + ry * lat];
    out.push({ kind: 'line', a: at(LINE_BAND_M / 2, l0), b: at(LINE_BAND_M / 2, l1), halfW: LINE_BAND_M / 2 });
    if (l < ZEBRA_FAR_M + 4) continue;
    for (let lat = l0 + 0.45; lat < l1 - 0.25; lat += 1.0) {
      out.push({ kind: 'zebra', a: at(ZEBRA_NEAR_M, lat), b: at(ZEBRA_FAR_M, lat), halfW: 0.25 });
    }
  }
  return out;
}

export function addStopMarks(mb: MeshBuilder, marks: readonly StopMark[], yBase: number = Y.marking + 0.01): void {
  for (const m of marks) addRibbon(mb, [m.a, m.b], m.halfW, () => yBase);
}
