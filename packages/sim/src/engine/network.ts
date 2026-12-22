import {
  bearingDeg, lonLatToLocal, turnOf, type BannedTurnRule, type NetworkData, type Origin, type Turn,
} from '@smtf/shared';
import { edgeBends, movementSpeeds, type SlowPoint } from './turn-speed.ts';

// Mạng đường đã "biên dịch" sang chỉ số và mảng gõ để sim chạy nhanh.
// Chỉ số cạnh/chuyển động = vị trí trong NetworkData (ổn định, dùng để phá hoà).
// M5: thêm "cạnh bóng" (đảo một cạnh một chiều, chỉ xe liều sai chiều đi) và chuyển động rẽ trái cấm
// tổng hợp (chỉ xe liều rẽ cấm đi), đặt sau các cạnh/chuyển động thật để không đổi chỉ số cũ.
export interface EdgeGeometry { xs: Float64Array; ys: Float64Array; cum: Float64Array } // mét, khung cục bộ

export interface CompileOptions { bannedTurns?: readonly BannedTurnRule[] }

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
  edgeShadow: Int32Array;      // M5: cạnh thật → chỉ số cạnh bóng, -1 nếu không có
  shadowReal: Int32Array;      // M5: cạnh bóng → cạnh thật, -1 nếu là cạnh thật
  laneCount: number;
  laneEdge: Int32Array;
  movementIds: string[];
  movementIndex: Map<string, number>;
  moveFrom: Int32Array;
  moveTo: Int32Array;
  moveTurn: Turn[];
  moveSpeed: Float64Array;     // tốc độ tối đa khi qua nút theo lượt rẽ (m/s)
  edgeSlow: SlowPoint[][];     // chỗ gập gắt giữa cạnh
  outMoves: Int32Array[];      // theo cạnh vào: các chuyển động đi ra
  entryEdges: Int32Array;      // cạnh từ nút biên vào trong khu
  exitEdges: Int32Array;       // cạnh từ trong khu ra nút biên
  geom: EdgeGeometry[];
}

const fail = (msg: string): never => { throw new Error(`Mạng mô phỏng: ${msg}`); };
const nfc = (s: string): string => s.normalize('NFC');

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

const arrivalBearing = (coords: ReadonlyArray<readonly [number, number]>): number =>
  bearingDeg(coords[coords.length - 2]!, coords[coords.length - 1]!);
const departureBearing = (coords: ReadonlyArray<readonly [number, number]>): number =>
  bearingDeg(coords[0]!, coords[1]!);

export function compileNetwork(net: NetworkData, opts: CompileOptions = {}): SimNetwork {
  const nodeIds = net.nodes.map((n) => n.id);
  const nodeIndex = new Map(nodeIds.map((id, i) => [id, i]));
  if (nodeIndex.size !== nodeIds.length) fail('có id nút trùng');
  const origin: Origin = [net.bbox[0], net.bbox[1]];
  const E0 = net.edges.length;
  const realIds = net.edges.map((e) => e.id);
  const realIndex = new Map(realIds.map((id, i) => [id, i]));
  if (realIndex.size !== E0) fail('có id cạnh trùng');
  const pairs = new Set<string>();
  net.edges.forEach((ed) => {
    const f = nodeIndex.get(ed.from);
    const t = nodeIndex.get(ed.to);
    if (f === undefined || t === undefined) fail(`cạnh ${ed.id} trỏ tới nút không có`);
    if (!(ed.lanes >= 1) || !(ed.lengthM > 0) || !(ed.speedKmh > 0) || ed.coords.length < 2) {
      fail(`cạnh ${ed.id} có số làn, chiều dài, tốc độ hoặc toạ độ không hợp lệ`);
    }
    pairs.add(`${ed.from}|${ed.to}`);
  });
  // Cạnh bóng cho mọi cạnh một chiều (không có cạnh ngược cùng đầu-cuối).
  const shadowOfReal: number[] = [];
  for (let e = 0; e < E0; e++) {
    const ed = net.edges[e]!;
    if (!pairs.has(`${ed.to}|${ed.from}`)) shadowOfReal.push(e);
  }
  const E = E0 + shadowOfReal.length;
  const edgeIds = realIds.concat(shadowOfReal.map((e) => `sh:${realIds[e]!}`));
  const edgeIndex = new Map(edgeIds.map((id, i) => [id, i]));
  const edgeName: string[] = net.edges.map((e) => e.name.normalize('NFC'));
  for (const r of shadowOfReal) edgeName.push(net.edges[r]!.name.normalize('NFC'));
  const edgeFrom = new Int32Array(E);
  const edgeTo = new Int32Array(E);
  const edgeLength = new Float64Array(E);
  const edgeSpeed = new Float64Array(E);
  const edgeLanes = new Int32Array(E);
  const edgeLaneStart = new Int32Array(E);
  const edgeTwoWay = new Uint8Array(E);
  const edgeShadow = new Int32Array(E).fill(-1);
  const shadowReal = new Int32Array(E).fill(-1);
  let laneCount = 0;
  net.edges.forEach((ed, e) => {
    edgeFrom[e] = nodeIndex.get(ed.from)!;
    edgeTo[e] = nodeIndex.get(ed.to)!;
    edgeLength[e] = ed.lengthM;
    edgeSpeed[e] = ed.speedKmh / 3.6;
    edgeLanes[e] = ed.lanes;
    edgeLaneStart[e] = laneCount;
    laneCount += ed.lanes;
    edgeTwoWay[e] = pairs.has(`${ed.to}|${ed.from}`) ? 1 : 0;
  });
  shadowOfReal.forEach((r, k) => {
    const s = E0 + k;
    const ed = net.edges[r]!;
    edgeFrom[s] = nodeIndex.get(ed.to)!;
    edgeTo[s] = nodeIndex.get(ed.from)!;
    edgeLength[s] = ed.lengthM;
    edgeSpeed[s] = ed.speedKmh / 3.6;
    edgeLanes[s] = ed.lanes;
    edgeLaneStart[s] = laneCount;
    laneCount += ed.lanes;
    edgeShadow[r] = s;
    shadowReal[s] = r;
  });
  const laneEdge = new Int32Array(laneCount);
  for (let e = 0; e < E; e++) laneEdge.fill(e, edgeLaneStart[e]!, edgeLaneStart[e]! + edgeLanes[e]!);

  interface RawMove { id: string; from: number; to: number; turn: Turn }
  const moves: RawMove[] = net.movements.map((m) => {
    const a = realIndex.get(m.fromEdge);
    const b = realIndex.get(m.toEdge);
    if (a === undefined || b === undefined) fail(`chuyển động ${m.id} trỏ tới cạnh không có`);
    return { id: m.id, from: a!, to: b!, turn: m.turn };
  });
  const haveMove = new Map(moves.map((m) => [`${m.from}>${m.to}`, m.id]));
  const addMove = (from: number, to: number, turn: Turn): void => {
    const key = `${from}>${to}`;
    if (haveMove.has(key)) return;
    const id = `${edgeIds[from]!}>${edgeIds[to]!}`;
    haveMove.set(key, id);
    moves.push({ id, from, to, turn });
  };
  // Chuyển động bóng: mọi cạnh vào nút → cạnh bóng → mọi cạnh ra của đầu kia.
  shadowOfReal.forEach((r, k) => {
    const s = E0 + k;
    for (let a = 0; a < E0; a++) if (edgeTo[a] === edgeFrom[s]) addMove(a, s, 'straight');
    for (let b = 0; b < E0; b++) if (edgeFrom[b] === edgeTo[s]) addMove(s, b, 'straight');
    void r;
  });
  // Chuyển động rẽ trái bị cấm (rules.bannedTurns): chỉ để xe liều rẽ cấm dùng, không vào dò đường.
  for (const rule of opts.bannedTurns ?? []) {
    if (rule.turn !== 'left' || rule.fromName === '' || rule.toName === '') continue;
    const fn = nfc(rule.fromName);
    const tn = nfc(rule.toName);
    for (let a = 0; a < E0; a++) {
      if (edgeName[a] !== fn) continue;
      const ca = net.edges[a]!.coords;
      for (let b = 0; b < E0; b++) {
        if (edgeName[b] !== tn || edgeTo[a] !== edgeFrom[b]) continue;
        if (turnOf(arrivalBearing(ca), departureBearing(net.edges[b]!.coords)) !== 'left') continue;
        addMove(a, b, 'left');
      }
    }
  }
  const M = moves.length;
  const moveFrom = new Int32Array(M);
  const moveTo = new Int32Array(M);
  const outLists: number[][] = Array.from({ length: E }, () => []);
  const movementIds: string[] = [];
  const moveTurn: Turn[] = [];
  moves.forEach((m, k) => {
    moveFrom[k] = m.from;
    moveTo[k] = m.to;
    outLists[m.from]!.push(k);
    movementIds.push(m.id);
    moveTurn.push(m.turn);
  });
  const movementIndex = new Map(movementIds.map((id, i) => [id, i]));
  const nodeBoundary = Uint8Array.from(net.nodes, (n) => (n.boundary ? 1 : 0));
  const entry: number[] = [];
  const exit: number[] = [];
  for (let e = 0; e < E0; e++) {
    if (nodeBoundary[edgeFrom[e]!] && !nodeBoundary[edgeTo[e]!]) entry.push(e);
    if (nodeBoundary[edgeTo[e]!] && !nodeBoundary[edgeFrom[e]!]) exit.push(e);
  }
  const geom: EdgeGeometry[] = net.edges.map((ed) => geometryOf(origin, ed.coords));
  for (const r of shadowOfReal) geom.push(geometryOf(origin, [...net.edges[r]!.coords].reverse()));
  return {
    source: net, origin, nodeIds, nodeIndex, nodeBoundary,
    edgeIds, edgeIndex, edgeName, edgeFrom, edgeTo, edgeLength, edgeSpeed, edgeLanes, edgeLaneStart, edgeTwoWay,
    edgeShadow, shadowReal, laneCount, laneEdge,
    movementIds, movementIndex, moveFrom, moveTo, moveTurn,
    moveSpeed: movementSpeeds(geom, moveFrom, moveTo), edgeSlow: geom.map((g, e) => edgeBends(g, edgeLength[e]!)),
    outMoves: outLists.map((l) => Int32Array.from(l)),
    entryEdges: Int32Array.from(entry), exitEdges: Int32Array.from(exit), geom,
  };
}
