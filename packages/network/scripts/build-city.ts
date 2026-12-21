import { readFile, stat, writeFile } from 'node:fs/promises';
import { buildCity, type RawElement } from '../src/city/build.ts';

// Dựng dữ liệu thành phố 3D (M8) từ OSM thô: nhà, đường, nước, cây xanh, cây, đèn, địa danh.
// Gốc toạ độ = góc tây-nam bbox mạng sim để xe sim khớp. Tất định: cùng đầu vào, cùng byte.
const dir = new URL('../../../data/hoan-kiem/city/', import.meta.url);
const netDir = new URL('../../../data/hoan-kiem/', import.meta.url);
const net = JSON.parse(await readFile(new URL('network.json', netDir), 'utf8')) as { bbox: number[] };
const raw = JSON.parse(await readFile(new URL('osm-city-raw.json', dir), 'utf8')) as {
  fetchedAt: string;
  bbox: [number, number, number, number];
  elements: RawElement[];
};
const city = buildCity(raw.elements, { origin: [net.bbox[0]!, net.bbox[1]!], bbox: raw.bbox, fetchedAt: raw.fetchedAt.slice(0, 10) });
const files: Array<[string, unknown]> = [
  ['buildings.json', city.buildings],
  ['roads.json', city.roads],
  ['water.json', city.water],
  ['green.json', city.green],
  ['trees.json', city.trees],
  ['lamps.json', city.lamps],
  ['meta.json', city.meta],
];
let total = 0;
for (const [name, data] of files) {
  await writeFile(new URL(name, dir), name === 'meta.json' ? `${JSON.stringify(data, null, 2)}\n` : JSON.stringify(data));
  const size = (await stat(new URL(name, dir))).size;
  total += size;
  console.log(`${name}: ${(size / 1e6).toFixed(2)} MB`);
}
console.log(`Tổng ${(total / 1e6).toFixed(2)} MB`);
console.log(JSON.stringify({ counts: city.meta.counts, quality: city.meta.buildingQuality, landmarks: city.meta.landmarks.map((l) => l.id) }));
