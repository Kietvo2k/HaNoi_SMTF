import { lonLatToLocal, type NetworkData, type Origin } from '@smtf/shared';
import { buildTwoWaySet, cleanRoadPoints, LANE_WIDTH_M, type StaticMeshData } from './ribbon.ts';

// Lớp vạch kẻ đường 3D (z cao hơn mặt nhựa và lớp nhiệt để luôn đọc rõ làn và vạch dừng).
export const MARKING_Z_M = 0.098;
const YELLOW: readonly [number, number, number] = [250 / 255, 204 / 255, 21 / 255];
const WHITE: readonly [number, number, number] = [241 / 255, 245 / 255, 249 / 255];
const STOP_WHITE: readonly [number, number, number] = [1, 1, 1];
const INSET_M = 2.6;
const DASH_M = 3.0;
const GAP_M = 4.0;

interface Sampled { cum: number[]; pts: Array<[number, number]>; total: number }

function samplePolyline(pts: Array<[number, number]>): Sampled {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  }
  return { cum, pts, total: cum[cum.length - 1] ?? 0 };
}

function pointAt(s: Sampled, dist: number): { x: number; y: number; nx: number; ny: number; tx: number; ty: number } {
  const d = Math.min(Math.max(dist, 0), s.total);
  let k = 1;
  while (k < s.cum.length - 1 && s.cum[k]! < d) k++;
  const seg = s.cum[k]! - s.cum[k - 1]!;
  const t = seg > 1e-9 ? (d - s.cum[k - 1]!) / seg : 0;
  const x0 = s.pts[k - 1]![0];
  const y0 = s.pts[k - 1]![1];
  const dx = s.pts[k]![0] - x0;
  const dy = s.pts[k]![1] - y0;
  const len = Math.hypot(dx, dy) || 1;
  const tx = dx / len;
  const ty = dy / len;
  return { x: x0 + dx * t, y: y0 + dy * t, nx: -ty, ny: tx, tx, ty };
}

function pushQuad(
  pos: number[], col: number[], u: number, zU: number, rgb: readonly [number, number, number],
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number,
): void {
  const verts = [ax, ay, bx, by, cx, cy, bx, by, dx, dy, cx, cy];
  for (let i = 0; i < verts.length; i += 2) {
    pos.push(verts[i]! * u, -verts[i + 1]! * u, zU);
    col.push(rgb[0], rgb[1], rgb[2]);
  }
}

function pushLineSpan(
  pos: number[], col: number[], u: number, zU: number, rgb: readonly [number, number, number],
  s: Sampled, d0: number, d1: number, normalOffsetM: number, halfWidthM: number,
): void {
  const a = pointAt(s, d0);
  const b = pointAt(s, d1);
  const ax = a.x + a.nx * (normalOffsetM + halfWidthM);
  const ay = a.y + a.ny * (normalOffsetM + halfWidthM);
  const bx = a.x + a.nx * (normalOffsetM - halfWidthM);
  const by = a.y + a.ny * (normalOffsetM - halfWidthM);
  const cx = b.x + b.nx * (normalOffsetM + halfWidthM);
  const cy = b.y + b.ny * (normalOffsetM + halfWidthM);
  const dx = b.x + b.nx * (normalOffsetM - halfWidthM);
  const dy = b.y + b.ny * (normalOffsetM - halfWidthM);
  pushQuad(pos, col, u, zU, rgb, ax, ay, bx, by, cx, cy, dx, dy);
}

/** Tạo lưới vạch tim vàng, vạch chia làn đứt và vạch dừng tại nút đèn. */
export function buildRoadMarkings(network: NetworkData, origin: Origin, u: number): StaticMeshData {
  const twoWay = buildTwoWaySet(network.edges);
  const signalNodes = new Set(network.nodes.filter((n) => n.signal).map((n) => n.id));
  const drawnCenter = new Set<string>();
  const pos: number[] = [];
  const col: number[] = [];
  const zU = MARKING_Z_M * u;

  for (const edge of network.edges) {
    const pts = cleanRoadPoints(edge.coords.map(([lon, lat]) => lonLatToLocal(origin, lon, lat)));
    if (pts.length < 2) continue;
    const s = samplePolyline(pts);
    if (s.total < 5) continue;
    const tw = twoWay.has(edge.id);
    const startD = Math.min(INSET_M, s.total * 0.2);
    const endD = Math.max(startD, s.total - INSET_M);

    // Vạch tim vàng cho đường hai chiều (vẽ một lần cho mỗi cặp nút).
    const pairKey = edge.from < edge.to ? `${edge.from}|${edge.to}` : `${edge.to}|${edge.from}`;
    if (tw && !drawnCenter.has(pairKey) && endD - startD >= 2) {
      drawnCenter.add(pairKey);
      for (let i = 0; i < s.pts.length - 1; i++) {
        const segStart = Math.max(s.cum[i]!, startD);
        const segEnd = Math.min(s.cum[i + 1]!, endD);
        if (segEnd - segStart > 0.2) pushLineSpan(pos, col, u, zU, YELLOW, s, segStart, segEnd, 0, 0.08);
      }
    }

    const leftEdge = tw ? 0 : (Math.max(1, edge.lanes) * LANE_WIDTH_M) / 2;
    // Vạch chia làn trắng đứt nét cho đường ≥ 2 làn theo chiều đi.
    if (edge.lanes >= 2 && endD - startD >= 3) {
      for (let laneIdx = 1; laneIdx < edge.lanes; laneIdx++) {
        const off = leftEdge - laneIdx * LANE_WIDTH_M;
        for (let d = startD; d + 1.2 < endD; d += DASH_M + GAP_M) {
          pushLineSpan(pos, col, u, zU, WHITE, s, d, Math.min(endD, d + DASH_M), off, 0.06);
        }
      }
    }

    // Vạch dừng trắng ngang mặt đường trước nút có đèn tín hiệu.
    if (signalNodes.has(edge.to) && s.total > 5) {
      const stopD = Math.max(1, s.total - 2.3);
      const p = pointAt(s, stopD);
      const spanA = leftEdge - 0.15;
      const spanB = leftEdge - Math.max(1, edge.lanes) * LANE_WIDTH_M + 0.15;
      const halfT = 0.22;
      pushQuad(
        pos, col, u, zU, STOP_WHITE,
        p.x + p.nx * spanA + p.tx * halfT, p.y + p.ny * spanA + p.ty * halfT,
        p.x + p.nx * spanB + p.tx * halfT, p.y + p.ny * spanB + p.ty * halfT,
        p.x + p.nx * spanA - p.tx * halfT, p.y + p.ny * spanA - p.ty * halfT,
        p.x + p.nx * spanB - p.tx * halfT, p.y + p.ny * spanB - p.ty * halfT,
      );
    }
  }

  return { positions: new Float32Array(pos), colors: new Float32Array(col), vertexCount: pos.length / 3 };
}
