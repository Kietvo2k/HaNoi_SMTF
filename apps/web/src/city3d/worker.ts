/// <reference lib="webworker" />
import { buildBankField } from './bank-field.ts';
import { addBuilding } from './buildings-mesh.ts';
import { GroundRoads } from './bridge-crossings.ts';
import { makeBridgeElevation } from './bridges.ts';
import type { CityBuilding, CityPoly, CityRoad } from './city-types.ts';
import { makeBuildingKeep } from './building-filter.ts';
import { buildDeckGrid } from './deck-height.ts';
import { buildDistanceField, sampleDistanceField } from './distance-field.ts';
import { addFlatPolygon } from './flat-mesh.ts';
import { MeshBuilder } from './mesh-builder.ts';
import type { CityMetaLite, LayerId, WorkerIn, WorkerOut } from './protocol.ts';
import { buildRoadLayers } from './roads-mesh.ts';
import { scatterLamps, scatterTrees } from './scatter.ts';
import { PolyIndex, RoadMask } from './spatial.ts';
import { addStopMarks, stopMarkSpecs, type NetLite } from './stoplines.ts';
import { addLakeKerb } from './lake-kerb.ts';
import { isRiverPoly } from './river.ts';
import { findIsland, makeHeritageHide, towerSites } from './heritage.ts';
import { labelAnchors } from './label-anchors.ts';
import { addInkStand, addIslandTemple, addPenTower, INK_STAND_OFFSET } from './temple-model.ts';

// Dựng hình thành phố ngoài luồng chính: tải JSON, tam giác hoá đường/nước/nhà, rải cây và đèn.
const CHUNK_M = 500;
const ROAD_CHUNK_M = 1600;
const PIER_NEAR_RIVER_M = 200;
const post = (m: WorkerOut, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(m, transfer);
const progress = (p: number, label: string): void => post({ t: 'progress', p, label });

function send(layer: LayerId, chunk: string, mb: MeshBuilder): void {
  if (mb.triangles === 0) return;
  const m: WorkerOut = {
    t: 'mesh', layer, chunk, pos: Float32Array.from(mb.pos), nrm: Float32Array.from(mb.nrm), idx: Uint32Array.from(mb.idx),
    ...(mb.withBuildingAttrs
      ? { col: Float32Array.from(mb.col), uv: Float32Array.from(mb.uv), win: Float32Array.from(mb.win) }
      : mb.withUv ? { uv: Float32Array.from(mb.uv) } : {}),
  };
  const tr: Transferable[] = [m.pos.buffer, m.nrm.buffer, m.idx.buffer];
  if (m.col) tr.push(m.col.buffer, m.uv!.buffer, m.win!.buffer);
  else if (m.uv) tr.push(m.uv.buffer);
  post(m, tr);
}

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Không tải được ${url}: ${res.status}`);
  return (await res.json()) as T;
}

const chunkKey = (x: number, y: number, size: number): string => `${Math.floor(x / size)},${Math.floor(y / size)}`;

async function run(msg: WorkerIn): Promise<void> {
  const t0 = performance.now();
  const u = msg.urls;
  progress(0.02, 'Tải dữ liệu thành phố');
  const [meta, roads, water, green, trees, lamps, net, buildings] = await Promise.all([
    json<CityMetaLite>(u.meta), json<CityRoad[]>(u.roads), json<CityPoly[]>(u.water), json<CityPoly[]>(u.green),
    json<number[]>(u.trees), json<number[]>(u.lamps), json<NetLite>(u.network), json<CityBuilding[]>(u.buildings),
  ]);
  post({ t: 'meta', meta });
  const [bx0, by0, bx1, by1] = meta.boundsM;
  progress(0.25, 'Dựng nước và công viên');

  const lake = new MeshBuilder(false, true);
  const river = new MeshBuilder(false, true);
  const grass = new MeshBuilder();
  const riverPolys: number[][][] = [];
  for (const w of water) {
    const isRiver = isRiverPoly(w);
    if (isRiver) riverPolys.push(w.p);
    addFlatPolygon(isRiver ? river : lake, w.p, 0.05, 32);
  }
  for (const g of green) addFlatPolygon(grass, g.p, 0.02);
  send('lake', 'all', lake);
  const kerb = new MeshBuilder();
  addLakeKerb(kerb, water);
  send('pier', 'kerb', kerb);
  send('river', 'all', river);
  send('green', 'all', grass);

  const waterIdx = new PolyIndex(water.map((w) => w.p));
  const df = buildDistanceField(new PolyIndex(riverPolys), { x0: bx0, y0: by0, x1: bx1, y1: by1, cell: 20, unit: 4 });
  post({ t: 'df', nx: df.nx, ny: df.ny, data: df.data, box: [bx0, by0, bx1, by1] });
  const bank = buildBankField(water, { x0: bx0, y0: by0, x1: bx1, y1: by1 }, 8);
  post({ t: 'bank', nx: bank.nx, ny: bank.ny, data: bank.data, box: [bx0, by0, bx1, by1] }, [bank.data.buffer as ArrayBuffer]);
  const pierOk = (x: number, n: number): boolean => waterIdx.has(x, n) || sampleDistanceField(df, x, n) <= PIER_NEAR_RIVER_M;

  progress(0.35, 'Dựng mặt đường và cầu');
  const groundRoads = new GroundRoads(roads);
  const elev = makeBridgeElevation(roads, groundRoads);
  const under = (x: number, n: number, pad: number): boolean => groundRoads.covers(x, n, pad);
  const ngocSon = meta.landmarks.find((l) => l.id === 'den-ngoc-son');
  const island = ngocSon ? findIsland(water, [ngocSon.x, ngocSon.y]) : null;
  post({ t: 'anchors', anchors: labelAnchors({ landmarks: meta.landmarks, buildings, roads, island, elev }) });
  const byChunk = new Map<string, CityRoad[]>();
  for (const r of roads) {
    const m = (r.p.length >> 2) << 1;
    const key = chunkKey(r.p[m]!, r.p[m + 1]!, ROAD_CHUNK_M);
    const list = byChunk.get(key);
    if (list) list.push(r);
    else byChunk.set(key, [r]);
  }
  const marks = stopMarkSpecs(net);
  const marksBy = new Map<string, typeof marks>();
  for (const m of marks) {
    const key = chunkKey(m.a[0], m.a[1], ROAD_CHUNK_M);
    const list = marksBy.get(key);
    if (list) list.push(m);
    else marksBy.set(key, [m]);
  }
  for (const key of [...new Set([...byChunk.keys(), ...marksBy.keys()])].sort()) {
    const layers = buildRoadLayers(byChunk.get(key) ?? [], { pierOk, under, detail: msg.detail, elev });
    const mk = layers.get('marking') ?? new MeshBuilder();
    addStopMarks(mk, marksBy.get(key) ?? []);
    layers.set('marking', mk);
    for (const [id, mb] of layers) send(id, `r:${key}`, mb);
  }

  // Chỉ cầu có xe mô phỏng chạy mới nâng xe; xe chui dưới cầu khác phải ở lại mặt đường.
  const simWays = new Set(net.edges.map((e) => Number(e.id.split(':')[0])));
  const deck = buildDeckGrid(roads.filter((r) => simWays.has(r.i)), elev, { x0: bx0, y0: by0, x1: bx1, y1: by1 }, 4);
  post({ t: 'deck', x0: deck.x0, y0: deck.y0, cell: deck.cell, nx: deck.nx, ny: deck.ny, data: deck.data }, [deck.data.buffer as ArrayBuffer]);

  progress(0.5, 'Dựng nhà');
  const chunks = new Map<string, CityBuilding[]>();
  const keep = makeBuildingKeep(roads, waterIdx, { x0: bx0, y0: by0, x1: bx1, y1: by1 });
  const hide = island ? makeHeritageHide(buildings, island) : () => false;
  for (const b of buildings) {
    if (!keep(b) || hide(b)) continue;
    const o = b.p[0]!;
    const key = chunkKey(o[0]!, o[1]!, CHUNK_M);
    const list = chunks.get(key);
    if (list) list.push(b);
    else chunks.set(key, [b]);
  }
  const keys = [...chunks.keys()].sort();
  let done = 0;
  for (const key of keys) {
    const mb = new MeshBuilder(true);
    for (const b of chunks.get(key)!) addBuilding(mb, b, msg.detail);
    send('building', key, mb);
    progress(0.5 + (0.4 * ++done) / keys.length, 'Dựng nhà');
  }
  if (island) {
    // Cụm Ngọc Sơn dựng tay thay cho các khối OSM đã ẩn (xem heritage.ts).
    const mb = new MeshBuilder(true);
    addIslandTemple(mb, island);
    const pen = towerSites(buildings).pen;
    if (pen) {
      addPenTower(mb, pen);
      addInkStand(mb, [pen[0] + INK_STAND_OFFSET[0], pen[1] + INK_STAND_OFFSET[1]]);
    }
    send('building', 'ngoc-son', mb);
  }

  progress(0.92, 'Rải cây và cột đèn');
  const mask = new RoadMask(bx0, by0, bx1, by1);
  for (const r of roads) if (r.b === 0 && r.k !== 'rail' && r.k !== 'crossing') mask.stamp(r.p, Math.max(1, r.w / 2) + 0.2);
  const input = {
    roads, buildings: new PolyIndex(buildings.map((b) => [b.p[0]!])), water: waterIdx, roadMask: mask,
    green, waterPolys: water, osmTrees: trees, osmLamps: lamps, density: msg.treeDensity, bush: { df, maxDist: 420 },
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
