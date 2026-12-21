import { readFile, writeFile } from 'node:fs/promises';
import type { Rules } from '@smtf/shared';
import { buildNetwork } from '../src/build.ts';
import { buildLandmarks } from '../src/landmarks.ts';
import { indexOsm, type OsmElement } from '../src/osm.ts';

const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = async <T>(name: string): Promise<T> => JSON.parse(await readFile(new URL(name, dir), 'utf8')) as T;

const raw = await read<{ elements: OsmElement[] }>('osm-raw.json');
const area = await read<{ area: string; bbox: [number, number, number, number] }>('area.json');
const rules = await read<Rules>('rules.json');
const { network, basemap } = buildNetwork(raw.elements, rules, { area: area.area, bbox: area.bbox });
const landmarks = buildLandmarks(indexOsm(raw.elements), area.area);
await writeFile(new URL('network.json', dir), JSON.stringify(network));
await writeFile(new URL('basemap.json', dir), JSON.stringify(basemap));
await writeFile(new URL('landmarks.json', dir), JSON.stringify(landmarks));
const interior = network.nodes.filter((n) => !n.boundary).length;
console.log(
  `Nút trong: ${interior} · nút biên: ${network.nodes.length - interior} · cạnh: ${network.edges.length}`
  + ` · chuyển động: ${network.movements.length} · nút có đèn: ${network.nodes.filter((n) => n.signal).length}`
  + ` · mặt nước: ${basemap.features.length} · đảo: ${landmarks.islands.length} · cầu: ${landmarks.bridges.length}`,
);
