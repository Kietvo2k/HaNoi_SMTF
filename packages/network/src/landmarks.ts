import type { BridgeLandmark, IslandLandmark, LandmarksData } from '@smtf/shared';
import type { OsmIndex, OsmWay } from './osm.ts';

const ISLAND_TOWER: Readonly<Record<number, string>> = {
  39168425: 'Đền Ngọc Sơn',
  9566428: 'Tháp Rùa',
};

function wayCoords(index: OsmIndex, way: OsmWay | undefined): Array<[number, number]> | null {
  if (!way || way.nodes.length < 2) return null;
  const out: Array<[number, number]> = [];
  for (const id of way.nodes) {
    const n = index.nodes.get(id);
    if (!n) return null;
    out.push([n.lon, n.lat]);
  }
  return out;
}

function ringCentroid(ring: ReadonlyArray<readonly [number, number]>): [number, number] {
  const n = ring.length > 1 && ring[0]![0] === ring[ring.length - 1]![0] && ring[0]![1] === ring[ring.length - 1]![1]
    ? ring.length - 1
    : ring.length;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += ring[i]![0];
    sy += ring[i]![1];
  }
  return [sx / Math.max(1, n), sy / Math.max(1, n)];
}

export function buildLandmarks(index: OsmIndex, area = 'hoan-kiem'): LandmarksData {
  const ways = new Map(index.ways.map((w) => [w.id, w]));
  const islands: IslandLandmark[] = [];

  for (const id of [39168425, 9566428]) {
    const w = ways.get(id);
    const ring = wayCoords(index, w);
    if (!w || !ring || ring.length < 4) continue;
    const towerName = ISLAND_TOWER[id];
    islands.push({
      id: `island:${id}`,
      name: w.tags?.name ?? `Đảo ${id}`,
      kind: 'island',
      ...(towerName ? { towerName } : {}),
      center: ringCentroid(ring),
      ring,
    });
  }

  const bridges: BridgeLandmark[] = [];
  const theHuc = ways.get(9566542);
  const theHucCoords = wayCoords(index, theHuc);
  if (theHuc && theHucCoords) {
    bridges.push({
      id: 'bridge:9566542',
      name: theHuc.tags?.name ?? 'Cầu Thê Húc',
      kind: 'footbridge',
      lanes: 1,
      startZ: 0.35,
      endZ: 0.35,
      archHeightM: 1.5,
      coords: theHucCoords,
    });
  }

  const toTqk = ways.get(10231816);
  const toTqkCoords = wayCoords(index, toTqk);
  if (toTqk && toTqkCoords) {
    bridges.push({
      id: 'bridge:10231816',
      name: toTqk.tags?.name ?? 'Hướng đi Trần Quang Khải',
      kind: 'ramp',
      lanes: Number.parseInt(toTqk.tags?.lanes ?? '2', 10) || 2,
      startZ: 4.5,
      endZ: 0.08,
      coords: toTqkCoords,
    });
  }

  const rampLead = wayCoords(index, ways.get(947778238));
  const rampBridge = ways.get(37449813);
  const rampBridgeCoords = wayCoords(index, rampBridge);
  if (rampLead && rampBridge && rampBridgeCoords) {
    const merged = [...rampLead, ...rampBridgeCoords.slice(1)];
    bridges.push({
      id: 'bridge:37449813',
      name: rampBridge.tags?.name ?? 'Hướng đi cầu Chương Dương',
      kind: 'ramp',
      lanes: Number.parseInt(rampBridge.tags?.lanes ?? '2', 10) || 2,
      startZ: 0.08,
      endZ: 4.5,
      coords: merged,
    });
  }

  return { version: 1, area, islands, bridges };
}
