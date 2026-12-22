import { lonLatToLocal, type NetEdge, type NetworkData, type Origin } from '@smtf/shared';
import { heatColor } from '../sim/heat.ts';

// Dải đường phẳng dựng từ đồ thị network.json; đồng bộ chuẩn làn 3,2 m với lõi mô phỏng.
export const LANE_WIDTH_M = 3.2;
export const ROAD_Z_M = 0.08;
export const JUNCTION_Z_M = 0.075;
export const ASPHALT_RGB: readonly [number, number, number] = Object.freeze([47 / 255, 54 / 255, 64 / 255]);
const DUPLICATE_EPS_M = 1e-9;

export interface RibbonCorners { left: Float64Array; right: Float64Array; count: number }
export interface EdgeRange { start: number; count: number }
export interface StaticMeshData { positions: Float32Array; colors: Float32Array; vertexCount: number }

export interface RoadMesh {
  positions: Float32Array;
  colors: Float32Array;
  defaultColors: Float32Array;
  vertexCount: number;
  edgeRanges: EdgeRange[];
  unitsPerMeter: number;
}

type RGB = readonly [number, number, number];

export function cleanRoadPoints(points: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) <= DUPLICATE_EPS_M) continue;
    out.push([p[0], p[1]]);
  }
  return out;
}

export function buildTwoWaySet(edges: readonly NetEdge[]): Set<string> {
  const pairs = new Set(edges.map((e) => `${e.from}|${e.to}`));
  const out = new Set<string>();
  for (const e of edges) if (pairs.has(`${e.to}|${e.from}`)) out.add(e.id);
  return out;
}

/**
 * Hai đường biên trái/phải của dải đường.
 * `shiftRightM = 0` → đối xứng quanh tim; `shiftRightM = widthM / 2` → mép trái nằm trên tim, toàn bộ làn lệch sang phải.
 */
export function ribbonCorners(
  points: ReadonlyArray<readonly [number, number]>, widthM: number, shiftRightM = 0,
): RibbonCorners {
  const pts = cleanRoadPoints(points);
  const n = pts.length;
  const left = new Float64Array(n * 2);
  const right = new Float64Array(n * 2);
  if (n < 2) return { left, right, count: n };
  const normals: Array<[number, number]> = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1]![0] - pts[i]![0];
    const dy = pts[i + 1]![1] - pts[i]![1];
    const len = Math.hypot(dx, dy);
    normals.push([-dy / len, dx / len]);
  }
  const half = Math.max(0, widthM) / 2;
  const offLeft = half - shiftRightM;
  const offRight = -half - shiftRightM;
  for (let i = 0; i < n; i++) {
    let nx: number;
    let ny: number;
    if (i === 0) {
      [nx, ny] = normals[0]!;
    } else if (i === n - 1) {
      [nx, ny] = normals[n - 2]!;
    } else {
      const [ax, ay] = normals[i - 1]!;
      const [bx, by] = normals[i]!;
      const sx = ax + bx;
      const sy = ay + by;
      const len = Math.hypot(sx, sy);
      if (len <= 1e-9) [nx, ny] = [ax, ay];
      else [nx, ny] = [sx / len, sy / len];
    }
    const x = pts[i]![0];
    const y = pts[i]![1];
    left[i * 2] = x + nx * offLeft;
    left[i * 2 + 1] = y + ny * offLeft;
    right[i * 2] = x + nx * offRight;
    right[i * 2 + 1] = y + ny * offRight;
  }
  return { left, right, count: n };
}

function edgeVertices(edge: NetEdge, origin: Origin, u: number, twoWay: boolean): { xs: number[]; ys: number[] } {
  const pts = edge.coords.map(([lon, lat]) => lonLatToLocal(origin, lon, lat));
  const widthM = Math.max(1, edge.lanes) * LANE_WIDTH_M;
  const c = ribbonCorners(pts, widthM, twoWay ? widthM / 2 : 0);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < c.count - 1; i++) {
    const lx0 = c.left[i * 2]!;
    const ly0 = c.left[i * 2 + 1]!;
    const rx0 = c.right[i * 2]!;
    const ry0 = c.right[i * 2 + 1]!;
    const lx1 = c.left[(i + 1) * 2]!;
    const ly1 = c.left[(i + 1) * 2 + 1]!;
    const rx1 = c.right[(i + 1) * 2]!;
    const ry1 = c.right[(i + 1) * 2 + 1]!;
    const order: Array<readonly [number, number]> = [
      [lx0, ly0], [rx0, ry0], [lx1, ly1],
      [rx0, ry0], [rx1, ry1], [lx1, ly1],
    ];
    for (const [x, y] of order) {
      xs.push(x * u);
      ys.push(-y * u);
    }
  }
  return { xs, ys };
}

/** Dựng toàn bộ dải đường nhựa của mạng (tách làn hai chiều hết z-fighting). */
export function buildRoads(network: NetworkData, origin: Origin, unitsPerMeter: number): RoadMesh {
  const twoWay = buildTwoWaySet(network.edges);
  const xsAll: number[] = [];
  const ysAll: number[] = [];
  const colorsArr: number[] = [];
  const edgeRanges: EdgeRange[] = [];
  const z = ROAD_Z_M * unitsPerMeter;
  const [r, g, b] = ASPHALT_RGB;
  for (const edge of network.edges) {
    const start = xsAll.length;
    const { xs, ys } = edgeVertices(edge, origin, unitsPerMeter, twoWay.has(edge.id));
    for (let i = 0; i < xs.length; i++) {
      xsAll.push(xs[i]!);
      ysAll.push(ys[i]!);
      colorsArr.push(r, g, b);
    }
    edgeRanges.push({ start, count: xs.length });
  }
  const positions = new Float32Array(xsAll.length * 3);
  for (let i = 0; i < xsAll.length; i++) {
    positions[i * 3] = xsAll[i]!;
    positions[i * 3 + 1] = ysAll[i]!;
    positions[i * 3 + 2] = z;
  }
  const colors = new Float32Array(colorsArr);
  return {
    positions, colors, defaultColors: colors.slice(), vertexCount: xsAll.length, edgeRanges, unitsPerMeter,
  };
}

/** Dựng đĩa nhựa đường tại các nút giao ≥ 2 cạnh để bịt kín khe hở góc cua. */
export function buildJunctions(network: NetworkData, origin: Origin, u: number): StaticMeshData {
  const twoWay = buildTwoWaySet(network.edges);
  const degree = new Map<string, number>();
  const radius = new Map<string, number>();
  for (const e of network.edges) {
    const halfSpan = Math.max(1, e.lanes) * LANE_WIDTH_M * (twoWay.has(e.id) ? 1 : 0.5);
    for (const nid of [e.from, e.to]) {
      degree.set(nid, (degree.get(nid) ?? 0) + 1);
      radius.set(nid, Math.max(radius.get(nid) ?? 0, halfSpan));
    }
  }
  const pos: number[] = [];
  const col: number[] = [];
  const SIDES = 12;
  const z = JUNCTION_Z_M * u;
  const [r, g, b] = ASPHALT_RGB;
  for (const n of network.nodes) {
    if ((degree.get(n.id) ?? 0) < 2) continue;
    const rad = Math.min(18, Math.max(LANE_WIDTH_M * 0.65, radius.get(n.id) ?? 0));
    const [east, north] = lonLatToLocal(origin, n.lon, n.lat);
    const cx = east * u;
    const cy = -north * u;
    const rU = rad * u;
    for (let k = 0; k < SIDES; k++) {
      const a0 = (k / SIDES) * Math.PI * 2;
      const a1 = ((k + 1) / SIDES) * Math.PI * 2;
      pos.push(cx, cy, z, cx + Math.cos(a0) * rU, cy + Math.sin(a0) * rU, z, cx + Math.cos(a1) * rU, cy + Math.sin(a1) * rU, z);
      col.push(r, g, b, r, g, b, r, g, b);
    }
  }
  return { positions: new Float32Array(pos), colors: new Float32Array(col), vertexCount: pos.length / 3 };
}

function parseRgb(css: string): RGB {
  const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(css);
  if (!m) return [0, 0, 0];
  return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
}

/** Cập nhật màu từng cạnh theo nhiệt kẹt (v/c) khi lớp nhiệt bật; tắt thì trả màu nhựa đường mặc định. */
export function updateRoadHeat(roads: RoadMesh, vc: Float32Array | null, heatActive: boolean): void {
  for (let i = 0; i < roads.edgeRanges.length; i++) {
    const range = roads.edgeRanges[i]!;
    if (range.count === 0) continue;
    const from = range.start * 3;
    const to = (range.start + range.count) * 3;
    if (!heatActive || !vc || vc[i] === undefined) {
      roads.colors.set(roads.defaultColors.subarray(from, to), from);
      continue;
    }
    const rgb = parseRgb(heatColor(vc[i]!));
    for (let k = from; k < to; k += 3) {
      roads.colors[k] = rgb[0];
      roads.colors[k + 1] = rgb[1];
      roads.colors[k + 2] = rgb[2];
    }
  }
}
