import { lonLatToLocal, type NetworkData, type Origin, type Turn } from '@smtf/shared';

// Mạng đường đã "biên dịch" sang chỉ số và mảng gõ để sim chạy nhanh.
// Chỉ số cạnh/chuyển động = vị trí trong NetworkData (ổn định, dùng để phá hoà).
export interface EdgeGeometry { xs: Float64Array; ys: Float64Array; cum: Float64Array } // mét, khung cục bộ

export interface SimNetwork {
  source: NetworkData;
  origin: Origin;
  nodeIds: string[];
  nodeIndex: Map<string, number>;
  nodeBoundary: Uint8Array;
  edgeIds: string[];
  edgeIndex: Map<string, number>;
  edgeName: string[];
  edgeFrom: Int32Array;
  edgeTo: Int32Array;
  edgeLength: Float64Array;
  edgeSpeed: Float64Array;     // m/s
  edgeLanes: Int32Array;
  edgeLaneStart: Int32Array;   // làn đầu tiên của cạnh trong chỉ số làn toàn cục
  edgeTwoWay: Uint8Array;      // 1 nếu có cạnh ngược chiều
  laneCount: number;
  laneEdge: Int32Array;
  movementIds: string[];
  movementIndex: Map<string, number>;
  moveFrom: Int32Array;
  moveTo: Int32Array;
  moveTurn: Turn[];
  outMoves: Int32Array[];      // theo cạnh vào: các chuyển động đi ra
  entryEdges: Int32Array;      // cạnh từ nút biên vào trong khu
  exitEdges: Int32Array;       // cạnh từ trong khu ra nút biên
  geom: EdgeGeometry[];
}

const fail = (msg: string): never => { throw new Error(`Mạng mô phỏng: ${msg}`); };

function geometryOf(origin: Origin, coords: ReadonlyArray<readonly [number, number]>): EdgeGeometry {
  const n = coords.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const cum = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const c = coords[k]!;
    const [x, y] = lonLatToLocal(origin, c[0], c[1]);
    xs[k] = x;
    ys[k] = y;
    if (k > 0) cum[k] = cum[k - 1]! + Math.hypot(x - xs[k - 1]!, y - ys[k - 1]!);
  }
  return { xs, ys, cum };
}

export function compileNetwork(net: NetworkData): SimNetwork {
  const nodeIds = net.nodes.map((n) => n.id);
  const nodeIndex = new Map(nodeIds.map((id, i) => [id, i]));
  if (nodeIndex.size !== nodeIds.length) fail('có id nút trùng');
  const origin: Origin = [net.bbox[0], net.bbox[1]];
  const E = net.edges.length;
  const edgeIds = net.edges.map((e) => e.id);
  const edgeIndex = new Map(edgeIds.map((id, i) => [id, i]));
  if (edgeIndex.size !== E) fail('có id cạnh trùng');
  const edgeFrom = new Int32Array(E);
  const edgeTo = new Int32Array(E);
  const edgeLength = new Float64Array(E);
  const edgeSpeed = new Float64Array(E);
  const edgeLanes = new Int32Array(E);
  const edgeLaneStart = new Int32Array(E);
  let laneCount = 0;
  const pairs = new Set<string>();
  net.edges.forEach((ed, e) => {
    const f = nodeIndex.get(ed.from);
    const t = nodeIndex.get(ed.to);
    if (f === undefined || t === undefined) fail(`cạnh ${ed.id} trỏ tới nút không có`);
    if (!(ed.lanes >= 1) || !(ed.lengthM > 0) || !(ed.speedKmh > 0) || ed.coords.length < 2) {
      fail(`cạnh ${ed.id} có số làn, chiều dài, tốc độ hoặc toạ độ không hợp lệ`);
    }
    edgeFrom[e] = f!;
    edgeTo[e] = t!;
    edgeLength[e] = ed.lengthM;
    edgeSpeed[e] = ed.speedKmh / 3.6;
    edgeLanes[e] = ed.lanes;
    edgeLaneStart[e] = laneCount;
    laneCount += ed.lanes;
    pairs.add(`${ed.from}|${ed.to}`);
  });
  const laneEdge = new Int32Array(laneCount);
  for (let e = 0; e < E; e++) laneEdge.fill(e, edgeLaneStart[e]!, edgeLaneStart[e]! + edgeLanes[e]!);
  const edgeTwoWay = Uint8Array.from(net.edges, (ed) => (pairs.has(`${ed.to}|${ed.from}`) ? 1 : 0));

  const M = net.movements.length;
  const movementIds = net.movements.map((m) => m.id);
  const movementIndex = new Map(movementIds.map((id, i) => [id, i]));
  const moveFrom = new Int32Array(M);
  const moveTo = new Int32Array(M);
  const outLists: number[][] = Array.from({ length: E }, () => []);
  net.movements.forEach((m, k) => {
    const a = edgeIndex.get(m.fromEdge);
    const b = edgeIndex.get(m.toEdge);
    if (a === undefined || b === undefined) fail(`chuyển động ${m.id} trỏ tới cạnh không có`);
    moveFrom[k] = a!;
    moveTo[k] = b!;
    outLists[a!]!.push(k);
  });
  const nodeBoundary = Uint8Array.from(net.nodes, (n) => (n.boundary ? 1 : 0));
  const entry: number[] = [];
  const exit: number[] = [];
  for (let e = 0; e < E; e++) {
    if (nodeBoundary[edgeFrom[e]!] && !nodeBoundary[edgeTo[e]!]) entry.push(e);
    if (nodeBoundary[edgeTo[e]!] && !nodeBoundary[edgeFrom[e]!]) exit.push(e);
  }
  return {
    source: net, origin, nodeIds, nodeIndex, nodeBoundary,
    edgeIds, edgeIndex, edgeName: net.edges.map((e) => e.name.normalize('NFC')),
    edgeFrom, edgeTo, edgeLength, edgeSpeed, edgeLanes, edgeLaneStart, edgeTwoWay, laneCount, laneEdge,
    movementIds, movementIndex, moveFrom, moveTo, moveTurn: net.movements.map((m) => m.turn),
    outMoves: outLists.map((l) => Int32Array.from(l)),
    entryEdges: Int32Array.from(entry), exitEdges: Int32Array.from(exit),
    geom: net.edges.map((ed) => geometryOf(origin, ed.coords)),
  };
}
