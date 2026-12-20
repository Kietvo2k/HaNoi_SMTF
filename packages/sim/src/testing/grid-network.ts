import {
  M_PER_DEG_LAT, bearingDeg, haversineM, turnOf,
  type Movement, type NetEdge, type NetNode, type NetworkData, type Phase,
} from '@smtf/shared';

// Mạng lưới ô vuông tổng hợp, xác định, cùng định dạng NetworkData của M1.
// Dùng cho test và golden hash: không phụ thuộc dữ liệu OSM.
export interface GridOptions { cols: number; rows: number; blockM: number; lanes: number; speedKmh: number; signals: boolean }

const LON0 = 105.85;
const LAT0 = 21.03;

export function makeGridNetwork(o: GridOptions): NetworkData {
  for (const k of ['cols', 'rows', 'lanes'] as const) {
    if (!Number.isInteger(o[k]) || o[k] < 1) throw new Error(`Lưới: ${k} phải nguyên ≥ 1`);
  }
  if (!(o.blockM > 0) || !(o.speedKmh > 0)) throw new Error('Lưới: blockM và speedKmh phải > 0');
  const dLat = o.blockM / M_PER_DEG_LAT;
  const dLon = o.blockM / (M_PER_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180));
  const nodes: NetNode[] = [];
  const byId = new Map<string, NetNode>();
  let osm = 1;
  const addNode = (id: string, i: number, j: number, boundary: boolean): void => {
    const n: NetNode = { id, osmId: osm++, lon: LON0 + i * dLon, lat: LAT0 + j * dLat, signal: o.signals && !boundary, boundary };
    nodes.push(n);
    byId.set(id, n);
  };
  const g = (i: number, j: number): string => `g${i}_${j}`;
  for (let j = 0; j < o.rows; j++) for (let i = 0; i < o.cols; i++) addNode(g(i, j), i, j, false);
  const stubs: Array<[string, string, string]> = []; // [nút biên, nút trong, tên phố]
  for (let i = 0; i < o.cols; i++) {
    addNode(`bS${i}`, i, -1, true);
    stubs.push([`bS${i}`, g(i, 0), `Phố Dọc ${i}`]);
    addNode(`bN${i}`, i, o.rows, true);
    stubs.push([`bN${i}`, g(i, o.rows - 1), `Phố Dọc ${i}`]);
  }
  for (let j = 0; j < o.rows; j++) {
    addNode(`bW${j}`, -1, j, true);
    stubs.push([`bW${j}`, g(0, j), `Phố Ngang ${j}`]);
    addNode(`bE${j}`, o.cols, j, true);
    stubs.push([`bE${j}`, g(o.cols - 1, j), `Phố Ngang ${j}`]);
  }

  const edges: NetEdge[] = [];
  let way = 1;
  const link = (a: string, b: string, name: string): void => {
    const na = byId.get(a)!;
    const nb = byId.get(b)!;
    const lengthM = haversineM([na.lon, na.lat], [nb.lon, nb.lat]);
    const base = { osmWayId: way++, name, highway: 'secondary', lanes: o.lanes, speedKmh: o.speedKmh, lengthM };
    edges.push({ ...base, id: `${a}~${b}`, from: a, to: b, coords: [[na.lon, na.lat], [nb.lon, nb.lat]] });
    edges.push({ ...base, id: `${b}~${a}`, from: b, to: a, coords: [[nb.lon, nb.lat], [na.lon, na.lat]] });
  };
  for (let j = 0; j < o.rows; j++) for (let i = 0; i + 1 < o.cols; i++) link(g(i, j), g(i + 1, j), `Phố Ngang ${j}`);
  for (let i = 0; i < o.cols; i++) for (let j = 0; j + 1 < o.rows; j++) link(g(i, j), g(i, j + 1), `Phố Dọc ${i}`);
  for (const [b, n, name] of stubs) link(b, n, name);

  const bearing = (e: NetEdge): number => bearingDeg(e.coords[0]!, e.coords[1]!);
  const movements: Movement[] = [];
  const phases: Phase[] = [];
  for (const n of nodes) {
    if (n.boundary) continue;
    const ins = edges.filter((e) => e.to === n.id);
    const outs = edges.filter((e) => e.from === n.id);
    const a: string[] = [];
    const b: string[] = [];
    for (const inE of ins) {
      for (const outE of outs) {
        if (outE.to === inE.from) continue; // không quay đầu
        const m: Movement = { id: `${inE.id}>${outE.id}`, node: n.id, fromEdge: inE.id, toEdge: outE.id, turn: turnOf(bearing(inE), bearing(outE)) };
        movements.push(m);
        // Pha A: hướng vào Bắc–Nam; pha B: hướng vào Đông–Tây.
        (Math.abs(Math.sin((bearing(inE) * Math.PI) / 180)) < 0.5 ? a : b).push(m.id);
      }
    }
    if (o.signals) {
      phases.push({ id: `${n.id}:A`, node: n.id, movements: a });
      phases.push({ id: `${n.id}:B`, node: n.id, movements: b });
    }
  }
  return {
    version: 1, area: `luoi-${o.cols}x${o.rows}`,
    bbox: [LON0, LAT0, LON0 + (o.cols - 1) * dLon, LAT0 + (o.rows - 1) * dLat],
    nodes, edges, movements, phases,
  };
}
