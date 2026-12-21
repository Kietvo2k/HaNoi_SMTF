import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Tải dữ liệu thành phố (nhà, đường, nước, cây xanh...) cho cảnh 3D M8 qua Overpass.
// Chia bbox thành lưới 3×2 ô, tải tuần tự có nghỉ; gộp và khử trùng theo (loại, id).
// Tệp thô lớn nên KHÔNG commit (xem .gitignore); chạy lại bằng: pnpm --filter @smtf/network fetch-city
const BBOX: [number, number, number, number] = [105.836, 21.008, 105.882, 21.048];
const COLS = 3;
const ROWS = 2;
const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const PAUSE_MS = 6_000;

type Elem = { type: string; id: number; [k: string]: unknown };

// Lưu ý: `out geom tags` bỏ mất thành viên của relation, nên relation lấy riêng ở nhóm cuối bằng `out geom`.
const GROUPS: Array<{ name: string; body: (b: string) => string; full?: boolean }> = [
  {
    name: 'nhà',
    body: (b) => `way["building"]${b}; way["building:part"]${b}; relation["building"]${b}; relation["building:part"]${b};`,
  },
  {
    name: 'đường',
    body: (b) => `way["highway"]${b}; way["railway"~"^(rail|light_rail|tram|subway)$"]${b}; way["man_made"="bridge"]${b}; relation["man_made"="bridge"]${b};`,
  },
  {
    name: 'nước-xanh-cây',
    body: (b) => `way["natural"="water"]${b}; relation["natural"="water"]${b}; way["water"]${b}; relation["water"]${b};
      way["waterway"="riverbank"]${b}; relation["waterway"="riverbank"]${b}; way["landuse"="reservoir"]${b};
      way["leisure"~"^(park|garden)$"]${b}; relation["leisure"~"^(park|garden)$"]${b};
      way["landuse"~"^(grass|forest|recreation_ground)$"]${b}; relation["landuse"~"^(grass|forest|recreation_ground)$"]${b};
      way["natural"~"^(wood|scrub)$"]${b}; relation["natural"~"^(wood|scrub)$"]${b};
      node["natural"="tree"]${b}; node["highway"="street_lamp"]${b};
      node["name"]["tourism"]${b}; node["name"]["historic"]${b}; way["name"]["tourism"]${b}; way["name"]["historic"]${b};
      node["name"]["amenity"~"^(theatre|place_of_worship|marketplace|post_office)$"]${b}; way["name"]["amenity"~"^(theatre|place_of_worship|marketplace|post_office)$"]${b};
      node["name"]["railway"="station"]${b}; way["name"]["railway"="station"]${b};`,
  },
  {
    name: 'relation',
    full: true,
    body: (b) => `relation["building"]${b}; relation["building:part"]${b}; relation["man_made"="bridge"]${b};
      relation["natural"="water"]${b}; relation["water"]${b}; relation["waterway"="riverbank"]${b};
      relation["leisure"~"^(park|garden)$"]${b}; relation["landuse"~"^(grass|forest|recreation_ground)$"]${b}; relation["natural"~"^(wood|scrub)$"]${b};`,
  },
];

async function query(body: string, full = false): Promise<Elem[]> {
  const q = `[out:json][timeout:240];(${body});out geom${full ? "" : " tags"};`;
  for (let attempt = 1; attempt <= 40; attempt++) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      body: new URLSearchParams({ data: q }),
      headers: { 'user-agent': 'smtf-hanoi-build/0.1 (offline extract)', accept: 'application/json' },
    }).catch(() => null);
    if (res?.ok) {
      const json = (await res.json()) as { elements: Elem[]; remark?: string };
      if (json.remark) throw new Error(`Overpass trả dữ liệu không đầy đủ: ${json.remark}`);
      return json.elements;
    }
    console.log(`  Overpass mã ${res?.status ?? "mất kết nối"}, thử lại lần ${attempt} sau ${Math.min(attempt * 30, 240)}s`);
    await new Promise((r) => setTimeout(r, Math.min(attempt * 30, 240) * 1000));
  }
  throw new Error('Overpass không trả lời sau 40 lần thử');
}

const cacheDir = new URL('../../../data/hoan-kiem/city/.cache/', import.meta.url);
await mkdir(cacheDir, { recursive: true });
const [w, s, e, n] = BBOX;
const merged = new Map<string, Elem>();
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const cell = `(${s + ((n - s) * r) / ROWS},${w + ((e - w) * c) / COLS},${s + ((n - s) * (r + 1)) / ROWS},${w + ((e - w) * (c + 1)) / COLS})`;
    for (const g of GROUPS) {
      const cacheFile = new URL(`${r}-${c}-${GROUPS.indexOf(g)}.json`, cacheDir);
      let els: Elem[];
      try {
        els = JSON.parse(await readFile(cacheFile, 'utf8')) as Elem[];
      } catch {
        els = await query(g.body(cell), g.full);
        await writeFile(cacheFile, JSON.stringify(els));
        await new Promise((res) => setTimeout(res, PAUSE_MS));
      }
      for (const el of els) {
        const key = `${el.type}/${el.id}`;
        if (el.type === "relation" && merged.get(key)?.members && !el.members) continue; // giữ bản relation có thành viên
        merged.set(key, el);
      }
      console.log(`ô ${r},${c} nhóm ${g.name}: ${els.length} phần tử (gộp ${merged.size})`);
    }
  }
}
const out = {
  source: '© OpenStreetMap contributors (ODbL), tải qua Overpass API',
  fetchedAt: new Date().toISOString(),
  bbox: BBOX,
  elements: [...merged.values()].sort((a, b) => (a.type === b.type ? a.id - b.id : a.type < b.type ? -1 : 1)),
};
const dir = new URL('../../../data/hoan-kiem/city/', import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL('osm-city-raw.json', dir), JSON.stringify(out));
console.log(`Đã lưu ${out.elements.length} phần tử vào data/hoan-kiem/city/osm-city-raw.json`);
