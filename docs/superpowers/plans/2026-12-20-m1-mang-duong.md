# M1 Mạng đường — Kế hoạch thực hiện

> **Cho agent thực hiện:** BẮT BUỘC dùng skill `superpowers:subagent-driven-development` (khuyên dùng) hoặc `superpowers:executing-plans` để làm từng task. Các bước dùng checkbox (`- [ ]`) để theo dõi.

**Mục tiêu:** từ OpenStreetMap khu Hồ Gươm, dựng một đồ thị làn đã được kiểm (nút giao, cạnh có hướng, chuyển động rẽ, pha đèn mặc định, luật), rồi hiện đồ thị đó trên MapLibre.

**Kiến trúc:**
- Gói `@smtf/network` gồm các hàm thuần, mỗi tệp một bước: OSM → đồ thị thô → lõi liên thông → đèn → chuyển động → pha → kiểm hợp lệ.
- Script Node chạy một lần: tải OSM về `data/hoan-kiem/osm-raw.json`, rồi dựng `network.json` và `basemap.json`. Cả ba tệp đều commit.
- Mạng hỏng thì build ném lỗi, không ghi tệp.
- Web chỉ đọc JSON đã kiểm.

**Công nghệ:** TypeScript ~6.0.3, Vitest ^5, Node 24 chạy `.ts` trực tiếp, MapLibre GL ^5.23.

**Điều kiện:** M0 đã gộp, `pnpm check` xanh. Spec: [../specs/2026-12-20-hanoi-smtf-design.md](../specs/2026-12-20-hanoi-smtf-design.md), mục 2, 4, 9 (M1), 10.

## Ràng buộc chung

- Mọi ràng buộc của M0 vẫn giữ: TypeScript `~6.0.3`, tệp dưới 300 dòng, import ghi đuôi `.ts`, tiếng Việt có dấu, UTF-8 và LF, chỉ commit khi `pnpm check` xanh.
- `packages/network/src` không import `node:*`. Chỉ `packages/network/scripts` được đọc ghi tệp, vì web import `src`.
- **Vùng dựng:** bbox `[105.8455, 21.0235, 105.8590, 21.0345]` (minLon, minLat, maxLon, maxLat), lưu ở `data/hoan-kiem/area.json`.
- **Dữ liệu OSM:** ghi nguồn "© OpenStreetMap contributors (ODbL)" trong tệp dữ liệu và trên bản đồ.
- **Xác định:** cùng `osm-raw.json` thì `network.json` giống hệt từng byte, vì mọi danh sách đều sắp theo id.
- **Giới hạn đã biết, chấp nhận ở M1:**
  - đường đôi có giải phân cách tạo nhiều nút sát nhau ở một ngã tư, nên một ngã tư có thể có nhiều nút có đèn;
  - restriction OSM có `via` là way bị bỏ qua.
  - Cả hai ghi vào `PLAN.md` để M2 quyết định.

---

### Task 1: Kiểu dữ liệu mạng và hàm hình học trong `@smtf/shared`

**Tệp:**
- Tạo: `packages/shared/src/geo.ts`, `packages/shared/src/network-types.ts`
- Sửa: `packages/shared/src/index.ts`
- Test: `packages/shared/src/geo.test.ts`

**Giao diện:**
- Dùng: không có.
- Tạo ra (export qua `@smtf/shared`):
  - `type LonLat = readonly [number, number]`
  - `haversineM(a: LonLat, b: LonLat): number`, trả mét
  - `bearingDeg(a: LonLat, b: LonLat): number`, trong khoảng [0, 360), 0 là hướng Bắc, tăng theo chiều kim đồng hồ
  - `type Turn = 'left' | 'straight' | 'right' | 'uturn'`
  - `turnOf(inBearing: number, outBearing: number): Turn`
  - các kiểu `NetNode`, `NetEdge`, `Movement`, `Phase`, `NetworkData`, `BannedTurnRule`, `Rules`, `WaterFeature`, `Basemap`, định nghĩa ở bước 3.

- [ ] **Bước 1: Viết test hỏng**

`packages/shared/src/geo.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { bearingDeg, haversineM, turnOf } from './geo.ts';

describe('haversineM', () => {
  it('1 độ vĩ ≈ 111,2 km', () => {
    expect(haversineM([105.85, 21], [105.85, 22])).toBeCloseTo(111_195, -1);
  });
  it('hai điểm trùng nhau thì 0', () => {
    expect(haversineM([105.85, 21.03], [105.85, 21.03])).toBe(0);
  });
});

describe('bearingDeg', () => {
  it('Bắc 0, Đông 90, Nam 180, Tây 270', () => {
    expect(bearingDeg([105.85, 21.03], [105.85, 21.04])).toBeCloseTo(0, 5);
    expect(bearingDeg([105.85, 21.03], [105.86, 21.03])).toBeCloseTo(90, 1);
    expect(bearingDeg([105.85, 21.03], [105.85, 21.02])).toBeCloseTo(180, 5);
    expect(bearingDeg([105.85, 21.03], [105.84, 21.03])).toBeCloseTo(270, 1);
  });
});

describe('turnOf', () => {
  it('phân loại theo góc lệch, dương là rẽ phải', () => {
    expect(turnOf(0, 0)).toBe('straight');
    expect(turnOf(0, 30)).toBe('straight');
    expect(turnOf(0, 90)).toBe('right');
    expect(turnOf(0, 270)).toBe('left');
    expect(turnOf(90, 0)).toBe('left');
    expect(turnOf(350, 10)).toBe('straight');
    expect(turnOf(0, 180)).toBe('uturn');
    expect(turnOf(0, 160)).toBe('uturn');
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/shared/src/geo.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./geo.ts`.

- [ ] **Bước 3: Viết mã**

`packages/shared/src/geo.ts`:
```ts
export type LonLat = readonly [number, number];
export type Turn = 'left' | 'straight' | 'right' | 'uturn';

const EARTH_RADIUS_M = 6_371_008.8;
const rad = (deg: number): number => (deg * Math.PI) / 180;

export function haversineM(a: LonLat, b: LonLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDeg(a: LonLat, b: LonLat): number {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1]))
    - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Góc lệch d trong [-180, 180): |d| ≤ 35 đi thẳng, |d| > 150 quay đầu, d > 0 rẽ phải.
export function turnOf(inBearing: number, outBearing: number): Turn {
  const d = ((outBearing - inBearing + 540) % 360) - 180;
  if (Math.abs(d) > 150) return 'uturn';
  if (Math.abs(d) <= 35) return 'straight';
  return d > 0 ? 'right' : 'left';
}
```

`packages/shared/src/network-types.ts`:
```ts
import type { Turn } from './geo.ts';

export interface NetNode {
  id: string;          // `n${osmId}`
  osmId: number;
  lon: number;
  lat: number;
  signal: boolean;     // nút có đèn tín hiệu
  boundary: boolean;   // nằm ngoài bbox: cửa vào/ra của khu
}

export interface NetEdge {
  id: string;          // `${osmWayId}:${chỉ số đoạn}:${'f' | 'b'}`
  from: string;
  to: string;
  osmWayId: number;
  name: string;
  highway: string;
  lanes: number;       // số làn theo hướng của cạnh
  speedKmh: number;
  lengthM: number;
  coords: Array<[number, number]>; // theo hướng đi
}

export interface Movement {
  id: string;          // `${fromEdge}>${toEdge}`
  node: string;
  fromEdge: string;
  toEdge: string;
  turn: Turn;          // 'uturn' chỉ xuất hiện khi cạnh vào không còn lối nào khác
}

export interface Phase {
  id: string;          // `${node}:A` hoặc `${node}:B`
  node: string;
  movements: string[];
}

export interface NetworkData {
  version: 1;
  area: string;
  bbox: [number, number, number, number];
  nodes: NetNode[];
  edges: NetEdge[];
  movements: Movement[];
  phases: Phase[];
}

export interface BannedTurnRule {
  fromName: string;
  toName: string;
  turn: 'left' | 'straight' | 'right';
}

export interface Rules {
  area: string;
  pedestrianWeekend: string[]; // tên phố đóng cho xe tối thứ Sáu đến Chủ nhật
  bannedTurns: BannedTurnRule[];
  truckBanPeak: boolean;
}

export interface WaterFeature {
  type: 'Feature';
  properties: { kind: 'water'; name: string };
  geometry: { type: 'Polygon'; coordinates: Array<Array<[number, number]>> };
}

export interface Basemap {
  type: 'FeatureCollection';
  features: WaterFeature[];
}
```

Sửa `packages/shared/src/index.ts`:
```ts
export { PCU, toPcu, type VehicleClass } from './pcu.ts';
export { bearingDeg, haversineM, turnOf, type LonLat, type Turn } from './geo.ts';
export type {
  BannedTurnRule, Basemap, Movement, NetEdge, NetNode, NetworkData, Phase, Rules, WaterFeature,
} from './network-types.ts';
```

- [ ] **Bước 4: Chạy test**

Chạy: `pnpm vitest run packages/shared && pnpm typecheck`
Mong đợi: mọi test PASS, typecheck sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/shared
git commit -m "M1: hàm hình học và kiểu dữ liệu mạng đường"
```

---

### Task 2: Gói `@smtf/network`: đọc OSM và thuộc tính đường

**Tệp:**
- Tạo: `packages/network/package.json`, `packages/network/tsconfig.json`, `packages/network/src/osm.ts`, `packages/network/src/way-attrs.ts`, `packages/network/src/index.ts`
- Test: `packages/network/src/way-attrs.test.ts`

**Giao diện:**
- Dùng: không có.
- Tạo ra:
  - kiểu `OsmNode`, `OsmWay`, `OsmRelation`, `OsmElement`, `OsmIndex`
  - `indexOsm(elements: readonly OsmElement[]): OsmIndex`
  - `isDrivable(way: OsmWay): boolean`
  - `directions(tags): { forward: boolean; backward: boolean }`
  - `lanesFor(tags, dir: 'forward' | 'backward'): number`
  - `speedKmh(tags): number`

- [ ] **Bước 1: Tạo package**

`packages/network/package.json`:
```json
{
  "name": "@smtf/network",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "typecheck": "tsc -p tsconfig.json",
    "fetch-osm": "node scripts/fetch-osm.ts",
    "build-network": "node scripts/build-network.ts"
  },
  "dependencies": { "@smtf/shared": "workspace:*" }
}
```

`packages/network/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "scripts"]
}
```

Chạy: `pnpm install`

Nếu ở M0 đã phải chuyển sang `tsx` (xem `AGENTS.md`), thay `node` bằng `tsx` trong hai script trên.

- [ ] **Bước 2: Viết test hỏng**

`packages/network/src/way-attrs.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { isDrivable, type OsmWay } from './osm.ts';
import { directions, lanesFor, speedKmh } from './way-attrs.ts';

const way = (tags: Record<string, string>): OsmWay => ({ type: 'way', id: 1, nodes: [1, 2], tags });

describe('isDrivable', () => {
  it('nhận đường cho xe, loại đường đi bộ và đường cấm', () => {
    expect(isDrivable(way({ highway: 'primary' }))).toBe(true);
    expect(isDrivable(way({ highway: 'residential' }))).toBe(true);
    expect(isDrivable(way({ highway: 'footway' }))).toBe(false);
    expect(isDrivable(way({ highway: 'pedestrian' }))).toBe(false);
    expect(isDrivable(way({ highway: 'service' }))).toBe(false);
    expect(isDrivable(way({ highway: 'tertiary', access: 'no' }))).toBe(false);
    expect(isDrivable(way({ highway: 'tertiary', motor_vehicle: 'no' }))).toBe(false);
    expect(isDrivable({ type: 'way', id: 2, nodes: [1, 2] })).toBe(false);
  });
});

describe('directions', () => {
  it('hai chiều mặc định, một chiều theo oneway/vòng xuyến', () => {
    expect(directions({ highway: 'tertiary' })).toEqual({ forward: true, backward: true });
    expect(directions({ oneway: 'yes' })).toEqual({ forward: true, backward: false });
    expect(directions({ oneway: '-1' })).toEqual({ forward: false, backward: true });
    expect(directions({ junction: 'roundabout' })).toEqual({ forward: true, backward: false });
  });
});

describe('lanesFor', () => {
  it('ưu tiên lanes:forward, rồi chia đôi lanes, rồi mặc định theo cấp đường', () => {
    expect(lanesFor({ 'lanes:forward': '3', lanes: '4' }, 'forward')).toBe(3);
    expect(lanesFor({ lanes: '4' }, 'backward')).toBe(2);
    expect(lanesFor({ lanes: '3', oneway: 'yes' }, 'forward')).toBe(3);
    expect(lanesFor({ highway: 'primary' }, 'forward')).toBe(2);
    expect(lanesFor({ highway: 'residential' }, 'forward')).toBe(1);
    expect(lanesFor({ lanes: 'abc', highway: 'tertiary' }, 'forward')).toBe(1);
  });
});

describe('speedKmh', () => {
  it('dùng maxspeed nếu là số, nếu không theo cấp đường', () => {
    expect(speedKmh({ maxspeed: '50' })).toBe(50);
    expect(speedKmh({ highway: 'primary' })).toBe(40);
    expect(speedKmh({ highway: 'primary_link' })).toBe(40);
    expect(speedKmh({ highway: 'residential' })).toBe(25);
    expect(speedKmh({ highway: 'tertiary', maxspeed: 'walk' })).toBe(30);
  });
});
```

- [ ] **Bước 3: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/network`
Mong đợi: FAIL, báo không tìm thấy `./osm.ts`.

- [ ] **Bước 4: Viết mã**

`packages/network/src/osm.ts`:
```ts
export type Tags = Readonly<Record<string, string>>;
export interface OsmNode { type: 'node'; id: number; lat: number; lon: number; tags?: Tags }
export interface OsmWay { type: 'way'; id: number; nodes: number[]; tags?: Tags }
export interface OsmMember { type: 'node' | 'way' | 'relation'; ref: number; role: string }
export interface OsmRelation { type: 'relation'; id: number; members: OsmMember[]; tags?: Tags }
export type OsmElement = OsmNode | OsmWay | OsmRelation;
export interface OsmIndex { nodes: Map<number, OsmNode>; ways: OsmWay[]; relations: OsmRelation[] }

export const DRIVABLE: ReadonlySet<string> = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
]);

export function indexOsm(elements: readonly OsmElement[]): OsmIndex {
  const nodes = new Map<number, OsmNode>();
  const ways: OsmWay[] = [];
  const relations: OsmRelation[] = [];
  for (const el of elements) {
    if (el.type === 'node') nodes.set(el.id, el);
    else if (el.type === 'way') ways.push(el);
    else relations.push(el);
  }
  ways.sort((a, b) => a.id - b.id);
  relations.sort((a, b) => a.id - b.id);
  return { nodes, ways, relations };
}

export function isDrivable(way: OsmWay): boolean {
  const t = way.tags ?? {};
  const hw = t.highway;
  if (!hw || !DRIVABLE.has(hw)) return false;
  if (t.access === 'no' || t.access === 'private') return false;
  if (t.motor_vehicle === 'no' || t.area === 'yes') return false;
  return true;
}
```

`packages/network/src/way-attrs.ts`:
```ts
import type { Tags } from './osm.ts';

const ONEWAY_YES = new Set(['yes', '1', 'true']);
const DEFAULT_LANES: Readonly<Record<string, number>> = { motorway: 2, trunk: 2, primary: 2, secondary: 2 };
const DEFAULT_SPEED: Readonly<Record<string, number>> = { motorway: 60, trunk: 50, primary: 40, secondary: 40, tertiary: 30 };

const baseClass = (tags: Tags): string => (tags.highway ?? '').replace(/_link$/, '');
const positiveInt = (value: string | undefined): number | null => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function directions(tags: Tags): { forward: boolean; backward: boolean } {
  if (tags.oneway === '-1') return { forward: false, backward: true };
  if (ONEWAY_YES.has(tags.oneway ?? '') || tags.junction === 'roundabout') return { forward: true, backward: false };
  return { forward: true, backward: true };
}

export function lanesFor(tags: Tags, dir: 'forward' | 'backward'): number {
  const specific = positiveInt(tags[`lanes:${dir}`]);
  if (specific !== null) return specific;
  const total = positiveInt(tags.lanes);
  if (total !== null) {
    const d = directions(tags);
    return d.forward && d.backward ? Math.max(1, Math.ceil(total / 2)) : total;
  }
  return DEFAULT_LANES[baseClass(tags)] ?? 1;
}

export function speedKmh(tags: Tags): number {
  return positiveInt(tags.maxspeed) ?? DEFAULT_SPEED[baseClass(tags)] ?? 25;
}
```

`packages/network/src/index.ts`:
```ts
export * from './osm.ts';
export * from './way-attrs.ts';
```

- [ ] **Bước 5: Chạy test**

Chạy: `pnpm vitest run packages/network && pnpm typecheck && pnpm lint`
Mong đợi: PASS và sạch.

- [ ] **Bước 6: Commit**

```bash
git add packages/network pnpm-lock.yaml
git commit -m "M1: gói network đọc OSM và thuộc tính đường"
```

---

### Task 3: Dữ liệu mẫu và dựng đồ thị thô

**Tệp:**
- Tạo: `packages/network/src/test-fixture.ts`, `packages/network/src/build-graph.ts`
- Sửa: `packages/network/src/index.ts`
- Test: `packages/network/src/build-graph.test.ts`

**Giao diện:**
- Dùng: `indexOsm`, `isDrivable`, `directions`, `lanesFor`, `speedKmh`, `haversineM`.
- Tạo ra:
  - `type Bbox = readonly [number, number, number, number]`
  - `inBbox(b: Bbox, lon: number, lat: number): boolean`
  - `interface RawGraph { nodes: NetNode[]; edges: NetEdge[] }`
  - `buildGraph(index: OsmIndex, bbox: Bbox): RawGraph`: `signal` luôn là `false` ở bước này; `boundary` là `true` nếu nút nằm ngoài bbox.
  - `FIXTURE_ELEMENTS`, `FIXTURE_BBOX`, `FIXTURE_RULES`, dùng cho mọi test sau.

**Hình dạng dữ liệu mẫu** (ngã tư nút 1, có đèn):

```
        12 (ngoài bbox, nút biên)
         |  Phố Dọc (100, hai chiều)
    5 ── 2 ── 4 ── 6  Ngõ Cụt (103)
    |    |    |
    5 →→ 1 →→ 4      Phố Ngang (101, một chiều Tây→Đông)
    |    |    |
    └─── 3 ───┘      Vành Đai (102, vòng khép 2-4-3-5-2)
```
Ngoài ra có:
- lối bộ 104 (nút 1 – 7), bị loại;
- hồ 200;
- restriction 300: cấm rẽ trái từ 101, qua nút 1, sang 100.

- [ ] **Bước 1: Viết dữ liệu mẫu**

`packages/network/src/test-fixture.ts`:
```ts
import type { Rules } from '@smtf/shared';
import type { OsmElement, Tags } from './osm.ts';
import type { Bbox } from './build-graph.ts';

const node = (id: number, lon: number, lat: number, tags?: Tags): OsmElement =>
  (tags ? { type: 'node', id, lon, lat, tags } : { type: 'node', id, lon, lat });

export const FIXTURE_BBOX: Bbox = [105.849, 21.029, 105.851, 21.031];

export const FIXTURE_ELEMENTS: OsmElement[] = [
  node(1, 105.85, 21.03),
  node(2, 105.85, 21.0305),
  node(3, 105.85, 21.0295),
  node(4, 105.8505, 21.03),
  node(5, 105.8495, 21.03),
  node(6, 105.8507, 21.0302),
  node(7, 105.8501, 21.0301),
  node(12, 105.85, 21.032),
  node(20, 105.85002, 21.03002, { highway: 'traffic_signals' }),
  node(30, 105.8496, 21.0296),
  node(31, 105.8498, 21.0296),
  node(32, 105.8497, 21.0298),
  { type: 'way', id: 100, nodes: [12, 2, 1, 3], tags: { highway: 'secondary', name: 'Phố Dọc' } },
  { type: 'way', id: 101, nodes: [5, 1, 4], tags: { highway: 'tertiary', name: 'Phố Ngang', oneway: 'yes' } },
  { type: 'way', id: 102, nodes: [2, 4, 3, 5, 2], tags: { highway: 'residential', name: 'Vành Đai' } },
  { type: 'way', id: 103, nodes: [4, 6], tags: { highway: 'residential', name: 'Ngõ Cụt' } },
  { type: 'way', id: 104, nodes: [1, 7], tags: { highway: 'footway' } },
  { type: 'way', id: 200, nodes: [30, 31, 32, 30], tags: { natural: 'water', name: 'Hồ Thử' } },
  {
    type: 'relation', id: 300,
    members: [
      { type: 'way', ref: 101, role: 'from' },
      { type: 'node', ref: 1, role: 'via' },
      { type: 'way', ref: 100, role: 'to' },
    ],
    tags: { type: 'restriction', restriction: 'no_left_turn' },
  },
];

export const FIXTURE_RULES: Rules = {
  area: 'thu', pedestrianWeekend: ['Vành Đai'], bannedTurns: [], truckBanPeak: false,
};
```

- [ ] **Bước 2: Viết test hỏng**

`packages/network/src/build-graph.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildGraph } from './build-graph.ts';
import { indexOsm } from './osm.ts';
import { FIXTURE_BBOX, FIXTURE_ELEMENTS } from './test-fixture.ts';

const graph = buildGraph(indexOsm(FIXTURE_ELEMENTS), FIXTURE_BBOX);
const edge = (id: string) => graph.edges.find((e) => e.id === id);

describe('buildGraph', () => {
  it('chỉ lấy nút giao và đầu mút của đường cho xe', () => {
    expect(graph.nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n12']);
  });

  it('đánh dấu nút ngoài bbox là nút biên', () => {
    expect(graph.nodes.filter((n) => n.boundary).map((n) => n.id)).toEqual(['n12']);
  });

  it('cắt way tại nút giao, tạo cạnh theo hướng cho phép', () => {
    expect(graph.edges).toHaveLength(18);
    expect(edge('101:0:f')).toMatchObject({ from: 'n5', to: 'n1', name: 'Phố Ngang', lanes: 1 });
    expect(edge('101:0:b')).toBeUndefined();
    expect(edge('100:1:f')).toMatchObject({ from: 'n2', to: 'n1', lanes: 2, speedKmh: 40 });
    expect(edge('100:1:b')).toMatchObject({ from: 'n1', to: 'n2' });
  });

  it('toạ độ theo hướng đi và độ dài bằng mét', () => {
    const e = edge('100:1:f');
    expect(e?.coords).toEqual([[105.85, 21.0305], [105.85, 21.03]]);
    expect(e?.lengthM).toBeCloseTo(55.6, 0);
    expect(edge('100:1:b')?.coords).toEqual([[105.85, 21.03], [105.85, 21.0305]]);
  });

  it('chưa gán đèn ở bước này', () => {
    expect(graph.nodes.every((n) => !n.signal)).toBe(true);
  });
});
```

- [ ] **Bước 3: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/network/src/build-graph.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./build-graph.ts`.

- [ ] **Bước 4: Viết mã**

`packages/network/src/build-graph.ts`:
```ts
import { haversineM, type NetEdge, type NetNode } from '@smtf/shared';
import { isDrivable, type OsmIndex, type OsmWay } from './osm.ts';
import { directions, lanesFor, speedKmh } from './way-attrs.ts';

export type Bbox = readonly [number, number, number, number];
export interface RawGraph { nodes: NetNode[]; edges: NetEdge[] }

export const inBbox = (b: Bbox, lon: number, lat: number): boolean =>
  lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

function usageCount(ways: readonly OsmWay[]): Map<number, number> {
  const usage = new Map<number, number>();
  for (const w of ways) for (const id of new Set(w.nodes)) usage.set(id, (usage.get(id) ?? 0) + 1);
  return usage;
}

export function buildGraph(index: OsmIndex, bbox: Bbox): RawGraph {
  const ways = index.ways.filter(isDrivable);
  const usage = usageCount(ways);
  const nodes = new Map<string, NetNode>();
  const edges: NetEdge[] = [];
  const coordOf = (wayId: number, id: number): [number, number] => {
    const n = index.nodes.get(id);
    if (!n) throw new Error(`Thiếu node OSM ${id} của way ${wayId}`);
    return [n.lon, n.lat];
  };
  const addNode = (osmId: number, c: [number, number]): void => {
    const id = `n${osmId}`;
    if (!nodes.has(id)) nodes.set(id, { id, osmId, lon: c[0], lat: c[1], signal: false, boundary: !inBbox(bbox, c[0], c[1]) });
  };

  for (const w of ways) {
    const tags = w.tags ?? {};
    const dir = directions(tags);
    const last = w.nodes.length - 1;
    let start = 0;
    let seg = 0;
    for (let i = 1; i <= last; i++) {
      if (i !== last && (usage.get(w.nodes[i]!) ?? 0) < 2) continue;
      const ids = w.nodes.slice(start, i + 1);
      const coords = ids.map((id) => coordOf(w.id, id));
      const a = coords[0]!;
      const b = coords[coords.length - 1]!;
      if (inBbox(bbox, a[0], a[1]) || inBbox(bbox, b[0], b[1])) {
        const fromOsm = ids[0]!;
        const toOsm = ids[ids.length - 1]!;
        addNode(fromOsm, a);
        addNode(toOsm, b);
        const lengthM = coords.slice(1).reduce((sum, c, k) => sum + haversineM(coords[k]!, c), 0);
        const base = { osmWayId: w.id, name: tags.name ?? '', highway: tags.highway ?? '', speedKmh: speedKmh(tags), lengthM };
        if (fromOsm !== toOsm && dir.forward) {
          edges.push({ ...base, id: `${w.id}:${seg}:f`, from: `n${fromOsm}`, to: `n${toOsm}`, lanes: lanesFor(tags, 'forward'), coords });
        }
        if (fromOsm !== toOsm && dir.backward) {
          edges.push({ ...base, id: `${w.id}:${seg}:b`, from: `n${toOsm}`, to: `n${fromOsm}`, lanes: lanesFor(tags, 'backward'), coords: [...coords].reverse() });
        }
      }
      start = i;
      seg++;
    }
  }
  return { nodes: [...nodes.values()].sort((x, y) => x.osmId - y.osmId), edges };
}
```

Thêm vào `packages/network/src/index.ts`:
```ts
export * from './build-graph.ts';
```
`test-fixture.ts` không export qua index, vì chỉ test dùng.

- [ ] **Bước 5: Chạy test**

Chạy: `pnpm vitest run packages/network && pnpm typecheck && pnpm lint`
Mong đợi: PASS và sạch.

- [ ] **Bước 6: Commit**

```bash
git add packages/network
git commit -m "M1: dựng đồ thị thô từ OSM, cạnh có hướng, nút biên"
```

---

### Task 4: Lõi liên thông mạnh

**Tệp:**
- Tạo: `packages/network/src/scc.ts`
- Sửa: `packages/network/src/index.ts`
- Test: `packages/network/src/scc.test.ts`

**Giao diện:**
- Dùng: không có.
- Tạo ra: `largestScc(nodeIds: readonly string[], edges: ReadonlyArray<{ from: string; to: string }>): Set<string>`. Cạnh trỏ tới nút ngoài `nodeIds` bị bỏ qua. Viết không đệ quy, để không tràn stack khi mạng lớn.

- [ ] **Bước 1: Viết test hỏng**

`packages/network/src/scc.test.ts`:
```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { largestScc } from './scc.ts';

const e = (from: string, to: string) => ({ from, to });

describe('largestScc', () => {
  it('chu trình là một thành phần, nhánh cụt một chiều bị loại', () => {
    const scc = largestScc(['a', 'b', 'c', 'd'], [e('a', 'b'), e('b', 'c'), e('c', 'a'), e('c', 'd')]);
    expect([...scc].sort()).toEqual(['a', 'b', 'c']);
  });

  it('cạnh hai chiều giữ nhánh cụt', () => {
    const scc = largestScc(['a', 'b', 'c'], [e('a', 'b'), e('b', 'a'), e('b', 'c'), e('c', 'b')]);
    expect(scc.size).toBe(3);
  });

  it('bỏ qua cạnh tới nút lạ', () => {
    expect([...largestScc(['a', 'b'], [e('a', 'b'), e('b', 'a'), e('a', 'x')])].sort()).toEqual(['a', 'b']);
  });

  it('chuỗi dài 50.000 nút không tràn stack', () => {
    const ids = Array.from({ length: 50_000 }, (_, i) => `n${i}`);
    const edges = ids.map((id, i) => e(id, ids[(i + 1) % ids.length]!));
    expect(largestScc(ids, edges).size).toBe(50_000);
  });

  it('mọi cặp trong kết quả tới được nhau (kiểm theo thuộc tính)', () => {
    fc.assert(fc.property(
      fc.array(fc.tuple(fc.integer({ min: 0, max: 7 }), fc.integer({ min: 0, max: 7 })), { maxLength: 30 }),
      (pairs) => {
        const ids = Array.from({ length: 8 }, (_, i) => `n${i}`);
        const edges = pairs.map(([a, b]) => e(`n${a}`, `n${b}`));
        const scc = [...largestScc(ids, edges)];
        const reach = (s: string) => {
          const seen = new Set([s]);
          const st = [s];
          while (st.length) {
            const v = st.pop()!;
            for (const x of edges) if (x.from === v && !seen.has(x.to)) { seen.add(x.to); st.push(x.to); }
          }
          return seen;
        };
        return scc.every((a) => scc.every((b) => reach(a).has(b)));
      },
    ));
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/network/src/scc.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./scc.ts`.

- [ ] **Bước 3: Viết mã (Kosaraju lặp)**

`packages/network/src/scc.ts`:
```ts
type Adj = Map<string, string[]>;

function adjacency(nodeIds: readonly string[], edges: ReadonlyArray<{ from: string; to: string }>): [Adj, Adj] {
  const out: Adj = new Map();
  const inn: Adj = new Map();
  for (const id of nodeIds) { out.set(id, []); inn.set(id, []); }
  for (const e of edges) {
    if (!out.has(e.from) || !out.has(e.to)) continue;
    out.get(e.from)!.push(e.to);
    inn.get(e.to)!.push(e.from);
  }
  return [out, inn];
}

function finishOrder(nodeIds: readonly string[], out: Adj): string[] {
  const visited = new Set<string>();
  const order: string[] = [];
  for (const root of nodeIds) {
    if (visited.has(root)) continue;
    visited.add(root);
    const stack: Array<[string, number]> = [[root, 0]];
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      const next = out.get(top[0])![top[1]];
      if (next === undefined) { order.push(top[0]); stack.pop(); continue; }
      top[1] += 1;
      if (!visited.has(next)) { visited.add(next); stack.push([next, 0]); }
    }
  }
  return order;
}

export function largestScc(nodeIds: readonly string[], edges: ReadonlyArray<{ from: string; to: string }>): Set<string> {
  const [out, inn] = adjacency(nodeIds, edges);
  const order = finishOrder(nodeIds, out);
  const comp = new Map<string, number>();
  let best = -1;
  let bestSize = 0;
  let current = 0;
  for (let i = order.length - 1; i >= 0; i--) {
    const root = order[i]!;
    if (comp.has(root)) continue;
    comp.set(root, current);
    const stack = [root];
    let size = 0;
    while (stack.length > 0) {
      const v = stack.pop()!;
      size++;
      for (const u of inn.get(v)!) if (!comp.has(u)) { comp.set(u, current); stack.push(u); }
    }
    if (size > bestSize) { bestSize = size; best = current; }
    current++;
  }
  return new Set(nodeIds.filter((id) => comp.get(id) === best));
}
```

Thêm vào `index.ts`: `export * from './scc.ts';`

- [ ] **Bước 4: Chạy test**

Chạy: `pnpm vitest run packages/network && pnpm lint`
Mong đợi: PASS và sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/network
git commit -m "M1: tìm lõi liên thông mạnh không đệ quy"
```

---

### Task 5: Đèn, chuyển động rẽ, cấm rẽ, pha mặc định

**Tệp:**
- Tạo: `packages/network/src/restrictions.ts`, `packages/network/src/signals.ts`, `packages/network/src/movements.ts`, `packages/network/src/phases.ts`
- Sửa: `packages/network/src/index.ts`
- Test: `packages/network/src/movements.test.ts`

**Giao diện:**
- Dùng: `buildGraph`, `indexOsm`, dữ liệu mẫu, `bearingDeg`, `turnOf`, `haversineM`.
- Tạo ra:
  - `interface TurnRestriction { from: number; via: number; to: number; kind: 'no' | 'only' }`
  - `parseRestrictions(relations: readonly OsmRelation[]): TurnRestriction[]`
  - `markSignals(nodes: readonly NetNode[], edges: readonly NetEdge[], signalPoints: ReadonlyArray<LonLat>, radiusM: number): NetNode[]`
  - `buildMovements(nodes: readonly NetNode[], edges: readonly NetEdge[], restrictions: readonly TurnRestriction[], rules: Rules): Movement[]`
  - `buildPhases(nodes: readonly NetNode[], edges: readonly NetEdge[], movements: readonly Movement[]): Phase[]`

**Quy tắc:**
- **Nút có đèn:** không phải nút biên, có ít nhất 3 nút kề khác nhau, và cách một điểm `highway=traffic_signals` không quá 25 m.
- **Chuyển động:** nút biên không có chuyển động. Bỏ quay đầu, trừ khi cạnh vào không còn lối nào khác (ngõ cụt).
- **Cấm rẽ:** áp `no_*`, `only_*` của OSM, và `rules.bannedTurns` (so tên phố sau khi chuẩn hoá NFC).
- **Pha:** chia cạnh vào theo trục, so với trục của cạnh vào đầu tiên. Lệch dưới 45° là pha A, còn lại là pha B.

- [ ] **Bước 1: Viết test hỏng**

`packages/network/src/movements.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildGraph } from './build-graph.ts';
import { buildMovements } from './movements.ts';
import { indexOsm } from './osm.ts';
import { buildPhases } from './phases.ts';
import { parseRestrictions } from './restrictions.ts';
import { markSignals } from './signals.ts';
import { FIXTURE_BBOX, FIXTURE_ELEMENTS, FIXTURE_RULES } from './test-fixture.ts';

const index = indexOsm(FIXTURE_ELEMENTS);
const raw = buildGraph(index, FIXTURE_BBOX);
const nodes = markSignals(raw.nodes, raw.edges, [[105.85002, 21.03002]], 25);
const restrictions = parseRestrictions(index.relations);
const movements = buildMovements(nodes, raw.edges, restrictions, FIXTURE_RULES);
const phases = buildPhases(nodes, raw.edges, movements);
const from = (edgeId: string) => movements.filter((m) => m.fromEdge === edgeId);

describe('parseRestrictions', () => {
  it('đọc restriction from-via-to dạng node', () => {
    expect(restrictions).toEqual([{ from: 101, via: 1, to: 100, kind: 'no' }]);
  });
});

describe('markSignals', () => {
  it('chỉ nút 1 có đèn (bậc 4, cách đèn ~3 m)', () => {
    expect(nodes.filter((n) => n.signal).map((n) => n.id)).toEqual(['n1']);
  });
});

describe('buildMovements', () => {
  it('từ Phố Ngang tại nút 1 chỉ còn đi thẳng (cấm sang Phố Dọc)', () => {
    expect(from('101:0:f').map((m) => [m.toEdge, m.turn])).toEqual([['101:1:f', 'straight']]);
  });

  it('từ phía Bắc vào nút 1: đi thẳng xuống Nam và rẽ trái sang Đông, không quay đầu', () => {
    expect(from('100:1:f').map((m) => [m.toEdge, m.turn]).sort()).toEqual([
      ['100:2:f', 'straight'], ['101:1:f', 'left'],
    ]);
  });

  it('ngõ cụt cho quay đầu vì không còn lối khác', () => {
    expect(from('103:0:f').map((m) => [m.toEdge, m.turn])).toEqual([['103:0:b', 'uturn']]);
  });

  it('nút biên không có chuyển động', () => {
    expect(movements.some((m) => m.node === 'n12')).toBe(false);
  });

  it('luật cấm rẽ theo tên phố được áp dụng', () => {
    const banned = buildMovements(nodes, raw.edges, restrictions, {
      ...FIXTURE_RULES, bannedTurns: [{ fromName: 'Phố Dọc', toName: 'Phố Ngang', turn: 'left' }],
    });
    expect(banned.some((m) => m.fromEdge === '100:1:f' && m.toEdge === '101:1:f')).toBe(false);
  });
});

describe('buildPhases', () => {
  it('nút 1 có 2 pha: trục Bắc–Nam và hướng Tây vào', () => {
    const p = phases.filter((x) => x.node === 'n1');
    expect(p.map((x) => x.id)).toEqual(['n1:A', 'n1:B']);
    expect(p[0]!.movements).toHaveLength(4);
    expect(p[1]!.movements).toEqual(['101:0:f>101:1:f']);
  });

  it('mọi chuyển động ở nút có đèn thuộc đúng một pha', () => {
    const at1 = movements.filter((m) => m.node === 'n1').map((m) => m.id);
    const inPhases = phases.flatMap((p) => p.movements);
    expect([...inPhases].sort()).toEqual([...at1].sort());
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/network/src/movements.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./movements.ts`.

- [ ] **Bước 3: Viết mã**

`packages/network/src/restrictions.ts`:
```ts
import type { OsmRelation } from './osm.ts';

export interface TurnRestriction { from: number; via: number; to: number; kind: 'no' | 'only' }

// Chỉ đọc restriction có via là node; via là way bỏ qua (ghi trong PLAN.md).
export function parseRestrictions(relations: readonly OsmRelation[]): TurnRestriction[] {
  const out: TurnRestriction[] = [];
  for (const r of relations) {
    const tag = r.tags?.restriction ?? '';
    if (r.tags?.type !== 'restriction' || tag === '') continue;
    const from = r.members.find((m) => m.role === 'from' && m.type === 'way');
    const via = r.members.find((m) => m.role === 'via' && m.type === 'node');
    const to = r.members.find((m) => m.role === 'to' && m.type === 'way');
    if (!from || !via || !to) continue;
    out.push({ from: from.ref, via: via.ref, to: to.ref, kind: tag.startsWith('only_') ? 'only' : 'no' });
  }
  return out;
}
```

`packages/network/src/signals.ts`:
```ts
import { haversineM, type LonLat, type NetEdge, type NetNode } from '@smtf/shared';

export function markSignals(
  nodes: readonly NetNode[], edges: readonly NetEdge[], signalPoints: ReadonlyArray<LonLat>, radiusM: number,
): NetNode[] {
  const neighbours = new Map<string, Set<string>>();
  const link = (a: string, b: string): void => {
    let set = neighbours.get(a);
    if (!set) { set = new Set(); neighbours.set(a, set); }
    set.add(b);
  };
  for (const e of edges) { link(e.from, e.to); link(e.to, e.from); }
  return nodes.map((n) => {
    const degree = neighbours.get(n.id)?.size ?? 0;
    const near = signalPoints.some((p) => haversineM([n.lon, n.lat], p) <= radiusM);
    return { ...n, signal: !n.boundary && degree >= 3 && near };
  });
}
```

`packages/network/src/movements.ts`:
```ts
import { bearingDeg, turnOf, type Movement, type NetEdge, type NetNode, type Rules, type Turn } from '@smtf/shared';
import type { TurnRestriction } from './restrictions.ts';

const nfc = (s: string): string => s.normalize('NFC');
export const arrivalBearing = (e: NetEdge): number => bearingDeg(e.coords[e.coords.length - 2]!, e.coords[e.coords.length - 1]!);
const departureBearing = (e: NetEdge): number => bearingDeg(e.coords[0]!, e.coords[1]!);

export function buildMovements(
  nodes: readonly NetNode[], edges: readonly NetEdge[], restrictions: readonly TurnRestriction[], rules: Rules,
): Movement[] {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const outOf = new Map<string, NetEdge[]>();
  for (const e of edges) outOf.set(e.from, [...(outOf.get(e.from) ?? []), e]);
  const banned = (inE: NetEdge, outE: NetEdge, via: number, turn: Turn): boolean => {
    const onlys = restrictions.filter((r) => r.kind === 'only' && r.from === inE.osmWayId && r.via === via);
    if (onlys.length > 0 && !onlys.some((r) => r.to === outE.osmWayId)) return true;
    if (restrictions.some((r) => r.kind === 'no' && r.from === inE.osmWayId && r.via === via && r.to === outE.osmWayId)) return true;
    return rules.bannedTurns.some((b) => nfc(b.fromName) === nfc(inE.name) && nfc(b.toName) === nfc(outE.name) && b.turn === turn);
  };

  const movements: Movement[] = [];
  for (const inE of edges) {
    const node = nodeById.get(inE.to);
    if (!node || node.boundary) continue;
    const candidates = (outOf.get(inE.to) ?? []).map((outE) => ({ outE, turn: turnOf(arrivalBearing(inE), departureBearing(outE)) }));
    const allowed = candidates.filter((c) => c.turn !== 'uturn' && !banned(inE, c.outE, node.osmId, c.turn));
    const chosen = allowed.length > 0 ? allowed : candidates.filter((c) => c.turn === 'uturn');
    for (const c of chosen) {
      movements.push({ id: `${inE.id}>${c.outE.id}`, node: node.id, fromEdge: inE.id, toEdge: c.outE.id, turn: c.turn });
    }
  }
  return movements;
}
```

`packages/network/src/phases.ts`:
```ts
import type { Movement, NetEdge, NetNode, Phase } from '@smtf/shared';
import { arrivalBearing } from './movements.ts';

// Độ lệch trục (0–90°) giữa hai hướng, coi hai hướng ngược nhau là cùng trục.
const axisDiff = (a: number, b: number): number => {
  const d = Math.abs((((a - b) % 180) + 180) % 180);
  return Math.min(d, 180 - d);
};

export function buildPhases(nodes: readonly NetNode[], edges: readonly NetEdge[], movements: readonly Movement[]): Phase[] {
  const edgeById = new Map(edges.map((e) => [e.id, e]));
  const byNode = new Map<string, Movement[]>();
  for (const m of movements) byNode.set(m.node, [...(byNode.get(m.node) ?? []), m]);
  const phases: Phase[] = [];
  for (const n of nodes) {
    const ms = byNode.get(n.id) ?? [];
    if (!n.signal || ms.length === 0) continue;
    const bearingOf = (m: Movement): number => arrivalBearing(edgeById.get(m.fromEdge)!);
    const ref = bearingOf(ms[0]!);
    const a = ms.filter((m) => axisDiff(bearingOf(m), ref) < 45).map((m) => m.id);
    const b = ms.filter((m) => axisDiff(bearingOf(m), ref) >= 45).map((m) => m.id);
    phases.push({ id: `${n.id}:A`, node: n.id, movements: a });
    if (b.length > 0) phases.push({ id: `${n.id}:B`, node: n.id, movements: b });
  }
  return phases;
}
```

Thêm vào `index.ts`:
```ts
export * from './restrictions.ts';
export * from './signals.ts';
export * from './movements.ts';
export * from './phases.ts';
```

- [ ] **Bước 4: Chạy test**

Chạy: `pnpm vitest run packages/network && pnpm typecheck && pnpm lint`
Mong đợi: PASS và sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/network
git commit -m "M1: đèn, chuyển động rẽ, cấm rẽ và pha mặc định"
```

---

### Task 6: Kiểm hợp lệ, nền mặt nước, hàm dựng tổng và hàm nạp

**Tệp:**
- Tạo: `packages/network/src/validate.ts`, `packages/network/src/basemap.ts`, `packages/network/src/build.ts`, `packages/network/src/load.ts`
- Sửa: `packages/network/src/index.ts`
- Test: `packages/network/src/build.test.ts`

**Giao diện:**
- Dùng: mọi hàm của task 2–5.
- Tạo ra:
  - `validateNetwork(net: NetworkData, rules: Rules): string[]`: mảng rỗng là hợp lệ
  - `buildBasemap(index: OsmIndex): Basemap`
  - `interface BuildOptions { area: string; bbox: Bbox; signalRadiusM?: number }`
  - `buildNetwork(elements: readonly OsmElement[], rules: Rules, opts: BuildOptions): { network: NetworkData; basemap: Basemap }`: mạng không hợp lệ thì ném `Error` bắt đầu bằng "Mạng đường không hợp lệ"
  - `loadNetwork(json: unknown): NetworkData`
  - `loadBasemap(json: unknown): Basemap`

- [ ] **Bước 1: Viết test hỏng**

`packages/network/src/build.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildNetwork } from './build.ts';
import { loadBasemap, loadNetwork } from './load.ts';
import { FIXTURE_BBOX, FIXTURE_ELEMENTS, FIXTURE_RULES } from './test-fixture.ts';
import { validateNetwork } from './validate.ts';

const opts = { area: 'thu', bbox: FIXTURE_BBOX };
const { network, basemap } = buildNetwork(FIXTURE_ELEMENTS, FIXTURE_RULES, opts);

describe('buildNetwork', () => {
  it('dựng mạng mẫu hợp lệ', () => {
    expect(validateNetwork(network, FIXTURE_RULES)).toEqual([]);
    expect(network.version).toBe(1);
    expect(network.nodes).toHaveLength(7);
    expect(network.edges).toHaveLength(18);
    expect(network.phases.map((p) => p.id)).toEqual(['n1:A', 'n1:B']);
  });

  it('xác định: dựng hai lần ra cùng JSON', () => {
    const again = buildNetwork(FIXTURE_ELEMENTS, FIXTURE_RULES, opts);
    expect(JSON.stringify(again.network)).toBe(JSON.stringify(network));
  });

  it('nền có hồ mẫu', () => {
    expect(basemap.features.map((f) => f.properties.name)).toEqual(['Hồ Thử']);
    expect(basemap.features[0]!.geometry.coordinates[0]).toHaveLength(4);
  });

  it('ném lỗi khi luật nhắc tên phố không có', () => {
    expect(() => buildNetwork(FIXTURE_ELEMENTS, { ...FIXTURE_RULES, pedestrianWeekend: ['Phố Không Có'] }, opts))
      .toThrow(/Mạng đường không hợp lệ[\s\S]*Phố Không Có/);
  });
});

describe('validateNetwork', () => {
  it('bắt cạnh trỏ tới nút không có', () => {
    const broken = { ...network, edges: [...network.edges, { ...network.edges[0]!, id: 'x', to: 'n999' }] };
    expect(validateNetwork(broken, FIXTURE_RULES).join('\n')).toContain('Cạnh x trỏ tới nút không có');
  });

  it('bắt chuyển động ở nút có đèn không thuộc pha nào', () => {
    expect(validateNetwork({ ...network, phases: [] }, FIXTURE_RULES).join('\n')).toContain('thuộc 0 pha');
  });

  it('bắt cạnh vào nút trong mà không đi tiếp được', () => {
    const noMoves = { ...network, movements: network.movements.filter((m) => m.fromEdge !== '101:0:f') };
    expect(validateNetwork(noMoves, FIXTURE_RULES).join('\n')).toContain('Cạnh 101:0:f vào nút n1 nhưng không đi tiếp được');
  });
});

describe('loadNetwork / loadBasemap', () => {
  it('nhận JSON đúng dạng', () => {
    expect(loadNetwork(JSON.parse(JSON.stringify(network))).edges).toHaveLength(18);
    expect(loadBasemap(JSON.parse(JSON.stringify(basemap))).features).toHaveLength(1);
  });

  it('từ chối JSON sai dạng', () => {
    expect(() => loadNetwork({ version: 2 })).toThrow('network.json sai định dạng');
    expect(() => loadNetwork(null)).toThrow('network.json sai định dạng');
    expect(() => loadBasemap({ type: 'Feature' })).toThrow('basemap.json sai định dạng');
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/network/src/build.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./build.ts`.

- [ ] **Bước 3: Viết mã**

`packages/network/src/validate.ts`:
```ts
import type { NetworkData, Rules } from '@smtf/shared';
import { largestScc } from './scc.ts';

const nfc = (s: string): string => s.normalize('NFC');

function checkEdges(net: NetworkData, errors: string[]): void {
  const nodeIds = new Set(net.nodes.map((n) => n.id));
  if (new Set(net.edges.map((e) => e.id)).size !== net.edges.length) errors.push('Có id cạnh trùng');
  for (const e of net.edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) errors.push(`Cạnh ${e.id} trỏ tới nút không có`);
    if (e.coords.length < 2) errors.push(`Cạnh ${e.id} có dưới 2 điểm`);
    if (!(e.lengthM > 0)) errors.push(`Cạnh ${e.id} dài ${e.lengthM} m`);
    if (!(e.lanes >= 1)) errors.push(`Cạnh ${e.id} có ${e.lanes} làn`);
  }
}

function checkConnectivity(net: NetworkData, errors: string[]): void {
  const interior = net.nodes.filter((n) => !n.boundary).map((n) => n.id);
  const inner = new Set(interior);
  const core = largestScc(interior, net.edges.filter((e) => inner.has(e.from) && inner.has(e.to)));
  for (const id of interior) if (!core.has(id)) errors.push(`Nút ${id} không liên thông với lõi mạng`);
  for (const n of net.nodes) {
    if (!n.boundary) continue;
    const linked = net.edges.some((e) => (e.from === n.id && inner.has(e.to)) || (e.to === n.id && inner.has(e.from)));
    if (!linked) errors.push(`Nút biên ${n.id} không nối vào lõi`);
  }
  const movingOn = new Set(net.movements.map((m) => m.fromEdge));
  for (const e of net.edges) {
    if (inner.has(e.to) && !movingOn.has(e.id)) errors.push(`Cạnh ${e.id} vào nút ${e.to} nhưng không đi tiếp được`);
  }
}

function checkPhases(net: NetworkData, errors: string[]): void {
  const signal = new Map(net.nodes.map((n) => [n.id, n.signal]));
  const count = new Map<string, number>();
  for (const p of net.phases) {
    if (!signal.get(p.node)) errors.push(`Pha ${p.id} gắn vào nút không có đèn`);
    for (const m of p.movements) count.set(m, (count.get(m) ?? 0) + 1);
  }
  for (const m of net.movements) {
    const c = count.get(m.id) ?? 0;
    if (signal.get(m.node) && c !== 1) errors.push(`Chuyển động ${m.id} ở nút có đèn thuộc ${c} pha (cần đúng 1)`);
  }
}

function checkRules(net: NetworkData, rules: Rules, errors: string[]): void {
  const names = new Set(net.edges.map((e) => nfc(e.name)));
  for (const s of rules.pedestrianWeekend) {
    if (!names.has(nfc(s))) errors.push(`Luật phố đi bộ nhắc "${s}" nhưng mạng không có phố này`);
  }
  for (const b of rules.bannedTurns) {
    for (const s of [b.fromName, b.toName]) {
      if (!names.has(nfc(s))) errors.push(`Luật cấm rẽ nhắc "${s}" nhưng mạng không có phố này`);
    }
  }
}

export function validateNetwork(net: NetworkData, rules: Rules): string[] {
  const errors: string[] = [];
  checkEdges(net, errors);
  checkConnectivity(net, errors);
  checkPhases(net, errors);
  checkRules(net, rules, errors);
  return errors;
}
```

`packages/network/src/basemap.ts`:
```ts
import type { Basemap, WaterFeature } from '@smtf/shared';
import type { OsmIndex, Tags } from './osm.ts';

const isWater = (t: Tags | undefined): boolean =>
  t?.natural === 'water' || t?.water !== undefined || t?.landuse === 'reservoir';

// Nối các đoạn way thành vòng khép kín (multipolygon có nhiều way outer).
export function joinRings(parts: readonly number[][]): number[][] {
  const pool = parts.map((p) => [...p]);
  const rings: number[][] = [];
  while (pool.length > 0) {
    let ring = pool.shift()!;
    let grown = true;
    while (ring[0] !== ring[ring.length - 1] && grown) {
      grown = false;
      const end = ring[ring.length - 1];
      const i = pool.findIndex((p) => p[0] === end || p[p.length - 1] === end);
      if (i >= 0) {
        const p = pool.splice(i, 1)[0]!;
        ring = ring.concat((p[0] === end ? p : [...p].reverse()).slice(1));
        grown = true;
      }
    }
    if (ring.length >= 4 && ring[0] === ring[ring.length - 1]) rings.push(ring);
  }
  return rings;
}

export function buildBasemap(index: OsmIndex): Basemap {
  const wayById = new Map(index.ways.map((w) => [w.id, w]));
  const toCoords = (ids: number[]): Array<[number, number]> | null => {
    const out: Array<[number, number]> = [];
    for (const id of ids) {
      const n = index.nodes.get(id);
      if (!n) return null;
      out.push([n.lon, n.lat]);
    }
    return out;
  };
  const features: WaterFeature[] = [];
  const add = (ring: number[], name: string): void => {
    const coords = toCoords(ring);
    if (coords) features.push({ type: 'Feature', properties: { kind: 'water', name }, geometry: { type: 'Polygon', coordinates: [coords] } });
  };
  for (const w of index.ways) {
    if (isWater(w.tags) && w.nodes.length >= 4 && w.nodes[0] === w.nodes[w.nodes.length - 1]) add(w.nodes, w.tags?.name ?? '');
  }
  for (const r of index.relations) {
    if (!isWater(r.tags)) continue;
    const outers = r.members.filter((m) => m.type === 'way' && m.role === 'outer').map((m) => wayById.get(m.ref)?.nodes ?? []);
    for (const ring of joinRings(outers.filter((p) => p.length > 1))) add(ring, r.tags?.name ?? '');
  }
  return { type: 'FeatureCollection', features };
}
```

`packages/network/src/build.ts`:
```ts
import type { Basemap, LonLat, NetworkData, Rules } from '@smtf/shared';
import { buildBasemap } from './basemap.ts';
import { buildGraph, type Bbox } from './build-graph.ts';
import { buildMovements } from './movements.ts';
import { indexOsm, type OsmElement } from './osm.ts';
import { buildPhases } from './phases.ts';
import { parseRestrictions } from './restrictions.ts';
import { largestScc } from './scc.ts';
import { markSignals } from './signals.ts';
import { validateNetwork } from './validate.ts';

export interface BuildOptions { area: string; bbox: Bbox; signalRadiusM?: number }

export function buildNetwork(elements: readonly OsmElement[], rules: Rules, opts: BuildOptions): { network: NetworkData; basemap: Basemap } {
  const index = indexOsm(elements);
  const raw = buildGraph(index, opts.bbox);
  const boundary = new Set(raw.nodes.filter((n) => n.boundary).map((n) => n.id));
  const interior = raw.nodes.filter((n) => !n.boundary).map((n) => n.id);
  const inner = new Set(interior);
  const core = largestScc(interior, raw.edges.filter((e) => inner.has(e.from) && inner.has(e.to)));
  // Giữ lõi liên thông, cùng cạnh nối lõi với nút biên (cửa vào/ra của khu).
  const edges = raw.edges.filter((e) =>
    (core.has(e.from) && core.has(e.to))
    || (core.has(e.from) && boundary.has(e.to))
    || (boundary.has(e.from) && core.has(e.to)));
  const used = new Set(edges.flatMap((e) => [e.from, e.to]));
  const signalPoints: LonLat[] = [...index.nodes.values()]
    .filter((n) => n.tags?.highway === 'traffic_signals')
    .map((n) => [n.lon, n.lat]);
  const nodes = markSignals(raw.nodes.filter((n) => used.has(n.id)), edges, signalPoints, opts.signalRadiusM ?? 25);
  const movements = buildMovements(nodes, edges, parseRestrictions(index.relations), rules);
  const phases = buildPhases(nodes, edges, movements);
  const network: NetworkData = {
    version: 1, area: opts.area, bbox: [opts.bbox[0], opts.bbox[1], opts.bbox[2], opts.bbox[3]],
    nodes, edges, movements, phases,
  };
  const errors = validateNetwork(network, rules);
  if (errors.length > 0) {
    throw new Error(`Mạng đường không hợp lệ (${errors.length} lỗi):\n- ${errors.slice(0, 30).join('\n- ')}`);
  }
  return { network, basemap: buildBasemap(index) };
}
```

`packages/network/src/load.ts`:
```ts
import type { Basemap, NetworkData } from '@smtf/shared';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function loadNetwork(json: unknown): NetworkData {
  const ok = isObject(json) && json.version === 1
    && ['nodes', 'edges', 'movements', 'phases'].every((k) => Array.isArray(json[k]))
    && Array.isArray(json.bbox) && json.bbox.length === 4;
  if (!ok) throw new Error('network.json sai định dạng (cần version 1, bbox và đủ nodes/edges/movements/phases)');
  return json as unknown as NetworkData;
}

export function loadBasemap(json: unknown): Basemap {
  if (!isObject(json) || json.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    throw new Error('basemap.json sai định dạng (cần FeatureCollection)');
  }
  return json as unknown as Basemap;
}
```

Thêm vào `index.ts`:
```ts
export * from './validate.ts';
export * from './basemap.ts';
export * from './build.ts';
export * from './load.ts';
```

- [ ] **Bước 4: Chạy test**

Chạy: `pnpm vitest run packages/network && pnpm typecheck && pnpm lint`
Mong đợi: PASS và sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/network
git commit -m "M1: kiểm hợp lệ mạng, nền mặt nước, hàm dựng và hàm nạp"
```

---

### Task 7: Dữ liệu thật khu Hồ Gươm

**Tệp:**
- Tạo: `data/hoan-kiem/area.json`, `data/hoan-kiem/rules.json`, `packages/network/scripts/fetch-osm.ts`, `packages/network/scripts/build-network.ts`
- Tạo (sinh ra rồi commit): `data/hoan-kiem/osm-raw.json`, `data/hoan-kiem/network.json`, `data/hoan-kiem/basemap.json`
- Test: `packages/network/src/hoan-kiem.test.ts` (kèm snapshot sinh ra)

**Giao diện:**
- Dùng: `buildNetwork`, `loadNetwork`, `loadBasemap`, `validateNetwork`.
- Tạo ra: `data/hoan-kiem/network.json` và `basemap.json` đã kiểm. Đây là hợp đồng cho M2 và web.

- [ ] **Bước 1: Tạo cấu hình vùng và luật**

`data/hoan-kiem/area.json`:
```json
{ "area": "hoan-kiem", "bbox": [105.8455, 21.0235, 105.8590, 21.0345] }
```

`data/hoan-kiem/rules.json`:
```json
{
  "area": "hoan-kiem",
  "pedestrianWeekend": ["Đinh Tiên Hoàng", "Lê Thái Tổ", "Hàng Khay"],
  "bannedTurns": [],
  "truckBanPeak": true
}
```

- [ ] **Bước 2: Viết script tải OSM**

`packages/network/scripts/fetch-osm.ts`:
```ts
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
const json = (await res.json()) as { elements: unknown[] };
const out = {
  source: '© OpenStreetMap contributors (ODbL), tải qua Overpass API',
  fetchedAt: new Date().toISOString(),
  bbox: area.bbox,
  elements: json.elements,
};
await writeFile(new URL('osm-raw.json', dir), JSON.stringify(out));
console.log(`Đã lưu ${json.elements.length} phần tử OSM vào data/hoan-kiem/osm-raw.json`);
```

- [ ] **Bước 3: Viết script dựng mạng**

`packages/network/scripts/build-network.ts`:
```ts
import { readFile, writeFile } from 'node:fs/promises';
import type { Rules } from '@smtf/shared';
import { buildNetwork } from '../src/build.ts';
import type { OsmElement } from '../src/osm.ts';

const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = async <T>(name: string): Promise<T> => JSON.parse(await readFile(new URL(name, dir), 'utf8')) as T;

const raw = await read<{ elements: OsmElement[] }>('osm-raw.json');
const area = await read<{ area: string; bbox: [number, number, number, number] }>('area.json');
const rules = await read<Rules>('rules.json');
const { network, basemap } = buildNetwork(raw.elements, rules, { area: area.area, bbox: area.bbox });
await writeFile(new URL('network.json', dir), JSON.stringify(network));
await writeFile(new URL('basemap.json', dir), JSON.stringify(basemap));
const interior = network.nodes.filter((n) => !n.boundary).length;
console.log(
  `Nút trong: ${interior} · nút biên: ${network.nodes.length - interior} · cạnh: ${network.edges.length}`
  + ` · chuyển động: ${network.movements.length} · nút có đèn: ${network.nodes.filter((n) => n.signal).length}`
  + ` · mặt nước: ${basemap.features.length}`,
);
```

- [ ] **Bước 4: Tải OSM và dựng mạng**

Chạy:
```bash
pnpm --filter @smtf/network fetch-osm
pnpm --filter @smtf/network build-network
```
Mong đợi:
- lệnh 1 in số phần tử, vào khoảng vài nghìn;
- lệnh 2 in một dòng thống kê, không ném lỗi.

**Nếu `build-network` ném "Mạng đường không hợp lệ":** đọc danh sách lỗi.
- Lỗi về tên phố trong `rules.json`: mở `osm-raw.json`, tìm tên đúng mà OSM dùng rồi sửa `rules.json`, chỉ đổi tên, không xoá luật.
- Lỗi khác: dừng lại, ghi lỗi vào `PLAN.md`, và báo người điều phối. Không nới lỏng `validateNetwork`.

- [ ] **Bước 5: Viết test dữ liệu thật**

`packages/network/src/hoan-kiem.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import type { Rules } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { loadBasemap, loadNetwork } from './load.ts';
import { validateNetwork } from './validate.ts';

const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const network = loadNetwork(read('network.json'));
const basemap = loadBasemap(read('basemap.json'));
const rules = read('rules.json') as Rules;

describe('mạng đường Hồ Gươm', () => {
  it('hợp lệ theo mọi kiểm tra', () => {
    expect(validateNetwork(network, rules)).toEqual([]);
  });

  it('đủ lớn và có các phố chính quanh hồ', () => {
    const names = new Set(network.edges.map((e) => e.name.normalize('NFC')));
    for (const s of ['Tràng Tiền', 'Đinh Tiên Hoàng', 'Lê Thái Tổ', 'Hàng Khay']) expect(names).toContain(s);
    expect(network.nodes.filter((n) => !n.boundary).length).toBeGreaterThanOrEqual(60);
    expect(network.nodes.filter((n) => n.signal).length).toBeGreaterThanOrEqual(8);
    expect(network.nodes.some((n) => n.boundary)).toBe(true);
  });

  it('nền có Hồ Hoàn Kiếm', () => {
    expect(basemap.features.some((f) => f.properties.name.includes('Hoàn Kiếm'))).toBe(true);
  });

  it('hình dạng mạng không đổi ngoài ý muốn (golden)', () => {
    const summary = {
      nodes: network.nodes.length,
      boundary: network.nodes.filter((n) => n.boundary).length,
      signals: network.nodes.filter((n) => n.signal).length,
      edges: network.edges.length,
      movements: network.movements.length,
      phases: network.phases.length,
      lengthKm: Math.round(network.edges.reduce((s, e) => s + e.lengthM, 0) / 100) / 10,
    };
    expect(summary).toMatchSnapshot();
  });
});
```

Chạy: `pnpm vitest run packages/network/src/hoan-kiem.test.ts`
Mong đợi: PASS. Lần đầu Vitest ghi snapshot vào `packages/network/src/__snapshots__/hoan-kiem.test.ts.snap`. Mở tệp, kiểm các số có hợp lý với dòng thống kê ở bước 4 không.

**Nếu thiếu "Hoàn Kiếm" trong nền:** tìm trong `osm-raw.json` phần tử có tên chứa "Hoàn Kiếm", xem tag của nó là gì. Nếu là tag nước khác `natural=water` (ví dụ `water=lake` trên một relation không có `natural`), thì `isWater` đã bắt được tag `water`. Nếu là tag khác nữa, bổ sung đúng tag đó vào `isWater` trong `basemap.ts`, kèm một ca test trong `build.test.ts`.

- [ ] **Bước 6: Chạy cổng kiểm và commit**

Chạy: `pnpm check`
Mong đợi: xanh.

```bash
git add data/hoan-kiem packages/network
git commit -m "M1: dữ liệu OSM khu Hồ Gươm, mạng đường đã kiểm và golden"
```

---

### Task 8: Xem mạng đường trên MapLibre

**Tệp:**
- Tạo: `apps/web/src/data/hoan-kiem.ts`, `apps/web/src/map/network-geojson.ts`, `apps/web/src/map/NetworkMap.tsx`, `apps/web/src/styles.css`, `apps/web/e2e/network-map.spec.ts`
- Sửa: `apps/web/package.json` (thêm phụ thuộc), `apps/web/src/App.tsx`, `apps/web/src/main.tsx` (import CSS)
- Test: `apps/web/src/map/network-geojson.test.ts`

**Giao diện:**
- Dùng: `loadNetwork`, `loadBasemap` (`@smtf/network`); kiểu `NetworkData`, `Basemap` (`@smtf/shared`).
- Tạo ra:
  - `edgesToGeoJson(net: NetworkData): EdgeCollection`
  - `signalsToGeoJson(net: NetworkData): SignalCollection`
  - `networkStats(net: NetworkData): { interiorNodes: number; signals: number; edges: number; lengthKm: number }`
  - component `<NetworkMap network basemap onSelectEdge />`: phần tử bọc có `data-map-ready="true"` khi bản đồ đã nạp xong
  - các `data-testid`: `stat-nodes`, `stat-signals`, `stat-edges`, `stat-length`

- [ ] **Bước 1: Cài phụ thuộc**

Chạy:
```bash
pnpm --filter @smtf/web add maplibre-gl@^5.23.0 "@smtf/network@workspace:*"
```

- [ ] **Bước 2: Viết test hỏng cho chuyển đổi GeoJSON**

`apps/web/src/map/network-geojson.test.ts`:
```ts
import type { NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { edgesToGeoJson, networkStats, signalsToGeoJson } from './network-geojson.ts';

const net: NetworkData = {
  version: 1, area: 'thu', bbox: [0, 0, 1, 1],
  nodes: [
    { id: 'n1', osmId: 1, lon: 0.1, lat: 0.1, signal: true, boundary: false },
    { id: 'n2', osmId: 2, lon: 0.2, lat: 0.1, signal: false, boundary: false },
    { id: 'n3', osmId: 3, lon: 2, lat: 2, signal: false, boundary: true },
  ],
  edges: [{
    id: '9:0:f', from: 'n1', to: 'n2', osmWayId: 9, name: 'Tràng Tiền', highway: 'secondary',
    lanes: 2, speedKmh: 40, lengthM: 1500, coords: [[0.1, 0.1], [0.2, 0.1]],
  }],
  movements: [], phases: [],
};

describe('network-geojson', () => {
  it('mỗi cạnh thành một LineString kèm thuộc tính', () => {
    const fc = edgesToGeoJson(net);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features[0]).toEqual({
      type: 'Feature',
      properties: { id: '9:0:f', name: 'Tràng Tiền', highway: 'secondary', lanes: 2, speedKmh: 40, lengthM: 1500 },
      geometry: { type: 'LineString', coordinates: [[0.1, 0.1], [0.2, 0.1]] },
    });
  });

  it('chỉ nút có đèn thành điểm', () => {
    expect(signalsToGeoJson(net).features.map((f) => f.properties.id)).toEqual(['n1']);
  });

  it('thống kê không tính nút biên', () => {
    expect(networkStats(net)).toEqual({ interiorNodes: 2, signals: 1, edges: 1, lengthKm: 1.5 });
  });
});
```

Chạy: `pnpm vitest run apps/web`
Mong đợi: FAIL, báo không tìm thấy `./network-geojson.ts`.

- [ ] **Bước 3: Viết mã chuyển đổi**

`apps/web/src/map/network-geojson.ts`:
```ts
import type { NetworkData } from '@smtf/shared';

// Dùng `type` (không dùng `interface`) để gán được vào GeoJSON của MapLibre.
export type EdgeProps = { id: string; name: string; highway: string; lanes: number; speedKmh: number; lengthM: number };
export type EdgeCollection = {
  type: 'FeatureCollection';
  features: Array<{ type: 'Feature'; properties: EdgeProps; geometry: { type: 'LineString'; coordinates: Array<[number, number]> } }>;
};
export type SignalCollection = {
  type: 'FeatureCollection';
  features: Array<{ type: 'Feature'; properties: { id: string }; geometry: { type: 'Point'; coordinates: [number, number] } }>;
};

export function edgesToGeoJson(net: NetworkData): EdgeCollection {
  return {
    type: 'FeatureCollection',
    features: net.edges.map((e) => ({
      type: 'Feature',
      properties: { id: e.id, name: e.name, highway: e.highway, lanes: e.lanes, speedKmh: e.speedKmh, lengthM: e.lengthM },
      geometry: { type: 'LineString', coordinates: e.coords },
    })),
  };
}

export function signalsToGeoJson(net: NetworkData): SignalCollection {
  return {
    type: 'FeatureCollection',
    features: net.nodes.filter((n) => n.signal).map((n) => ({
      type: 'Feature', properties: { id: n.id }, geometry: { type: 'Point', coordinates: [n.lon, n.lat] },
    })),
  };
}

export function networkStats(net: NetworkData): { interiorNodes: number; signals: number; edges: number; lengthKm: number } {
  const lengthM = net.edges.reduce((s, e) => s + e.lengthM, 0);
  return {
    interiorNodes: net.nodes.filter((n) => !n.boundary).length,
    signals: net.nodes.filter((n) => n.signal).length,
    edges: net.edges.length,
    lengthKm: Math.round(lengthM / 100) / 10,
  };
}
```

Chạy: `pnpm vitest run apps/web`
Mong đợi: 3 test PASS.

- [ ] **Bước 4: Viết e2e hỏng**

`apps/web/e2e/network-map.spec.ts`:
```ts
import { expect, test } from '@playwright/test';

test('bản đồ mạng đường Hồ Gươm hiện ra kèm thống kê', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
  expect(Number(await page.getByTestId('stat-signals').innerText())).toBeGreaterThanOrEqual(8);
  expect(Number(await page.getByTestId('stat-nodes').innerText())).toBeGreaterThanOrEqual(60);
  await expect(page.getByText('© OpenStreetMap contributors')).toBeVisible();
  expect(errors).toEqual([]);
});
```

Chạy: `pnpm --filter @smtf/web build && pnpm test:e2e`
Mong đợi: test mới FAIL (chưa có bản đồ); smoke test của M0 vẫn PASS.

- [ ] **Bước 5: Viết nạp dữ liệu, component bản đồ, giao diện**

`apps/web/src/data/hoan-kiem.ts`:
```ts
import { loadBasemap, loadNetwork } from '@smtf/network';
import basemapJson from '../../../../data/hoan-kiem/basemap.json';
import networkJson from '../../../../data/hoan-kiem/network.json';

export const network = loadNetwork(networkJson as unknown);
export const basemap = loadBasemap(basemapJson as unknown);
```

`apps/web/src/map/NetworkMap.tsx`:
```tsx
import type { Basemap, NetworkData } from '@smtf/shared';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { edgesToGeoJson, signalsToGeoJson, type EdgeProps } from './network-geojson.ts';

type Props = { network: NetworkData; basemap: Basemap; onSelectEdge: (edge: EdgeProps) => void };

export function NetworkMap({ network, basemap, onSelectEdge }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const [w, s, e, n] = network.bbox;
    const map = new maplibregl.Map({
      container: container.current,
      style: { version: 8, sources: {}, layers: [{ id: 'nen', type: 'background', paint: { 'background-color': '#f4f1ea' } }] },
      bounds: [[w, s], [e, n]],
      fitBoundsOptions: { padding: 24 },
      attributionControl: false,
    });
    map.addControl(new maplibregl.AttributionControl({ customAttribution: '© OpenStreetMap contributors' }));
    map.on('load', () => {
      map.addSource('nuoc', { type: 'geojson', data: basemap });
      map.addLayer({ id: 'nuoc', type: 'fill', source: 'nuoc', paint: { 'fill-color': '#a9cfe8' } });
      map.addSource('duong', { type: 'geojson', data: edgesToGeoJson(network) });
      map.addLayer({
        id: 'duong', type: 'line', source: 'duong',
        paint: {
          'line-color': ['match', ['get', 'highway'], 'primary', '#c0392b', 'secondary', '#e67e22', 'tertiary', '#d4ac0d', '#7f8c8d'],
          'line-width': ['+', 1, ['get', 'lanes']],
        },
      });
      map.addSource('den', { type: 'geojson', data: signalsToGeoJson(network) });
      map.addLayer({
        id: 'den', type: 'circle', source: 'den',
        paint: { 'circle-radius': 5, 'circle-color': '#27ae60', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 },
      });
      map.on('click', 'duong', (ev) => {
        const f = ev.features?.[0];
        if (f) onSelectEdge(f.properties as EdgeProps);
      });
      setReady(true);
    });
    return () => map.remove();
  }, [network, basemap, onSelectEdge]);

  return <div ref={container} className="map" data-map-ready={ready ? 'true' : 'false'} />;
}
```

`apps/web/src/styles.css`:
```css
html, body, #root { height: 100%; margin: 0; font-family: system-ui, sans-serif; }
.app { display: grid; grid-template-rows: auto 1fr; height: 100%; }
.app header { padding: 8px 16px; border-bottom: 1px solid #ddd; }
.app h1 { font-size: 18px; margin: 0; }
.body { display: grid; grid-template-columns: 1fr 300px; min-height: 0; }
.map { width: 100%; height: 100%; }
aside { padding: 12px 16px; border-left: 1px solid #ddd; overflow: auto; }
dl { display: grid; grid-template-columns: auto auto; gap: 4px 12px; }
dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 720px) { .body { grid-template-columns: 1fr; grid-template-rows: 60vh auto; } aside { border-left: 0; } }
```

Sửa `apps/web/src/main.tsx`: thêm hai dòng import ngay sau import React:
```tsx
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
```

`apps/web/src/App.tsx`:
```tsx
import { PCU } from '@smtf/shared';
import { useCallback, useState } from 'react';
import { basemap, network } from './data/hoan-kiem.ts';
import { NetworkMap } from './map/NetworkMap.tsx';
import { networkStats, type EdgeProps } from './map/network-geojson.ts';

const vi = new Intl.NumberFormat('vi-VN');
const stats = networkStats(network);

export function App() {
  const [edge, setEdge] = useState<EdgeProps | null>(null);
  const onSelectEdge = useCallback((e: EdgeProps) => setEdge(e), []);
  return (
    <div className="app">
      <header><h1>SMTF Hà Nội — Trung tâm mô phỏng</h1></header>
      <div className="body">
        <NetworkMap network={network} basemap={basemap} onSelectEdge={onSelectEdge} />
        <aside>
          <h2>Mạng đường khu Hồ Gươm</h2>
          <dl>
            <dt>Nút giao</dt><dd data-testid="stat-nodes">{stats.interiorNodes}</dd>
            <dt>Nút có đèn</dt><dd data-testid="stat-signals">{stats.signals}</dd>
            <dt>Cạnh có hướng</dt><dd data-testid="stat-edges">{stats.edges}</dd>
            <dt>Tổng chiều dài</dt><dd data-testid="stat-length">{vi.format(stats.lengthKm)} km</dd>
          </dl>
          <h2>Đoạn đang chọn</h2>
          {edge ? (
            <dl>
              <dt>Tên</dt><dd>{edge.name || '(không tên)'}</dd>
              <dt>Cấp đường</dt><dd>{edge.highway}</dd>
              <dt>Số làn</dt><dd>{edge.lanes}</dd>
              <dt>Tốc độ</dt><dd>{edge.speedKmh} km/h</dd>
              <dt>Dài</dt><dd>{vi.format(Math.round(edge.lengthM))} m</dd>
            </dl>
          ) : <p>Bấm vào một đoạn đường để xem chi tiết.</p>}
          <p>Xe máy = {vi.format(PCU.motorbike)} PCU</p>
        </aside>
      </div>
    </div>
  );
}
```

- [ ] **Bước 6: Build và chạy e2e**

Chạy:
```bash
pnpm --filter @smtf/web build
pnpm test:e2e
```
Mong đợi: 2 test e2e PASS.

**Nếu typecheck báo `data` của `addSource` không khớp kiểu GeoJSON:** kiểm lại `network-geojson.ts` có dùng `type` hay không. Không ép kiểu bằng `as any`.

- [ ] **Bước 7: Xem tận mắt**

Chạy `pnpm --filter @smtf/web dev`, mở URL Vite in ra, rồi kiểm ba điều:
- hồ nằm giữa, đường bao quanh, chấm xanh ở các ngã tư có đèn;
- bấm một đoạn đường thì bảng bên hiện tên phố;
- không đoạn nào bị cụt giữa chừng hay nằm lệch khỏi phố.

Chụp một ảnh, lưu `docs/screens/m1-mang-duong.png`.

- [ ] **Bước 8: Cổng kiểm, cập nhật PLAN.md, commit**

Sửa `PLAN.md`:
- dòng M1 thành "Xong";
- thêm mục "Giới hạn đã biết" (nhiều nút có đèn ở ngã tư đường đôi; restriction có `via` là way bị bỏ qua), kèm số liệu thống kê in ra ở task 7.

Chạy: `pnpm check`
Mong đợi: xanh.

```bash
git add apps/web docs/screens PLAN.md pnpm-lock.yaml
git commit -m "M1: xem mạng đường Hồ Gươm trên MapLibre"
```
