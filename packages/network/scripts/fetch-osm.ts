import { readFile, writeFile } from 'node:fs/promises';

const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const area = JSON.parse(await readFile(new URL('area.json', dir), 'utf8')) as { bbox: [number, number, number, number] };
const [w, s, e, n] = area.bbox;
const box = `(${s},${w},${n},${e})`;
const query = `[out:json][timeout:120];
(
  way["highway"]${box};
  way["natural"="water"]${box};
  relation["natural"="water"]${box};
  way["water"]${box};
  relation["water"]${box};
  way["landuse"="reservoir"]${box};
  relation["landuse"="reservoir"]${box};
  node["highway"="traffic_signals"]${box};
  relation["type"="restriction"]${box};
);
(._;>;);
out body;`;

const res = await fetch('https://overpass-api.de/api/interpreter', {
  method: 'POST',
  body: new URLSearchParams({ data: query }),
  headers: { 'user-agent': 'smtf-hanoi-build/0.1 (offline extract)' },
});
if (!res.ok) throw new Error(`Overpass trả mã ${res.status}: ${await res.text()}`);
const json = (await res.json()) as { elements: unknown[]; remark?: string };
if (json.remark) throw new Error(`Overpass trả dữ liệu không đầy đủ: ${json.remark}`);
if (json.elements.length === 0) throw new Error('Overpass trả 0 phần tử, kiểm lại bbox');
const out = {
  source: '© OpenStreetMap contributors (ODbL), tải qua Overpass API',
  fetchedAt: new Date().toISOString(),
  bbox: area.bbox,
  elements: json.elements,
};
await writeFile(new URL('osm-raw.json', dir), JSON.stringify(out));
console.log(`Đã lưu ${json.elements.length} phần tử OSM vào data/hoan-kiem/osm-raw.json`);
