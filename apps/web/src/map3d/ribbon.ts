import { lonLatToLocal, type NetEdge, type NetworkData, type Origin } from '@smtf/shared';
import { heatColor } from '../sim/heat.ts';

// Dải đường phẳng dựng từ chính hình học cạnh của network.json (đã qua test liên thông/hình học).
export const LANE_WIDTH_M = 3.5;
export const ROAD_Z_M = 0.08; // sát mặt đất, đủ nhô để không tranh độ sâu với mặt nền
const DUPLICATE_EPS_M = 1e-9;

export interface RibbonCorners { left: Float64Array; right: Float64Array; count: number }

export interface EdgeRange { start: number; count: number }

export interface RoadMesh {
  positions: Float32Array; // x,y,z tương đối theo Mercator (đã nhân tỉ lệ gốc)
  colors: Float32Array;    // rgb 0..1 mỗi đỉnh
  defaultColors: Float32Array;
  vertexCount: number;
  edgeRanges: EdgeRange[];
  unitsPerMeter: number;
}

type RGB = readonly [number, number, number];

const HIGHWAY_COLORS: Readonly<Record<string, RGB>> = Object.freeze({
  primary: [192 / 255, 57 / 255, 43 / 255],
  primary_link: [192 / 255, 57 / 255, 43 / 255],
  secondary: [230 / 255, 126 / 255, 34 / 255],
  secondary_link: [230 / 255, 126 / 255, 34 / 255],
  tertiary: [212 / 255, 172 / 255, 13 / 255],
});
const OTHER_COLOR: RGB = [127 / 255, 140 / 255, 141 / 255];

function defaultColor(highway: string): RGB {
  return HIGHWAY_COLORS[highway] ?? OTHER_COLOR;
}

function cleanPoints(points: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) <= DUPLICATE_EPS_M) continue;
    out.push([p[0], p[1]]);
  }
  return out;
}

/** Hai đường biên trái/phải của dải; trung điểm mỗi cặp đỉnh trùng đỉnh gốc, bề rộng không đổi. */
export function ribbonCorners(points: ReadonlyArray<readonly [number, number]>, widthM: number): RibbonCorners {
  const pts = cleanPoints(points);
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
      if (len <= 1e-9) [nx, ny] = [ax, ay]; // quay đầu 180°: lấy pháp tuyến đoạn trước
      else [nx, ny] = [sx / len, sy / len];
    }
    const x = pts[i]![0];
    const y = pts[i]![1];
    left[i * 2] = x + nx * half;
    left[i * 2 + 1] = y + ny * half;
    right[i * 2] = x - nx * half;
    right[i * 2 + 1] = y - ny * half;
  }
  return { left, right, count: n };
}

function edgeVertices(edge: NetEdge, origin: Origin, u: number): { xs: number[]; ys: number[]; count: number } {
  const pts = edge.coords.map(([lon, lat]) => lonLatToLocal(origin, lon, lat));
  const widthM = Math.max(1, edge.lanes) * LANE_WIDTH_M;
  const c = ribbonCorners(pts, widthM);
  const xs: number[] = [];
  const ys: number[] = [];
  // Mỗi đoạn 2 tam giác: [L_i, R_i, L_{i+1}, R_i, R_{i+1}, L_{i+1}] (cùng đỉnh khúc gãy nên không hở).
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
  return { xs, ys, count: xs.length };
}

/** Dựng toàn bộ dải đường của mạng (mét cục bộ → Mercator tương đối theo gốc). */
export function buildRoads(network: NetworkData, origin: Origin, unitsPerMeter: number): RoadMesh {
  const xsAll: number[] = [];
  const ysAll: number[] = [];
  const colorsArr: number[] = [];
  const edgeRanges: EdgeRange[] = [];
  const z = ROAD_Z_M * unitsPerMeter;
  for (const edge of network.edges) {
    const start = xsAll.length;
    const { xs, ys } = edgeVertices(edge, origin, unitsPerMeter);
    const [r, g, b] = defaultColor(edge.highway);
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

function parseRgb(css: string): RGB {
  const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(css);
  if (!m) return [0, 0, 0];
  return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
}

/** Cập nhật màu từng cạnh theo nhiệt kẹt (v/c) khi lớp nhiệt bật; tắt thì trả màu mặc định. */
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
