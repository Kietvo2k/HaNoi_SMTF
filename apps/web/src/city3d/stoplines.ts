import { buildRoadMap, edgeAt, LANE_M } from './road-map.ts';
import type { MeshBuilder } from './mesh-builder.ts';
import { addRibbon, type P } from './ribbon.ts';
import { Y } from './road-consts.ts';

interface NetNode { id: string; lon: number; lat: number; signal: boolean }
interface NetEdge { id: string; from: string; to: string; lanes: number; coords: Array<[number, number]> }
export interface NetLite { bbox: number[]; nodes: NetNode[]; edges: NetEdge[] }

export interface StopMark { kind: 'line' | 'zebra'; a: P; b: P; halfW: number; edgeId?: string }

const LINE_BAND_M = 0.4;      // vạch dừng: dải rộng 0,4 m, bắt đầu ngay sau chỗ đầu xe dừng
const ZEBRA_AHEAD_M = 0.5;    // vạch đi bộ: phía trước vạch dừng (về phía nút), sau vạch dừng 0,5 m
const ZEBRA_LEN_M = 3.2;

/**
 * Vạch dừng và vạch đi bộ cho mỗi cạnh đi vào nút có đèn. Xe dừng ở cuối cạnh được lớp hiển thị ánh xạ lùi về
 * cách tâm nút đúng khoảng rút `s1` (nửa bề rộng đường cắt ngang + 1 m), nên vạch dừng đặt ngay trước vị trí đó.
 * Xe đi bên phải: hai chiều thì các làn nằm bên phải tim (0 … lanes × 3,2 m); một chiều thì đối xứng quanh tim.
 */
export function stopMarkSpecs(net: NetLite): StopMark[] {
  const map = buildRoadMap(net);
  const nodes = new Map(net.nodes.map((n) => [n.id, n]));
  const pairs = new Set(net.edges.map((e) => `${e.from}|${e.to}`));
  const out: StopMark[] = [];
  for (const e of net.edges) {
    const node = nodes.get(e.to);
    if (!node?.signal || e.coords.length < 2) continue;
    const ce = map.byId.get(e.id);
    if (!ce || ce.length < 6) continue;
    const cut = ce.s1;
    const back = cut + LINE_BAND_M / 2;
    if (ce.length < back) continue;
    const base = edgeAt(ce, ce.length - back);
    const rx = base.hy;
    const ry = -base.hx;
    const two = pairs.has(`${e.to}|${e.from}`);
    const l0 = two ? 0.12 : (-e.lanes * LANE_M) / 2;
    const l1 = two ? e.lanes * LANE_M : (e.lanes * LANE_M) / 2;
    const at = (sAlong: number, lat: number): P => [base.x + base.hx * sAlong + rx * lat, base.y + base.hy * sAlong + ry * lat];
    out.push({ kind: 'line', a: at(0, l0), b: at(0, l1), halfW: LINE_BAND_M / 2, edgeId: e.id });
    // Vạch đi bộ nằm giữa vạch dừng và tâm nút (xe dừng ở vạch không đè lên vạch đi bộ).
    const zFar = Math.max(0.7, cut - ZEBRA_AHEAD_M);
    const zNear = Math.max(0.7, cut - ZEBRA_AHEAD_M - ZEBRA_LEN_M);
    if (zFar - zNear < 1.2) continue;
    const near = edgeAt(ce, ce.length - zNear);
    const far = edgeAt(ce, ce.length - zFar);
    for (let lat = l0 + 0.45; lat < l1 - 0.25; lat += 1.0) {
      const a: P = [near.x + near.hy * lat, near.y - near.hx * lat];
      const b: P = [far.x + far.hy * lat, far.y - far.hx * lat];
      out.push({ kind: 'zebra', a, b, halfW: 0.25 });
    }
  }
  return out;
}

export function addStopMarks(mb: MeshBuilder, marks: readonly StopMark[], yBase: number = Y.marking + 0.01): void {
  for (const m of marks) addRibbon(mb, [m.a, m.b], m.halfW, () => yBase);
}
