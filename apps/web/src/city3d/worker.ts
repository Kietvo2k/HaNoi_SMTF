/// <reference lib="webworker" />
import { addBuilding } from './buildings-mesh.ts';
import type { CityBuilding, CityPoly, CityRoad } from './city-types.ts';
import { addFlatPolygon } from './flat-mesh.ts';
import { MeshBuilder } from './mesh-builder.ts';
import type { CityMetaLite, LayerId, WorkerIn, WorkerOut } from './protocol.ts';
import { buildRoadLayers } from './roads-mesh.ts';
import { scatterLamps, scatterTrees } from './scatter.ts';
import { PolyIndex, RoadMask } from './spatial.ts';
import { buildStopLines, type NetLite } from './stoplines.ts';

// Dựng hình thành phố ngoài luồng chính: tải JSON, tam giác hoá đường/nước/nhà, rải cây và đèn.
const CHUNK_M = 500;
const RIVER_MIN_AREA_M2 = 1_500_000;
const post = (m: WorkerOut, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(m, transfer);
const progress = (p: number, label: string): void => post({ t: 'progress', p, label });

function send(layer: LayerId, chunk: string, mb: MeshBuilder): void {
  if (mb.triangles === 0) return;
  const m: WorkerOut = {
    t: 'mesh', layer, chunk, pos: Float32Array.from(mb.pos), nrm: Float32Array.from(mb.nrm), idx: Uint32Array.from(mb.idx),
    ...(mb.withBuildingAttrs ? { col: Float32Array.from(mb.col), uv: Float32Array.from(mb.uv), win: Float32Array.from(mb.win) } : {}),
  };
  const tr: Transferable[] = [m.pos.buffer, m.nrm.buffer, m.idx.buffer];
  if (m.col) tr.push(m.col.buffer, m.uv!.buffer, m.win!.buffer);
  post(m, tr);
}

const ringArea = (r: readonly number[]): number => {
  let s = 0;
  const n = r.length / 2;
  for (let i = 0; i < n; i++) s += r[i * 2]! * r[((i + 1) % n) * 2 + 1]! - r[((i + 1) % n) * 2]! * r[i * 2 + 1]!;
  return Math.abs(s) / 2;
};

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Không tải được ${url}: ${res.status}`);
  return (await res.json()) as T;
}

async function run(msg: WorkerIn): Promise<void> {
  const t0 = performance.now();
  const u = msg.urls;
  progress(0.02, 'Tải dữ liệu thành phố');
  const [meta, roads, water, green, trees, lamps, net, buildings] = await Promise.all([
    json<CityMetaLite>(u.meta), json<CityRoad[]>(u.roads), json<CityPoly[]>(u.water), json<CityPoly[]>(u.green),
    json<number[]>(u.trees), json<number[]>(u.lamps), json<NetLite>(u.network), json<CityBuilding[]>(u.buildings),
  ]);
  post({ t: 'meta', meta });
  progress(0.3, 'Dựng nước và công viên');

  const lake = new MeshBuilder();
  const river = new MeshBuilder();
  const grass = new MeshBuilder();
  for (const w of water) addFlatPolygon(w.k === 'river' || ringArea(w.p[0]!) > RIVER_MIN_AREA_M2 ? river : lake, w.p, 0.05);
  for (const g of green) addFlatPolygon(grass, g.p, 0.02);
  send('lake', 'all', lake);
  send('river', 'all', river);
  send('green', 'all', grass);

  progress(0.4, 'Dựng mặt đường và cầu');
  const layers = buildRoadLayers(roads);
  const stops = buildStopLines(net);
  const marking = layers.get('marking') ?? new MeshBuilder();
  const base = marking.vertexCount;
  for (let i = 0; i < stops.vertexCount; i++) marking.vertex(stops.pos[i * 3]!, stops.pos[i * 3 + 1]!, stops.pos[i * 3 + 2]!, 0, 1, 0);
  for (const i of stops.idx) marking.idx.push(base + i);
  layers.set('marking', marking);
  for (const [id, mb] of layers) send(id, 'all', mb);

  progress(0.55, 'Dựng nhà');
  const chunks = new Map<string, CityBuilding[]>();
  for (const b of buildings) {
    const o = b.p[0]!;
    const key = `${Math.floor(o[0]! / CHUNK_M)},${Math.floor(o[1]! / CHUNK_M)}`;
    const list = chunks.get(key);
    if (list) list.push(b);
    else chunks.set(key, [b]);
  }
  const keys = [...chunks.keys()].sort();
  let done = 0;
  for (const key of keys) {
    const mb = new MeshBuilder(true);
    for (const b of chunks.get(key)!) addBuilding(mb, b);
    send('building', key, mb);
    progress(0.55 + (0.35 * ++done) / keys.length, 'Dựng nhà');
  }

  progress(0.92, 'Rải cây và cột đèn');
  const [bx0, by0, bx1, by1] = meta.boundsM;
  const mask = new RoadMask(bx0, by0, bx1, by1);
  for (const r of roads) if (r.b === 0 && r.k !== 'rail' && r.k !== 'crossing') mask.stamp(r.p, Math.max(1, r.w / 2) + 0.2);
  const input = {
    roads, buildings: new PolyIndex(buildings.map((b) => [b.p[0]!])), water: new PolyIndex(water.map((w) => w.p)), roadMask: mask,
    green, waterPolys: water, osmTrees: trees, osmLamps: lamps, density: msg.treeDensity,
  };
  const tp = scatterTrees(input);
  const lp = scatterLamps(input);
  post({ t: 'trees', pts: tp }, [tp.buffer]);
  post({ t: 'lamps', pts: lp }, [lp.buffer]);
  post({ t: 'done', ms: performance.now() - t0 });
}

self.onmessage = (e: MessageEvent<WorkerIn>) => {
  run(e.data).catch((err: unknown) => post({ t: 'error', message: err instanceof Error ? err.message : String(err) }));
};
