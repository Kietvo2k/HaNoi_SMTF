import { haversineM, type NetworkData, type Turn } from '@smtf/shared';

// Đồ thị dò đường dạng CSR, dựng một lần từ NetworkData (chỉ số cạnh = vị trí trong net.edges).
// Luật một chiều và cấm rẽ đã được mã hoá bằng chính danh sách cạnh và Movement của M1:
// bộ dò đường chỉ duyệt Movement, không tự kiểm luật lần hai.
export interface RoutingGraph {
  nodeCount: number;
  edgeCount: number;
  edgeId: readonly string[];
  edgeFrom: Int32Array;
  edgeTo: Int32Array;
  lengthM: Float64Array;
  t0: Float64Array;                 // lengthM / (speedKmh / 3,6)
  capacityPcu: Float64Array;        // lanes · lengthM · rhoC
  vMaxMps: number;                  // vận tốc lớn nhất trên đồ thị (m/s), cho heuristic admissible
  nodeLonLat: Float64Array;         // 2 số mỗi nút: [lon, lat]
  nodeOutStart: Int32Array;         // CSR: cạnh xuất phát từ nút n ở [nodeOutStart[n], nodeOutStart[n+1])
  nodeOutEdge: Int32Array;
  succStart: Int32Array;            // CSR: Movement ra khỏi cạnh e ở [succStart[e], succStart[e+1])
  succEdge: Int32Array;
  succTurn: Uint8Array;             // 0 thẳng, 1 phải, 2 trái, 3 quay đầu
  succMove: Int32Array;             // chỉ số Movement trong NetworkData.movements
}

export type TurnPenalties = Readonly<Record<Turn, number>>;
export const DEFAULT_TURN_PENALTIES: TurnPenalties = Object.freeze({ straight: 0, right: 2, left: 5, uturn: 30 });
export const DEFAULT_RHO_C = 0.08; // PCU/(m·làn)

const TURN_CODE: Readonly<Record<Turn, number>> = Object.freeze({ straight: 0, right: 1, left: 2, uturn: 3 });
const TURNS: readonly Turn[] = Object.freeze(['straight', 'right', 'left', 'uturn']);

function fail(msg: string): never {
  throw new Error(`Đồ thị dò đường: ${msg}`);
}

export function turnPenaltiesOf(partial?: Partial<Record<Turn, number>>): TurnPenalties {
  const out: Record<Turn, number> = { ...DEFAULT_TURN_PENALTIES };
  if (partial) for (const t of TURNS) if (partial[t] !== undefined) out[t] = partial[t]!;
  return out;
}

export function buildRoutingGraph(net: NetworkData, opts: { rhoC?: number } = {}): RoutingGraph {
  const rhoC = opts.rhoC ?? DEFAULT_RHO_C;
  if (!(rhoC > 0) || !Number.isFinite(rhoC)) fail(`rhoC phải > 0, nhận ${rhoC}`);
  const nodeCount = net.nodes.length;
  const edgeCount = net.edges.length;
  const nodeIndex = new Map<string, number>();
  const nodeLonLat = new Float64Array(nodeCount * 2);
  net.nodes.forEach((n, i) => {
    if (nodeIndex.has(n.id)) fail(`có id nút trùng: ${n.id}`);
    nodeIndex.set(n.id, i);
    nodeLonLat[i * 2] = n.lon;
    nodeLonLat[i * 2 + 1] = n.lat;
  });
  const edgeId: string[] = [];
  const edgeIndex = new Map<string, number>();
  const edgeFrom = new Int32Array(edgeCount);
  const edgeTo = new Int32Array(edgeCount);
  const lengthM = new Float64Array(edgeCount);
  const t0 = new Float64Array(edgeCount);
  const capacityPcu = new Float64Array(edgeCount);
  const nodeOutStart = new Int32Array(nodeCount + 1);
  const nodeOutEdge = new Int32Array(edgeCount);
  let vMaxMps = 0;
  net.edges.forEach((ed, e) => {
    if (edgeIndex.has(ed.id)) fail(`có id cạnh trùng: ${ed.id}`);
    edgeIndex.set(ed.id, e);
    edgeId.push(ed.id);
    const f = nodeIndex.get(ed.from);
    const t = nodeIndex.get(ed.to);
    if (f === undefined || t === undefined) fail(`cạnh ${ed.id} trỏ tới nút không có`);
    if (!(ed.speedKmh > 0) || !Number.isFinite(ed.speedKmh)) fail(`cạnh ${ed.id} có tốc độ không hợp lệ: ${ed.speedKmh}`);
    if (!(ed.lengthM >= 0) || !Number.isFinite(ed.lengthM)) fail(`cạnh ${ed.id} có chiều dài không hợp lệ: ${ed.lengthM}`);
    if (!(ed.lanes >= 1) || !Number.isInteger(ed.lanes)) fail(`cạnh ${ed.id} có số làn không hợp lệ: ${ed.lanes}`);
    const chord = haversineM([nodeLonLat[f * 2]!, nodeLonLat[f * 2 + 1]!], [nodeLonLat[t * 2]!, nodeLonLat[t * 2 + 1]!]);
    if (ed.lengthM < chord * (1 - 1e-6)) {
      fail(`cạnh ${ed.id} dài ${ed.lengthM} m ngắn hơn dây cung ${chord} m (heuristic sẽ không admissible)`);
    }
    const speed = ed.speedKmh / 3.6;
    edgeFrom[e] = f;
    edgeTo[e] = t;
    nodeOutStart[f + 1] = nodeOutStart[f + 1]! + 1;
    lengthM[e] = ed.lengthM;
    t0[e] = ed.lengthM / speed;
    capacityPcu[e] = ed.lanes * ed.lengthM * rhoC;
    if (speed > vMaxMps) vMaxMps = speed;
  });
  if (edgeCount > 0 && !(vMaxMps > 0)) fail('không có cạnh nào');
  for (let n = 0; n < nodeCount; n++) nodeOutStart[n + 1] = nodeOutStart[n + 1]! + nodeOutStart[n]!;
  const nodeCursor = nodeOutStart.slice(0, nodeCount);
  for (let e = 0; e < edgeCount; e++) {
    const f = edgeFrom[e]!;
    nodeOutEdge[nodeCursor[f]!] = e;
    nodeCursor[f] = nodeCursor[f]! + 1;
  }

  const M = net.movements.length;
  const succStart = new Int32Array(edgeCount + 1);
  const succEdge = new Int32Array(M);
  const succTurn = new Uint8Array(M);
  const succMove = new Int32Array(M);
  const counts = new Int32Array(edgeCount);
  const resolved: Array<{ from: number; to: number; turn: number; move: number }> = [];
  net.movements.forEach((m, k) => {
    const a = edgeIndex.get(m.fromEdge);
    const b = edgeIndex.get(m.toEdge);
    if (a === undefined || b === undefined) fail(`chuyển động ${m.id} trỏ tới cạnh không có`);
    const code = TURN_CODE[m.turn];
    if (code === undefined) fail(`chuyển động ${m.id} có nhãn rẽ lạ: ${String(m.turn)}`);
    resolved.push({ from: a!, to: b!, turn: code!, move: k });
    counts[a!] = counts[a!]! + 1;
  });
  for (let e = 0; e < edgeCount; e++) succStart[e + 1] = succStart[e]! + counts[e]!;
  const cursor = succStart.slice(0, edgeCount);
  for (const r of resolved) {
    const pos = cursor[r.from]!;
    cursor[r.from] = pos + 1;
    succEdge[pos] = r.to;
    succTurn[pos] = r.turn;
    succMove[pos] = r.move;
  }
  return {
    nodeCount, edgeCount, edgeId, edgeFrom, edgeTo, lengthM, t0, capacityPcu, vMaxMps, nodeLonLat,
    nodeOutStart, nodeOutEdge, succStart, succEdge, succTurn, succMove,
  };
}
