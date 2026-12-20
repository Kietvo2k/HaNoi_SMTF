# M2 Lõi mô phỏng — Kế hoạch thực hiện (BẢN NHÁP)

> **Cho agent thực hiện:** BẮT BUỘC dùng skill `superpowers:subagent-driven-development` (khuyên dùng) hoặc `superpowers:executing-plans` để làm từng task. Các bước dùng checkbox (`- [ ]`) để theo dõi.

**Mục tiêu:** dựng gói `@smtf/sim` (engine bước cố định 0,5 s, RNG theo seed, sinh xe theo OD, xe máy/ô tô/buýt, đèn cố định Webster), chạy nó trong `sim.worker` của web, vẽ xe nội suy 60 FPS trên MapLibre, kèm hợp đồng lệnh/sự kiện có kiểu và benchmark tự động.

**Kiến trúc:**
- `packages/sim` là TS thuần, mỗi tệp một bước: biên dịch mạng → đường tĩnh → nhu cầu OD → sinh/chèn xe → bước mô phỏng (chen ngang xe máy, bám xe IDM, qua nút) → đèn Webster → `createSim` → ảnh chụp → sim host (lệnh → `ack`/`error`).
- Trạng thái xe dạng mảng gõ (SoA); mỗi làn giữ danh sách xe sắp theo vị trí; cập nhật xe dẫn đầu trước (xác định, không cần đồng hồ hệ thống).
- `sim.worker` chỉ là vỏ nối `postMessage` với `createSimHost`; mọi logic lệnh nằm trong `@smtf/sim` và test được trong Node.
- Web: client lệnh có Promise theo `reqId`, store Zustand cho thống kê/lỗi, ảnh chụp 10 Hz đi thẳng vào bộ đệm khung hình (không qua React), lớp canvas nội suy 60 FPS.

**Công nghệ:** TypeScript ~6.0.3, Vitest ^5, fast-check 5 (`import * as fc from 'fast-check'`), Node 24 chạy `.ts` trực tiếp, React 19, MapLibre GL ^5.24, Zustand ^5, Playwright ^1.66.

**Điều kiện:** M1 đã gộp (`main` có `packages/network`, `data/hoan-kiem/network.json`: 426 nút trong, 33 nút biên, 793 cạnh, 1145 chuyển động, 28 nút có đèn). Spec: `docs/superpowers/specs/2026-12-20-hanoi-smtf-design.md`, mục 2, 3, 4, 5.2, 5.6, 6, 9 (M2), 10, 11.

**Đã kiểm trước bằng nguyên mẫu:** toàn bộ mã và test trong kế hoạch này đã được chạy thật ngoài repo (`_dieuphoi/m2tmp`) trên dữ liệu thật của `main`: 165 test Vitest xanh, `tsc` và ESLint sạch, `vite build` thành công, 6 e2e Playwright xanh. Số đo tham chiếu: 3.000 xe trong Node ≈ 200× thời gian thật (2,5 ms/bước); trong Worker 3.304 xe, khả năng ≈ 240×, thực chạy 10,00×. Lệch khỏi mã trong kế hoạch phải ghi vào mục "Lệch kế hoạch" của báo cáo.

## Ràng buộc chung

- Mọi ràng buộc của M0/M1 vẫn giữ: TypeScript `~6.0.3`; tệp mã dưới 300 dòng (ESLint `max-lines`); import tương đối ghi đuôi `.ts`/`.tsx`; không `enum`, `namespace`, tham số thuộc tính lớp; TS strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`; chữ hiển thị và thông báo lỗi tiếng Việt có dấu; UTF-8, LF; chỉ commit khi `pnpm check` xanh.
- `packages/sim/src` (trừ `*.test.ts`) không import `node:*`, React, MapLibre, Zustand; không dùng `window`, `document`, `self`, `fetch`, `performance`, `setTimeout`, `setInterval`, `Math.random`, `Date.now`. Task 2 thêm luật ESLint chặn đúng các thứ này. Đồng hồ được truyền vào (`now`, `HostClock`).
- Chiều phụ thuộc: `@smtf/shared` ← `@smtf/network` ← `@smtf/sim` ← `apps/web`. `@smtf/sim` dùng `@smtf/network` chỉ trong test và script (`loadNetwork`).
- fast-check 5 không có default export: `import * as fc from 'fast-check'`.
- Test đọc JSON dữ liệu bằng `import x from '../../../../data/...json' with { type: 'json' }` (như `hoan-kiem.test.ts` của M1); web import JSON không cần `with`.
- `dt = 0,5 s`; thời gian sim = số bước × 0,5 (đúng tuyệt đối). Mọi ngẫu nhiên đi qua `Rng` theo seed.
- Không hạ ngưỡng benchmark, không sửa snapshot golden mà không ghi lý do, không `skip`/`only`.
- Commit message tiếng Việt, dòng cuối là dòng `Co-Authored-By` của agent làm (theo `_dieuphoi/rules.md`).

## Cấu trúc tệp

| Tệp | Trách nhiệm | Task |
|---|---|---|
| `packages/shared/src/sim-protocol.ts` | Kiểu lệnh, sự kiện, mã lỗi, `SimStats`, hằng ảnh chụp | 1 |
| `packages/shared/src/sim-protocol-parse.ts` | `parseEnvelope`: kiểm thông điệp thô, trả mã lỗi | 1 |
| `packages/shared/src/local-frame.ts` | Khung toạ độ mét cục bộ (sim ↔ web) | 1 |
| `packages/sim/src/engine/params.ts` | DT, tham số loại xe, hằng đèn, khe chen, phạt rẽ | 2 |
| `packages/sim/src/engine/rng.ts`, `hash.ts` | mulberry32 theo seed; FNV-1a | 2 |
| `packages/sim/src/vehicles/store.ts` | Kho xe SoA, cấp slot LIFO | 2 |
| `packages/sim/src/engine/network.ts` | `compileNetwork`: chỉ số, làn, hình học cục bộ | 3 |
| `packages/sim/src/routing/static-route.ts` | Dijkstra đồ thị cạnh + phạt rẽ, bảng tuyến | 3 |
| `packages/sim/src/testing/grid-network.ts` | Lưới tổng hợp cho test/golden | 3 |
| `packages/sim/src/vehicles/idm.ts` | IDM + cập nhật đạn đạo | 4 |
| `packages/sim/src/vehicles/motorbike.ts` | Chiếm chỗ nửa làn, khoảng trống, khe chen | 4 |
| `packages/sim/src/signals/webster.ts` | C₀ = (1,5L + 5)/(1 − Y), chia xanh | 5 |
| `packages/sim/src/signals/cluster.ts` | Gộp nút đèn sát nhau thành bộ điều khiển | 5 |
| `packages/sim/src/signals/fixed-plan.ts` | y tới hạn, kế hoạch cố định, trạng thái đèn theo t | 5 |
| `packages/sim/src/demand/scenario.ts` | Định dạng kịch bản, 4 cửa theo hướng | 6 |
| `packages/sim/src/demand/demand.ts` | Biên dịch OD → dòng Poisson + tuyến + lưu lượng | 6 |
| `data/hoan-kiem/scenarios/*.json` | 3 kịch bản OD có ghi nguồn | 6 |
| `packages/sim/src/engine/state.ts`, `lanes.ts` | Trạng thái động; làn sắp theo (pos, id) | 7 |
| `packages/sim/src/engine/spawner.ts`, `prefill.ts` | Sinh xe, chèn vào cửa, nạp sẵn | 7 |
| `packages/sim/src/engine/invariants.ts` | Bảo toàn, không xuyên nhau, nhất quán làn | 7 |
| `packages/sim/src/engine/downstream.ts` | Chỗ trống đầu cạnh kế tiếp | 8 |
| `packages/sim/src/engine/lane-pass.ts` | Bám xe + qua nút + ra khỏi khu | 8 |
| `packages/sim/src/engine/lateral-pass.ts` | Xe máy chen ngang | 8 |
| `packages/sim/src/engine/step.ts` | Một bước dt | 8 |
| `packages/sim/src/signals/system.ts` | Đèn cả mạng từ OD, trạng thái theo chuyển động | 9 |
| `packages/sim/src/engine/state-hash.ts`, `sim.ts` | Hash trạng thái; `createSim` | 9 |
| `packages/sim/src/bench/perf.ts`, `scripts/bench-perf.ts` | Benchmark 3.000 xe | 9 |
| `packages/sim/src/engine/snapshot.ts` | Ảnh chụp Float32Array | 10 |
| `packages/sim/src/host/sim-host.ts` | Lệnh → ack/error, vòng 10 Hz, thống kê | 10 |
| `apps/web/src/sim/sim-client.ts`, `sim-state.ts`, `store.ts` | Client lệnh; reducer; store Zustand | 11 |
| `apps/web/src/sim/frames.ts`, `projector.ts` | Nội suy khung hình; mét → pixel | 11 |
| `apps/web/src/sim/sim.worker.ts`, `useSim.ts`, `debug-hook.ts` | Worker; hook React; cửa kiểm thử `?debug` | 12 |
| `apps/web/src/sim/VehicleLayer.tsx`, `SimControls.tsx` | Lớp canvas vẽ xe; bảng điều khiển | 12 |

## Điều phối: phụ thuộc và chạy song song

```
Đợt 1:  T1 ─┐            T2 ─────────────┬──────────┬──────────┐
            │                            │          │          │
Đợt 2:      ├──────────▶ T3 (T1,T2)      T4 (T2)    T5 (T2)    T11 (T1; sau khi T2 đã gộp vì lockfile)
            │            │               │          │          │
Đợt 3:      │            T6 (T3)         │          │          │
            │            │               │          │          │
Đợt 4:      │            T7 (T4,T6) ◀────┘          │          │
            │            │                          │          │
Đợt 5:      │            T8 (T7)                    │          │
            │            │                          │          │
Đợt 6:      │            T9 (T5,T8) ◀───────────────┘          │
            │            │                                     │
Đợt 7:      └──────────▶ T10 (T1,T9)                           │
                         │                                     │
Đợt 8:                   T12 (T10,T11) ◀───────────────────────┘
```

| Task | Phụ thuộc (phải gộp trước) | Chạy song song được với | Tệp dùng chung cần lưu ý |
|---|---|---|---|
| 1 Hợp đồng lệnh/sự kiện | — | 2 | `packages/shared/src/index.ts` (chỉ task 1 sửa) |
| 2 Khung `@smtf/sim` | — | 1 | `eslint.config.js`, `pnpm-lock.yaml`, `packages/sim/src/index.ts` (tạo) |
| 3 Biên dịch mạng, đường tĩnh, lưới | 1, 2 | 4, 5, 11 | — |
| 4 IDM, khe chen | 2 | 3, 5, 11 | — |
| 5 Đèn Webster | 2 | 3, 4, 6, 7, 8, 11 | — |
| 6 Kịch bản OD | 3 | 4, 5, 11 | — |
| 7 Trạng thái, sinh xe | 4, 6 | 5, 11 | — |
| 8 Bước mô phỏng | 7 | 5, 11 | — |
| 9 `createSim`, hash, benchmark | 5, 8 | 11 | — |
| 10 Ảnh chụp, sim host | 1, 9 | 11 | `packages/sim/src/index.ts` (viết lại đầy đủ) |
| 11 Client, store, nội suy | 1 (và 2 đã gộp) | 3–10 | `apps/web/package.json`, `pnpm-lock.yaml` |
| 12 Worker, lớp vẽ, UI, e2e | 10, 11 | — | `App.tsx`, `NetworkMap.tsx`, `styles.css`, `vite.config.ts`, `apps/web/package.json`, `pnpm-lock.yaml`, `PLAN.md` |

- Đường găng: T2 → T3 → T6 → T7 → T8 → T9 → T10 → T12 (8 task nối tiếp). T1, T4, T5, T11 chạy kèm bên cạnh.
- Không hai task song song nào sửa chung tệp. `pnpm-lock.yaml` chỉ đổi ở T2, T11, T12: T11 bắt đầu sau khi T2 đã gộp; T12 chạy cuối.
- `packages/sim/src/index.ts` chỉ T2 (tạo, 3 dòng) và T10 (viết lại đầy đủ) đụng tới. Các task khác import tương đối, không sửa index.
- Ước lượng công: T1–T8, T10, T11 mỗi task 30–50 phút; T9 và T12 nặng nhất (≈ 60 phút), nên giao cho Opus/Sonnet nếu còn quota.

---

### Task 1: Hợp đồng lệnh/sự kiện và khung toạ độ cục bộ trong `@smtf/shared`

**Tệp:**
- Tạo: `packages/shared/src/sim-protocol.ts`, `packages/shared/src/sim-protocol-parse.ts`, `packages/shared/src/local-frame.ts`
- Sửa: `packages/shared/src/index.ts`
- Test: `packages/shared/src/sim-protocol.test.ts`

**Giao diện:**
- Dùng: `VehicleClass` (M0).
- Tạo ra (export qua `@smtf/shared`):
  - `VEHICLE_CLASSES = ['motorbike', 'car', 'bus']` (mã loại xe = chỉ số), `SNAPSHOT_STRIDE = 6`, `SNAPSHOT_HZ = 10`
  - `type SimCommand` (13 lệnh spec mục 3.3), `SimCommandType`, `SIM_COMMAND_TYPES`, `CommandEnvelope { reqId; cmd }`
  - `type SimErrorCode = 'BAD_MESSAGE' | 'BAD_ARGUMENT' | 'UNKNOWN_SCENARIO' | 'NO_SCENARIO' | 'NOT_IMPLEMENTED' | 'INTERNAL'`
  - `SimEvent` = `ack | error | ready | scenarioLoaded | snapshot | stats`; `SimStats`, `ScenarioInfo`, `ScenarioSummary`, `SimSpeed = 1 | 5 | 10`, `SignalMode`
  - `parseEnvelope(raw: unknown): ParseResult`
  - `M_PER_DEG_LAT`, `type Origin = readonly [number, number]`, `lonLatToLocal(origin, lon, lat): [x, y]`, `localToLonLat(origin, x, y): [lon, lat]`

- [ ] **Bước 1: Viết test hỏng**

`packages/shared/src/sim-protocol.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { localToLonLat, lonLatToLocal } from './local-frame.ts';
import { SIM_COMMAND_TYPES, VEHICLE_CLASSES, type SimCommand, type SimCommandType } from './sim-protocol.ts';
import { parseEnvelope } from './sim-protocol-parse.ts';

// Record theo SimCommandType: thiếu lệnh nào thì typecheck hỏng.
const VALID: Record<SimCommandType, SimCommand> = {
  setScenario: { type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 42 },
  setSignalMode: { type: 'setSignalMode', mode: 'fixed' },
  setPhase: { type: 'setPhase', node: 'n1', phaseId: 'n1:A', durationS: 30 },
  closeEdge: { type: 'closeEdge', edgeId: '1:0:f' },
  openEdge: { type: 'openEdge', edgeId: '1:0:f' },
  spawnEmergency: { type: 'spawnEmergency', fromNode: 'n1', toNode: 'n2' },
  setGuidanceShare: { type: 'setGuidanceShare', share: 0.3 },
  setAntiHerding: { type: 'setAntiHerding', enabled: true },
  setGating: { type: 'setGating', enabled: false },
  play: { type: 'play' },
  pause: { type: 'pause' },
  step: { type: 'step', count: 1 },
  setSpeed: { type: 'setSpeed', speed: 10 },
};

const INVALID: Record<SimCommandType, Record<string, unknown>> = {
  setScenario: { type: 'setScenario', scenarioId: '', seed: 1 },
  setSignalMode: { type: 'setSignalMode', mode: 'turbo' },
  setPhase: { type: 'setPhase', node: 'n1', phaseId: 'n1:A', durationS: 0 },
  closeEdge: { type: 'closeEdge' },
  openEdge: { type: 'openEdge', edgeId: 5 },
  spawnEmergency: { type: 'spawnEmergency', fromNode: 'n1' },
  setGuidanceShare: { type: 'setGuidanceShare', share: 1.5 },
  setAntiHerding: { type: 'setAntiHerding', enabled: 'yes' },
  setGating: { type: 'setGating' },
  play: { type: 'play' },
  pause: { type: 'pause' },
  step: { type: 'step', count: 0 },
  setSpeed: { type: 'setSpeed', speed: 3 },
};

describe('hợp đồng lệnh', () => {
  it('có đủ 13 lệnh của spec mục 3.3, không trùng', () => {
    expect(SIM_COMMAND_TYPES).toEqual([
      'setScenario', 'setSignalMode', 'setPhase', 'closeEdge', 'openEdge', 'spawnEmergency',
      'setGuidanceShare', 'setAntiHerding', 'setGating', 'play', 'pause', 'step', 'setSpeed',
    ]);
    expect(new Set(SIM_COMMAND_TYPES).size).toBe(13);
  });

  it('mã loại xe trong ảnh chụp theo thứ tự xe máy, ô tô, buýt', () => {
    expect(VEHICLE_CLASSES).toEqual(['motorbike', 'car', 'bus']);
  });

  it.each(SIM_COMMAND_TYPES)('nhận lệnh %s hợp lệ', (type) => {
    const r = parseEnvelope({ reqId: 7, cmd: VALID[type] });
    expect(r).toEqual({ ok: true, env: { reqId: 7, cmd: VALID[type] } });
  });

  it.each(SIM_COMMAND_TYPES.filter((t) => t !== 'play' && t !== 'pause'))('từ chối tham số sai của %s bằng BAD_ARGUMENT', (type) => {
    const r = parseEnvelope({ reqId: 3, cmd: INVALID[type] });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r).toMatchObject({ reqId: 3, cmd: type, code: 'BAD_ARGUMENT' });
      expect(r.message.length).toBeGreaterThan(5);
    }
  });

  it('thông điệp sai dạng trả BAD_MESSAGE, giữ reqId nếu đọc được', () => {
    expect(parseEnvelope(null)).toMatchObject({ ok: false, reqId: null, code: 'BAD_MESSAGE' });
    expect(parseEnvelope({ cmd: { type: 'play' } })).toMatchObject({ ok: false, reqId: null, code: 'BAD_MESSAGE' });
    expect(parseEnvelope({ reqId: -1, cmd: { type: 'play' } })).toMatchObject({ ok: false, reqId: null, code: 'BAD_MESSAGE' });
    expect(parseEnvelope({ reqId: 9, cmd: 'play' })).toMatchObject({ ok: false, reqId: 9, code: 'BAD_MESSAGE' });
    expect(parseEnvelope({ reqId: 9, cmd: { type: 'fly' } })).toMatchObject({
      ok: false, reqId: 9, cmd: null, code: 'BAD_MESSAGE', message: 'Lệnh không có trong hợp đồng: fly',
    });
  });
});

describe('khung toạ độ cục bộ', () => {
  const origin = [105.8455, 21.0235] as const;
  it('gốc là (0, 0); 0,001 độ vĩ ≈ 111,32 m', () => {
    expect(lonLatToLocal(origin, 105.8455, 21.0235)).toEqual([0, 0]);
    expect(lonLatToLocal(origin, 105.8455, 21.0245)[1]).toBeCloseTo(111.32, 6);
  });
  it('hàm ngược trả lại đúng điểm', () => {
    const [x, y] = lonLatToLocal(origin, 105.852, 21.03);
    const [lon, lat] = localToLonLat(origin, x, y);
    expect(lon).toBeCloseTo(105.852, 10);
    expect(lat).toBeCloseTo(21.03, 10);
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/shared/src/sim-protocol.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./local-frame.ts`.

- [ ] **Bước 3: Viết mã**

`packages/shared/src/local-frame.ts`:
```ts
// Khung toạ độ phẳng cục bộ (mét, x hướng Đông, y hướng Bắc) quanh một gốc [lon, lat].
// Sim dùng để tính vị trí xe trong ảnh chụp; web dùng hàm ngược để vẽ lên bản đồ.
export const M_PER_DEG_LAT = 111_320;
export type Origin = readonly [number, number];

const cosLat = (lat: number): number => Math.cos((lat * Math.PI) / 180);

export function lonLatToLocal(origin: Origin, lon: number, lat: number): [number, number] {
  return [(lon - origin[0]) * M_PER_DEG_LAT * cosLat(origin[1]), (lat - origin[1]) * M_PER_DEG_LAT];
}

export function localToLonLat(origin: Origin, x: number, y: number): [number, number] {
  return [origin[0] + x / (M_PER_DEG_LAT * cosLat(origin[1])), origin[1] + y / M_PER_DEG_LAT];
}
```

`packages/shared/src/sim-protocol.ts`:
```ts
import type { VehicleClass } from './pcu.ts';

// Hợp đồng giữa UI và sim.worker (spec mục 3.3). Đổi tệp này phải sửa cả spec.

/** Mã loại xe trong ảnh chụp = chỉ số trong mảng này. */
export const VEHICLE_CLASSES: readonly VehicleClass[] = Object.freeze(['motorbike', 'car', 'bus']);
/** Mỗi xe trong ảnh chụp chiếm 6 số Float32: id, x (m), y (m), hướng (rad, 0 = Đông, ngược chiều kim đồng hồ), mã loại xe, tốc độ (m/s). */
export const SNAPSHOT_STRIDE = 6;
export const SNAPSHOT_HZ = 10;

export type SimSpeed = 1 | 5 | 10;
export type SignalMode = 'fixed' | 'actuated' | 'max-pressure';

export type SimCommand =
  | { type: 'setScenario'; scenarioId: string; seed: number }
  | { type: 'setSignalMode'; mode: SignalMode }
  | { type: 'setPhase'; node: string; phaseId: string; durationS: number }
  | { type: 'closeEdge'; edgeId: string }
  | { type: 'openEdge'; edgeId: string }
  | { type: 'spawnEmergency'; fromNode: string; toNode: string }
  | { type: 'setGuidanceShare'; share: number }
  | { type: 'setAntiHerding'; enabled: boolean }
  | { type: 'setGating'; enabled: boolean }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'step'; count: number }
  | { type: 'setSpeed'; speed: SimSpeed };

export type SimCommandType = SimCommand['type'];

/** Đủ 13 lệnh của spec mục 3.3, đúng thứ tự spec. */
export const SIM_COMMAND_TYPES: readonly SimCommandType[] = Object.freeze([
  'setScenario', 'setSignalMode', 'setPhase', 'closeEdge', 'openEdge', 'spawnEmergency',
  'setGuidanceShare', 'setAntiHerding', 'setGating', 'play', 'pause', 'step', 'setSpeed',
]);

export interface CommandEnvelope { reqId: number; cmd: SimCommand }

export type SimErrorCode =
  | 'BAD_MESSAGE'      // thông điệp không đúng dạng { reqId, cmd } hoặc lệnh lạ
  | 'BAD_ARGUMENT'     // đúng lệnh nhưng tham số sai
  | 'UNKNOWN_SCENARIO' // không có kịch bản này
  | 'NO_SCENARIO'      // chưa nạp kịch bản
  | 'NOT_IMPLEMENTED'  // lệnh có trong hợp đồng nhưng thuộc mốc sau
  | 'INTERNAL';        // lỗi trong sim; luôn kèm thông báo

export interface ScenarioSummary { id: string; name: string }

export interface ScenarioInfo {
  id: string;
  name: string;
  seed: number;
  vehiclesPerHour: number;
  signalControllers: number;
  origin: [number, number]; // gốc khung toạ độ cục bộ của ảnh chụp [lon, lat]
}

export interface SimStats {
  simTimeS: number;
  steps: number;
  active: number;          // xe đang trên mạng
  pending: number;         // xe đã sinh, đang chờ vào cửa
  spawned: number;
  arrived: number;
  avgTripS: number | null;
  capacityX: number | null; // bội số thời gian thật tối đa đo được (thời gian sim / thời gian tính)
  achievedX: number | null; // bội số thời gian thật đang chạy thực tế
  speed: SimSpeed;
  running: boolean;
  hash: string;             // FNV-1a trạng thái, để kiểm xác định
}

export type SimEvent =
  | { type: 'ack'; reqId: number; cmd: SimCommandType }
  | { type: 'error'; reqId: number | null; cmd: SimCommandType | null; code: SimErrorCode; message: string }
  | { type: 'ready'; scenarios: ScenarioSummary[] }
  | { type: 'scenarioLoaded'; info: ScenarioInfo }
  | { type: 'snapshot'; simTimeS: number; count: number; buf: Float32Array }
  | { type: 'stats'; stats: SimStats };
```

`packages/shared/src/sim-protocol-parse.ts`:
```ts
import { SIM_COMMAND_TYPES, type CommandEnvelope, type SimCommand, type SimCommandType } from './sim-protocol.ts';

export type ParseResult =
  | { ok: true; env: CommandEnvelope }
  | { ok: false; reqId: number | null; cmd: SimCommandType | null; code: 'BAD_MESSAGE' | 'BAD_ARGUMENT'; message: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): boolean => typeof v === 'string' && v.length > 0;
const numIn = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const intIn = (v: unknown, min: number, max: number): boolean => Number.isInteger(v) && numIn(v, min, max);

// null nếu tham số hợp lệ; nếu không, trả thông báo lỗi tiếng Việt.
function argProblem(c: Obj, type: SimCommandType): string | null {
  switch (type) {
    case 'setScenario':
      return isText(c.scenarioId) && intIn(c.seed, 0, 0xffff_ffff) ? null : 'setScenario cần scenarioId (chuỗi) và seed (số nguyên 0..4294967295)';
    case 'setSignalMode':
      return ['fixed', 'actuated', 'max-pressure'].includes(c.mode as string) ? null : 'setSignalMode cần mode là fixed, actuated hoặc max-pressure';
    case 'setPhase':
      return isText(c.node) && isText(c.phaseId) && numIn(c.durationS, 1, 600) ? null : 'setPhase cần node, phaseId và durationS trong 1..600 giây';
    case 'closeEdge':
    case 'openEdge':
      return isText(c.edgeId) ? null : `${type} cần edgeId`;
    case 'spawnEmergency':
      return isText(c.fromNode) && isText(c.toNode) ? null : 'spawnEmergency cần fromNode và toNode';
    case 'setGuidanceShare':
      return numIn(c.share, 0, 1) ? null : 'setGuidanceShare cần share trong 0..1';
    case 'setAntiHerding':
    case 'setGating':
      return typeof c.enabled === 'boolean' ? null : `${type} cần enabled là true hoặc false`;
    case 'play':
    case 'pause':
      return null;
    case 'step':
      return intIn(c.count, 1, 1000) ? null : 'step cần count nguyên 1..1000';
    case 'setSpeed':
      return c.speed === 1 || c.speed === 5 || c.speed === 10 ? null : 'setSpeed cần speed là 1, 5 hoặc 10';
  }
}

export function parseEnvelope(raw: unknown): ParseResult {
  if (!isObj(raw)) {
    return { ok: false, reqId: null, cmd: null, code: 'BAD_MESSAGE', message: 'Thông điệp phải là object { reqId, cmd }' };
  }
  if (!intIn(raw.reqId, 0, Number.MAX_SAFE_INTEGER)) {
    return { ok: false, reqId: null, cmd: null, code: 'BAD_MESSAGE', message: 'Thiếu reqId (số nguyên ≥ 0)' };
  }
  const reqId = raw.reqId as number;
  const c = raw.cmd;
  if (!isObj(c) || typeof c.type !== 'string') {
    return { ok: false, reqId, cmd: null, code: 'BAD_MESSAGE', message: 'Thiếu cmd.type' };
  }
  const type = SIM_COMMAND_TYPES.find((t) => t === c.type);
  if (type === undefined) {
    return { ok: false, reqId, cmd: null, code: 'BAD_MESSAGE', message: `Lệnh không có trong hợp đồng: ${c.type}` };
  }
  const problem = argProblem(c, type);
  if (problem !== null) return { ok: false, reqId, cmd: type, code: 'BAD_ARGUMENT', message: problem };
  return { ok: true, env: { reqId, cmd: c as unknown as SimCommand } };
}
```

Thêm vào cuối `packages/shared/src/index.ts`:
```ts
export { M_PER_DEG_LAT, localToLonLat, lonLatToLocal, type Origin } from './local-frame.ts';
export {
  SIM_COMMAND_TYPES, SNAPSHOT_HZ, SNAPSHOT_STRIDE, VEHICLE_CLASSES,
  type CommandEnvelope, type ScenarioInfo, type ScenarioSummary, type SignalMode, type SimCommand,
  type SimCommandType, type SimErrorCode, type SimEvent, type SimSpeed, type SimStats,
} from './sim-protocol.ts';
export { parseEnvelope, type ParseResult } from './sim-protocol-parse.ts';
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/shared && pnpm typecheck && pnpm lint`
Mong đợi: `sim-protocol.test.ts` 29 test PASS (cùng 8 test cũ của shared); typecheck và lint sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/shared
git commit -m "M2: hợp đồng lệnh/sự kiện có kiểu và khung toạ độ cục bộ"
```

---

### Task 2: Khung gói `@smtf/sim`: RNG theo seed, hash FNV-1a, tham số, kho xe

**Tệp:**
- Tạo: `packages/sim/package.json`, `packages/sim/tsconfig.json`, `packages/sim/src/index.ts`, `packages/sim/src/engine/params.ts`, `packages/sim/src/engine/rng.ts`, `packages/sim/src/engine/hash.ts`, `packages/sim/src/vehicles/store.ts`
- Sửa: `eslint.config.js` (thêm khối luật cho `packages/sim/src`), `pnpm-lock.yaml`
- Test: `packages/sim/src/engine/core.test.ts`

**Giao diện:**
- Dùng: `Turn` (`@smtf/shared`); `VEHICLE_CLASSES` chỉ trong test (nên làm sau hoặc cùng lúc Task 1; nếu Task 1 chưa gộp, tạm bỏ ca test "mã loại xe khớp hợp đồng" rồi thêm lại khi gộp — ghi vào báo cáo).
- Tạo ra:
  - `DT = 0.5`; `CLS_MOTORBIKE = 0`, `CLS_CAR = 1`, `CLS_BUS = 2`; `interface ClassParams`; `CLASS_PARAMS`
  - `LIGHT_RED = 0`, `LIGHT_YELLOW = 1`, `LIGHT_GREEN = 2`, `YELLOW_S = 3`, `ALL_RED_S = 1`, `SAT_FLOW_PCU_PER_LANE_H = 1800`
  - `MAX_DECEL`, `STOP_EPS_M`, `MIN_GAP_M`, `KHE_CHEN_MIN_GAIN_M`, `KHE_CHEN_COOLDOWN_S`, `KHE_CHEN_LOOK_M`, `LANE_WIDTH_M`, `TURN_PENALTY_S`
  - `interface Rng { s }`, `createRng(seed)`, `rngNext(r)`, `rngInt(r, n)`, `rngExp(r, ratePerS)`
  - `fnv1a32(bytes)`, `hashFloat64(values): string` (8 ký tự hex)
  - `interface VehicleStore` (các mảng `alive, id, cls, sub, edge, lane, route, step, mark, pos, speed, v0f, spawnT, lastLc`), `createStore(cap?)`, `allocSlot(s)`, `freeSlot(s, i)`

- [ ] **Bước 1: Tạo package và luật ESLint**

`packages/sim/package.json`:
```json
{
  "name": "@smtf/sim",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "typecheck": "tsc -p tsconfig.json",
    "bench": "node scripts/bench-perf.ts"
  },
  "dependencies": {
    "@smtf/network": "workspace:*",
    "@smtf/shared": "workspace:*"
  }
}
```

`packages/sim/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "scripts"]
}
```

`packages/sim/src/index.ts` (task 10 viết lại đầy đủ):
```ts
export * from './engine/params.ts';
export * from './engine/rng.ts';
export * from './engine/hash.ts';
```

Thêm vào mảng `defineConfig([...])` của `eslint.config.js`, sau khối có `max-lines`:
```js
  {
    // packages/sim là TS thuần (spec mục 3.1): không DOM, React, Node hay mạng; không lấy giờ hệ thống hay số ngẫu nhiên ngoài RNG theo seed.
    files: ['packages/sim/src/**/*.ts'],
    ignores: ['packages/sim/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['node:*', 'react', 'react-dom', 'maplibre-gl', 'zustand'], message: 'packages/sim phải là TS thuần: không DOM, React, Node hay mạng.' }] }],
      'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'self', 'fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'performance', 'setTimeout', 'setInterval', 'requestAnimationFrame'],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Dùng RNG theo seed (engine/rng.ts).' }, { object: 'Date', property: 'now', message: 'Sim không đọc giờ hệ thống.' }],
    },
  },
```

Chạy: `pnpm install`
Mong đợi: lockfile thêm importer `packages/sim`.

- [ ] **Bước 2: Viết test hỏng**

`packages/sim/src/engine/core.test.ts`:
```ts
import { VEHICLE_CLASSES } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { allocSlot, createStore, freeSlot } from '../vehicles/store.ts';
import { fnv1a32, hashFloat64 } from './hash.ts';
import { CLASS_PARAMS, CLS_BUS, CLS_CAR, CLS_MOTORBIKE, DT, YELLOW_S, ALL_RED_S } from './params.ts';
import { createRng, rngExp, rngInt, rngNext } from './rng.ts';

describe('rng mulberry32', () => {
  it('khớp giá trị vàng tính trước', () => {
    const r = createRng(1);
    expect([rngNext(r), rngNext(r), rngNext(r)]).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
    expect(r.s).toBe(1199730144);
    expect(rngNext(createRng(42))).toBe(0.6011037519201636);
  });

  it('cùng seed cùng dãy, khác seed khác dãy', () => {
    const a = createRng(7);
    const b = createRng(7);
    const c = createRng(8);
    const xs = Array.from({ length: 100 }, () => rngNext(a));
    expect(Array.from({ length: 100 }, () => rngNext(b))).toEqual(xs);
    expect(Array.from({ length: 100 }, () => rngNext(c))).not.toEqual(xs);
  });

  it('giá trị trong [0, 1), trung bình ≈ 0,5; rngInt trong [0, n)', () => {
    const r = createRng(3);
    let sum = 0;
    for (let i = 0; i < 20_000; i++) {
      const u = rngNext(r);
      expect(u >= 0 && u < 1).toBe(true);
      sum += u;
    }
    expect(sum / 20_000).toBeCloseTo(0.5, 1);
    for (let i = 0; i < 1000; i++) {
      const k = rngInt(r, 3);
      expect([0, 1, 2]).toContain(k);
    }
  });

  it('rngExp có trung bình 1/cường độ', () => {
    const r = createRng(5);
    let sum = 0;
    for (let i = 0; i < 20_000; i++) sum += rngExp(r, 2);
    expect(sum / 20_000).toBeCloseTo(0.5, 1);
  });

  it('từ chối seed và tham số sai', () => {
    expect(() => createRng(-1)).toThrow('Seed không hợp lệ');
    expect(() => createRng(1.5)).toThrow('Seed không hợp lệ');
    expect(() => rngInt(createRng(1), 0)).toThrow('rngInt');
    expect(() => rngExp(createRng(1), 0)).toThrow('rngExp');
  });
});

describe('FNV-1a', () => {
  it('khớp vector chuẩn', () => {
    const enc = new TextEncoder();
    expect(fnv1a32(enc.encode(''))).toBe(0x811c9dc5);
    expect(fnv1a32(enc.encode('a'))).toBe(0xe40c292c);
    expect(fnv1a32(enc.encode('foobar'))).toBe(0xbf9cf968);
  });

  it('băm Float64Array ra 8 ký tự hex, phân biệt -0 và 0', () => {
    expect(hashFloat64(new Float64Array([1.5, -2]))).toBe('1acec100');
    expect(hashFloat64(new Float64Array([0]))).toBe('9be17165');
    expect(hashFloat64(new Float64Array([-0]))).toBe('1be23ae5');
  });
});

describe('tham số', () => {
  it('DT = 0,5 s; mã loại xe khớp hợp đồng ảnh chụp', () => {
    expect(DT).toBe(0.5);
    expect(VEHICLE_CLASSES[CLS_MOTORBIKE]).toBe('motorbike');
    expect(VEHICLE_CLASSES[CLS_CAR]).toBe('car');
    expect(VEHICLE_CLASSES[CLS_BUS]).toBe('bus');
    expect(CLASS_PARAMS).toHaveLength(3);
  });

  it('xe máy ngắn hơn, sát hơn, chỉ chiếm nửa làn; vàng + đỏ toàn phần = 4 s', () => {
    const [mb, car, bus] = CLASS_PARAMS;
    expect(mb!.lengthM + mb!.s0).toBeLessThan((car!.lengthM + car!.s0) / 2);
    expect(mb!.fullWidth).toBe(false);
    expect(car!.fullWidth && bus!.fullWidth).toBe(true);
    expect(YELLOW_S + ALL_RED_S).toBe(4);
  });
});

describe('kho xe', () => {
  it('cấp slot nhỏ nhất trước, dùng lại slot vừa trả', () => {
    const s = createStore(4);
    expect([allocSlot(s), allocSlot(s), allocSlot(s)]).toEqual([0, 1, 2]);
    freeSlot(s, 1);
    expect(s.count).toBe(2);
    expect(allocSlot(s)).toBe(1);
  });

  it('tự nhân đôi khi đầy, giữ nguyên dữ liệu cũ', () => {
    const s = createStore(2);
    const a = allocSlot(s);
    s.pos[a] = 12.5;
    s.sub[a] = -1;
    allocSlot(s);
    expect(allocSlot(s)).toBe(2);
    expect(s.cap).toBe(4);
    expect(s.pos[a]).toBe(12.5);
    expect(s.sub[a]).toBe(-1);
    expect(s.lastLc[3]).toBe(-Infinity);
    expect(allocSlot(s)).toBe(3);
  });

  it('trả slot không có xe thì ném lỗi', () => {
    expect(() => freeSlot(createStore(2), 0)).toThrow('Slot 0 không có xe');
  });
});
```

Giá trị vàng của RNG và FNV-1a đã tính sẵn bằng chính mã ở bước 4 (vector FNV-1a "", "a", "foobar" là vector chuẩn).

- [ ] **Bước 3: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim`
Mong đợi: FAIL, báo không tìm thấy `../vehicles/store.ts`.

- [ ] **Bước 4: Viết mã**

`packages/sim/src/engine/params.ts`:
```ts
import type { Turn } from '@smtf/shared';

// Bước thời gian cố định (spec mục 3.1). Thời gian sim = số bước × DT (0,5 là luỹ thừa của 2 nên đúng tuyệt đối).
export const DT = 0.5;

// Mã loại xe: khớp VEHICLE_CLASSES của @smtf/shared (xe máy, ô tô, buýt).
export const CLS_MOTORBIKE = 0;
export const CLS_CAR = 1;
export const CLS_BUS = 2;

export interface ClassParams {
  lengthM: number;     // chiều dài thân xe
  s0: number;          // khoảng cách tối thiểu khi đứng yên (IDM)
  headwayS: number;    // khoảng thời gian an toàn T (IDM)
  accel: number;       // gia tốc tối đa a (m/s²)
  decel: number;       // giảm tốc thoải mái b (m/s²)
  speedFactor: number; // vận tốc mong muốn = tốc độ cạnh × hệ số này × hệ số riêng từng xe
  fullWidth: boolean;  // chiếm cả bề rộng làn; xe máy chỉ chiếm nửa làn (2 xe máy đi song song)
}

// Thứ tự theo mã loại xe. Tham số là giả định ban đầu, hiệu chỉnh sau bằng benchmark (xem mục Giả định).
export const CLASS_PARAMS: readonly ClassParams[] = Object.freeze([
  Object.freeze({ lengthM: 1.9, s0: 0.8, headwayS: 0.9, accel: 1.6, decel: 2.5, speedFactor: 0.9, fullWidth: false }),
  Object.freeze({ lengthM: 4.5, s0: 2, headwayS: 1.4, accel: 1.2, decel: 2, speedFactor: 1, fullWidth: true }),
  Object.freeze({ lengthM: 12, s0: 2.5, headwayS: 1.8, accel: 0.8, decel: 1.5, speedFactor: 0.85, fullWidth: true }),
]);

export const MAX_DECEL = 9;          // chặn dưới gia tốc IDM (phanh gấp)
export const STOP_EPS_M = 0.05;      // xe dừng trước vạch cuối cạnh một đoạn này
export const MIN_GAP_M = 0.1;        // khe vật lý tối thiểu sau khi kẹp vị trí

// Đèn: trạng thái của từng chuyển động.
export const LIGHT_RED = 0;
export const LIGHT_YELLOW = 1;
export const LIGHT_GREEN = 2;
export const YELLOW_S = 3;
export const ALL_RED_S = 1;          // vàng + đỏ toàn phần = 4 s = thời gian mất mát mỗi pha của Webster
export const SAT_FLOW_PCU_PER_LANE_H = 1800;

// Xe máy chen ngang: đổi nửa làn/làn khi khoảng trống phía trước lớn hơn ít nhất MIN_GAIN.
export const KHE_CHEN_MIN_GAIN_M = 2;
export const KHE_CHEN_COOLDOWN_S = 2;
export const KHE_CHEN_LOOK_M = 15;   // phía trước trống hơn mức này thì không cần chen

export const LANE_WIDTH_M = 3.2;

// Phạt rẽ khi tìm đường tĩnh, cùng giá trị đề xuất của M3 (ref-m3-routing mục 0).
export const TURN_PENALTY_S: Readonly<Record<Turn, number>> = Object.freeze({ straight: 0, right: 2, left: 5, uturn: 30 });
```

`packages/sim/src/engine/rng.ts`:
```ts
// Bộ sinh số ngẫu nhiên mulberry32: trạng thái 1 số uint32, nên lưu và băm được.
// Không dùng Math.random ở bất kỳ đâu trong sim.
export interface Rng { s: number }

export function createRng(seed: number): Rng {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) throw new Error(`Seed không hợp lệ: ${seed}`);
  return { s: seed >>> 0 };
}

/** Số thực trong [0, 1). */
export function rngNext(r: Rng): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Số nguyên trong [0, n). */
export function rngInt(r: Rng, n: number): number {
  if (!Number.isInteger(n) || n < 1) throw new Error(`rngInt cần n nguyên ≥ 1, nhận ${n}`);
  return Math.floor(rngNext(r) * n);
}

/** Khoảng thời gian tới lần đến kế tiếp của dòng Poisson có cường độ ratePerS. */
export function rngExp(r: Rng, ratePerS: number): number {
  if (!(ratePerS > 0)) throw new Error(`rngExp cần cường độ > 0, nhận ${ratePerS}`);
  return -Math.log(1 - rngNext(r)) / ratePerS;
}
```

`packages/sim/src/engine/hash.ts`:
```ts
// FNV-1a 32 bit trên byte. Dùng cho hash trạng thái hồi quy (spec mục 10).
export function fnv1a32(bytes: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Băm các byte của Float64Array, trả 8 ký tự hex. -0 và 0 cho hash khác nhau (khác byte). */
export function hashFloat64(values: Float64Array): string {
  return fnv1a32(new Uint8Array(values.buffer, values.byteOffset, values.byteLength)).toString(16).padStart(8, '0');
}
```

`packages/sim/src/vehicles/store.ts`:
```ts
// Kho xe dạng cấu trúc mảng (SoA): mỗi thuộc tính một mảng gõ, chỉ số là slot.
// Slot cấp theo ngăn xếp LIFO nên thứ tự cấp phát xác định theo seed.
export interface VehicleStore {
  cap: number;
  count: number;
  free: number[];
  alive: Uint8Array;
  id: Int32Array;
  cls: Uint8Array;
  sub: Int8Array;      // -1 chiếm cả làn; 0 hoặc 1 là nửa làn của xe máy
  edge: Int32Array;
  lane: Int32Array;    // chỉ số làn toàn cục
  route: Int32Array;
  step: Int32Array;    // vị trí của cạnh hiện tại trong tuyến
  mark: Int32Array;    // bước gần nhất đã cập nhật xe này
  pos: Float64Array;   // vị trí đầu xe tính từ đầu cạnh (m)
  speed: Float64Array;
  v0f: Float64Array;   // hệ số vận tốc mong muốn riêng của xe
  spawnT: Float64Array;
  lastLc: Float64Array; // lần đổi làn/nửa làn gần nhất (s)
}

function freeList(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = to - 1; i >= from; i--) out.push(i);
  return out; // pop() trả slot nhỏ nhất trước
}

export function createStore(cap = 1024): VehicleStore {
  if (!Number.isInteger(cap) || cap < 1) throw new Error(`Sức chứa kho xe không hợp lệ: ${cap}`);
  return {
    cap, count: 0, free: freeList(0, cap),
    alive: new Uint8Array(cap), id: new Int32Array(cap), cls: new Uint8Array(cap), sub: new Int8Array(cap),
    edge: new Int32Array(cap), lane: new Int32Array(cap), route: new Int32Array(cap), step: new Int32Array(cap),
    mark: new Int32Array(cap), pos: new Float64Array(cap), speed: new Float64Array(cap), v0f: new Float64Array(cap),
    spawnT: new Float64Array(cap), lastLc: new Float64Array(cap).fill(-Infinity),
  };
}

function grown<T extends Uint8Array | Int8Array | Int32Array | Float64Array>(a: T, make: (n: number) => T, cap: number): T {
  const b = make(cap);
  b.set(a);
  return b;
}

function grow(s: VehicleStore): void {
  const cap = s.cap * 2;
  s.alive = grown(s.alive, (n) => new Uint8Array(n), cap);
  s.id = grown(s.id, (n) => new Int32Array(n), cap);
  s.cls = grown(s.cls, (n) => new Uint8Array(n), cap);
  s.sub = grown(s.sub, (n) => new Int8Array(n), cap);
  s.edge = grown(s.edge, (n) => new Int32Array(n), cap);
  s.lane = grown(s.lane, (n) => new Int32Array(n), cap);
  s.route = grown(s.route, (n) => new Int32Array(n), cap);
  s.step = grown(s.step, (n) => new Int32Array(n), cap);
  s.mark = grown(s.mark, (n) => new Int32Array(n), cap);
  s.pos = grown(s.pos, (n) => new Float64Array(n), cap);
  s.speed = grown(s.speed, (n) => new Float64Array(n), cap);
  s.v0f = grown(s.v0f, (n) => new Float64Array(n), cap);
  s.spawnT = grown(s.spawnT, (n) => new Float64Array(n), cap);
  s.lastLc = grown(s.lastLc, (n) => new Float64Array(n).fill(-Infinity), cap);
  s.free.push(...freeList(s.cap, cap));
  s.cap = cap;
}

export function allocSlot(s: VehicleStore): number {
  if (s.free.length === 0) grow(s);
  const i = s.free.pop()!;
  s.alive[i] = 1;
  s.count++;
  return i;
}

export function freeSlot(s: VehicleStore, i: number): void {
  if (s.alive[i] !== 1) throw new Error(`Slot ${i} không có xe`);
  s.alive[i] = 0;
  s.count--;
  s.free.push(i);
}
```

- [ ] **Bước 5: Chạy test, typecheck, lint; kiểm luật cấm**

Chạy: `pnpm vitest run packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: 12 test PASS; sạch.

Kiểm luật ESLint bắt được vi phạm: tạo tạm `packages/sim/src/engine/zz-bad.ts` với nội dung
```ts
import { readFileSync } from 'node:fs';
export const t = (): number => performance.now() + Math.random() + Date.now() + readFileSync.length;
```
Chạy `pnpm eslint packages/sim/src/engine/zz-bad.ts` → mong đợi 4 lỗi (`no-restricted-imports`, `no-restricted-globals`, 2 × `no-restricted-properties`). Xoá tệp tạm.

- [ ] **Bước 6: Commit**

```bash
git add packages/sim eslint.config.js pnpm-lock.yaml
git commit -m "M2: khung gói sim, RNG theo seed, hash FNV-1a, tham số và kho xe"
```

---

### Task 3: Biên dịch mạng, đường tĩnh và lưới tổng hợp

**Tệp:**
- Tạo: `packages/sim/src/engine/network.ts`, `packages/sim/src/routing/static-route.ts`, `packages/sim/src/testing/grid-network.ts`
- Test: `packages/sim/src/engine/network.test.ts`

**Giao diện:**
- Dùng: `lonLatToLocal`, `M_PER_DEG_LAT`, `Origin` (Task 1); `TURN_PENALTY_S` (Task 2); `bearingDeg`, `haversineM`, `turnOf`, kiểu mạng (M1); `validateNetwork` của `@smtf/network` (chỉ test).
- Tạo ra:
  - `interface EdgeGeometry { xs; ys; cum }`, `interface SimNetwork` (xem mã), `compileNetwork(net: NetworkData): SimNetwork` — ném `Error` "Mạng mô phỏng: …" nếu dữ liệu hỏng
  - `interface Route { edges: Int32Array; moves: Int32Array }`, `RouteTree`, `RouteTable { list; byKey }`
  - `freeFlowTime(sn, e)`, `routeTree(sn, source, closed: Uint8Array): RouteTree`, `extractRoute(sn, tree, target): Route | null`, `createRouteTable()`, `addRoute(t, key, r): number`
  - `interface GridOptions { cols; rows; blockM; lanes; speedKmh; signals }`, `makeGridNetwork(o): NetworkData` — nút trong `g{i}_{j}`, nút biên `bN/bS/bW/bE{k}`, cạnh `{from}~{to}`, pha A (Bắc–Nam), B (Đông–Tây)

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/engine/network.test.ts`:
```ts
import { validateNetwork } from '@smtf/network';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { extractRoute, routeTree, type Route } from '../routing/static-route.ts';
import { compileNetwork, type SimNetwork } from './network.ts';

const RULES = { area: 'luoi', pedestrianWeekend: [], bannedTurns: [], truckBanPeak: false };
const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const sn = compileNetwork(grid);
const E = (id: string): number => sn.edgeIndex.get(id)!;
const noneClosed = (net: SimNetwork): Uint8Array => new Uint8Array(net.edgeIds.length);

function isValidRoute(net: SimNetwork, r: Route): boolean {
  if (r.moves.length !== r.edges.length - 1) return false;
  return Array.from(r.moves).every((m, k) => net.moveFrom[m] === r.edges[k] && net.moveTo[m] === r.edges[k + 1]);
}

describe('makeGridNetwork', () => {
  it('lưới 3×3: 9 nút trong + 12 nút biên, 48 cạnh, 108 chuyển động, 18 pha', () => {
    expect(grid.nodes.filter((n) => !n.boundary)).toHaveLength(9);
    expect(grid.nodes.filter((n) => n.boundary)).toHaveLength(12);
    expect(grid.edges).toHaveLength(48);
    expect(grid.movements).toHaveLength(108);
    expect(grid.phases).toHaveLength(18);
  });

  it('hợp lệ theo validateNetwork của M1', () => {
    expect(validateNetwork(grid, RULES)).toEqual([]);
  });

  it('cạnh dài đúng một ô, không quay đầu ở nút trong', () => {
    expect(grid.edges[0]!.lengthM).toBeCloseTo(100, 0);
    expect(grid.movements.some((m) => m.turn === 'uturn')).toBe(false);
  });
});

describe('compileNetwork', () => {
  it('đánh chỉ số làn liên tục theo cạnh', () => {
    expect(sn.laneCount).toBe(96);
    expect(sn.edgeLaneStart[1]).toBe(2);
    expect(sn.laneEdge[3]).toBe(1);
  });

  it('cửa vào/ra là cạnh nối nút biên', () => {
    expect(sn.entryEdges).toHaveLength(12);
    expect(sn.exitEdges).toHaveLength(12);
    for (const e of sn.entryEdges) expect(sn.nodeBoundary[sn.edgeFrom[e]!]).toBe(1);
  });

  it('tốc độ đổi sang m/s, cạnh hai chiều được đánh dấu', () => {
    expect(sn.edgeSpeed[0]).toBeCloseTo(10, 10);
    expect(sn.edgeTwoWay.every((x) => x === 1)).toBe(true);
  });

  it('hình học cục bộ dài xấp xỉ lengthM', () => {
    sn.geom.forEach((g, e) => {
      expect(Math.abs(g.cum[g.cum.length - 1]! - sn.edgeLength[e]!) / sn.edgeLength[e]!).toBeLessThan(0.005);
    });
  });

  it('ném lỗi khi cạnh trỏ tới nút không có', () => {
    const broken = { ...grid, edges: [...grid.edges, { ...grid.edges[0]!, id: 'x', to: 'khong-co' }] };
    expect(() => compileNetwork(broken)).toThrow('Mạng mô phỏng: cạnh x trỏ tới nút không có');
  });
});

describe('routeTree / extractRoute', () => {
  it('đi thẳng từ cửa Tây hàng giữa sang cửa Đông hàng giữa: 4 cạnh', () => {
    const r = extractRoute(sn, routeTree(sn, E('bW1~g0_1'), noneClosed(sn)), E('g2_1~bE1'));
    expect(r && Array.from(r.edges, (e) => sn.edgeIds[e])).toEqual(['bW1~g0_1', 'g0_1~g1_1', 'g1_1~g2_1', 'g2_1~bE1']);
    expect(r && isValidRoute(sn, r)).toBe(true);
  });

  it('cạnh bị đóng thì đi vòng, không qua cạnh đó', () => {
    const closed = noneClosed(sn);
    closed[E('g1_1~g2_1')] = 1;
    const r = extractRoute(sn, routeTree(sn, E('bW1~g0_1'), closed), E('g2_1~bE1'))!;
    expect(Array.from(r.edges)).not.toContain(E('g1_1~g2_1'));
    expect(r.edges.length).toBeGreaterThan(4);
    expect(isValidRoute(sn, r)).toBe(true);
  });

  it('nguồn bị đóng thì không tới được đâu', () => {
    const closed = noneClosed(sn);
    closed[E('bW1~g0_1')] = 1;
    expect(extractRoute(sn, routeTree(sn, E('bW1~g0_1'), closed), E('g2_1~bE1'))).toBeNull();
  });

  it('mọi cặp cửa vào/ra của lưới 4×4 có đường hợp lệ, chi phí không âm (kiểm theo thuộc tính)', () => {
    const big = compileNetwork(makeGridNetwork({ cols: 4, rows: 4, blockM: 80, lanes: 1, speedKmh: 30, signals: false }));
    fc.assert(fc.property(
      fc.integer({ min: 0, max: big.entryEdges.length - 1 }),
      fc.integer({ min: 0, max: big.exitEdges.length - 1 }),
      (a, b) => {
        const from = big.entryEdges[a]!;
        const to = big.exitEdges[b]!;
        const r = extractRoute(big, routeTree(big, from, noneClosed(big)), to);
        if (big.edgeFrom[from] === big.edgeTo[to]) return true; // vào rồi ra cùng một nút biên: không bắt buộc
        return r !== null && r.edges[0] === from && r.edges[r.edges.length - 1] === to && isValidRoute(big, r);
      },
    ));
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/engine/network.test.ts`
Mong đợi: FAIL, báo không tìm thấy `../testing/grid-network.ts`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/engine/network.ts`:
```ts
import { lonLatToLocal, type NetworkData, type Origin, type Turn } from '@smtf/shared';

// Mạng đường đã "biên dịch" sang chỉ số và mảng gõ để sim chạy nhanh.
// Chỉ số cạnh/chuyển động = vị trí trong NetworkData (ổn định, dùng để phá hoà).
export interface EdgeGeometry { xs: Float64Array; ys: Float64Array; cum: Float64Array } // mét, khung cục bộ

export interface SimNetwork {
  source: NetworkData;
  origin: Origin;
  nodeIds: string[];
  nodeIndex: Map<string, number>;
  nodeBoundary: Uint8Array;
  edgeIds: string[];
  edgeIndex: Map<string, number>;
  edgeName: string[];
  edgeFrom: Int32Array;
  edgeTo: Int32Array;
  edgeLength: Float64Array;
  edgeSpeed: Float64Array;     // m/s
  edgeLanes: Int32Array;
  edgeLaneStart: Int32Array;   // làn đầu tiên của cạnh trong chỉ số làn toàn cục
  edgeTwoWay: Uint8Array;      // 1 nếu có cạnh ngược chiều
  laneCount: number;
  laneEdge: Int32Array;
  movementIds: string[];
  movementIndex: Map<string, number>;
  moveFrom: Int32Array;
  moveTo: Int32Array;
  moveTurn: Turn[];
  outMoves: Int32Array[];      // theo cạnh vào: các chuyển động đi ra
  entryEdges: Int32Array;      // cạnh từ nút biên vào trong khu
  exitEdges: Int32Array;       // cạnh từ trong khu ra nút biên
  geom: EdgeGeometry[];
}

const fail = (msg: string): never => { throw new Error(`Mạng mô phỏng: ${msg}`); };

function geometryOf(origin: Origin, coords: ReadonlyArray<readonly [number, number]>): EdgeGeometry {
  const n = coords.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const cum = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const c = coords[k]!;
    const [x, y] = lonLatToLocal(origin, c[0], c[1]);
    xs[k] = x;
    ys[k] = y;
    if (k > 0) cum[k] = cum[k - 1]! + Math.hypot(x - xs[k - 1]!, y - ys[k - 1]!);
  }
  return { xs, ys, cum };
}

export function compileNetwork(net: NetworkData): SimNetwork {
  const nodeIds = net.nodes.map((n) => n.id);
  const nodeIndex = new Map(nodeIds.map((id, i) => [id, i]));
  if (nodeIndex.size !== nodeIds.length) fail('có id nút trùng');
  const origin: Origin = [net.bbox[0], net.bbox[1]];
  const E = net.edges.length;
  const edgeIds = net.edges.map((e) => e.id);
  const edgeIndex = new Map(edgeIds.map((id, i) => [id, i]));
  if (edgeIndex.size !== E) fail('có id cạnh trùng');
  const edgeFrom = new Int32Array(E);
  const edgeTo = new Int32Array(E);
  const edgeLength = new Float64Array(E);
  const edgeSpeed = new Float64Array(E);
  const edgeLanes = new Int32Array(E);
  const edgeLaneStart = new Int32Array(E);
  let laneCount = 0;
  const pairs = new Set<string>();
  net.edges.forEach((ed, e) => {
    const f = nodeIndex.get(ed.from);
    const t = nodeIndex.get(ed.to);
    if (f === undefined || t === undefined) fail(`cạnh ${ed.id} trỏ tới nút không có`);
    if (!(ed.lanes >= 1) || !(ed.lengthM > 0) || !(ed.speedKmh > 0) || ed.coords.length < 2) {
      fail(`cạnh ${ed.id} có số làn, chiều dài, tốc độ hoặc toạ độ không hợp lệ`);
    }
    edgeFrom[e] = f!;
    edgeTo[e] = t!;
    edgeLength[e] = ed.lengthM;
    edgeSpeed[e] = ed.speedKmh / 3.6;
    edgeLanes[e] = ed.lanes;
    edgeLaneStart[e] = laneCount;
    laneCount += ed.lanes;
    pairs.add(`${ed.from}|${ed.to}`);
  });
  const laneEdge = new Int32Array(laneCount);
  for (let e = 0; e < E; e++) laneEdge.fill(e, edgeLaneStart[e]!, edgeLaneStart[e]! + edgeLanes[e]!);
  const edgeTwoWay = Uint8Array.from(net.edges, (ed) => (pairs.has(`${ed.to}|${ed.from}`) ? 1 : 0));

  const M = net.movements.length;
  const movementIds = net.movements.map((m) => m.id);
  const movementIndex = new Map(movementIds.map((id, i) => [id, i]));
  const moveFrom = new Int32Array(M);
  const moveTo = new Int32Array(M);
  const outLists: number[][] = Array.from({ length: E }, () => []);
  net.movements.forEach((m, k) => {
    const a = edgeIndex.get(m.fromEdge);
    const b = edgeIndex.get(m.toEdge);
    if (a === undefined || b === undefined) fail(`chuyển động ${m.id} trỏ tới cạnh không có`);
    moveFrom[k] = a!;
    moveTo[k] = b!;
    outLists[a!]!.push(k);
  });
  const nodeBoundary = Uint8Array.from(net.nodes, (n) => (n.boundary ? 1 : 0));
  const entry: number[] = [];
  const exit: number[] = [];
  for (let e = 0; e < E; e++) {
    if (nodeBoundary[edgeFrom[e]!] && !nodeBoundary[edgeTo[e]!]) entry.push(e);
    if (nodeBoundary[edgeTo[e]!] && !nodeBoundary[edgeFrom[e]!]) exit.push(e);
  }
  return {
    source: net, origin, nodeIds, nodeIndex, nodeBoundary,
    edgeIds, edgeIndex, edgeName: net.edges.map((e) => e.name.normalize('NFC')),
    edgeFrom, edgeTo, edgeLength, edgeSpeed, edgeLanes, edgeLaneStart, edgeTwoWay, laneCount, laneEdge,
    movementIds, movementIndex, moveFrom, moveTo, moveTurn: net.movements.map((m) => m.turn),
    outMoves: outLists.map((l) => Int32Array.from(l)),
    entryEdges: Int32Array.from(entry), exitEdges: Int32Array.from(exit),
    geom: net.edges.map((ed) => geometryOf(origin, ed.coords)),
  };
}
```

`packages/sim/src/routing/static-route.ts`:
```ts
import { TURN_PENALTY_S } from '../engine/params.ts';
import type { SimNetwork } from '../engine/network.ts';

// Đường tĩnh theo thời gian chạy tự do + phạt rẽ (Dijkstra trên đồ thị cạnh).
// M3 thay bằng A* + BPR + dự báo; M2 chỉ cần tuyến cố định cho mỗi cặp cửa vào/ra.
export interface Route { edges: Int32Array; moves: Int32Array } // moves.length = edges.length - 1
export interface RouteTree { source: number; cost: Float64Array; prevMove: Int32Array }
export interface RouteTable { list: Route[]; byKey: Map<string, number> }

export const freeFlowTime = (sn: SimNetwork, e: number): number => sn.edgeLength[e]! / sn.edgeSpeed[e]!;

// Đống nhị phân nhỏ nhất theo (chi phí, chỉ số cạnh): phá hoà xác định.
interface Heap { k: number[]; v: number[] }
const less = (h: Heap, i: number, j: number): boolean =>
  h.k[i]! < h.k[j]! || (h.k[i] === h.k[j] && h.v[i]! < h.v[j]!);
function swap(h: Heap, i: number, j: number): void {
  [h.k[i], h.k[j]] = [h.k[j]!, h.k[i]!];
  [h.v[i], h.v[j]] = [h.v[j]!, h.v[i]!];
}
function heapPush(h: Heap, key: number, val: number): void {
  h.k.push(key);
  h.v.push(val);
  let i = h.k.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!less(h, i, p)) break;
    swap(h, i, p);
    i = p;
  }
}
function heapPop(h: Heap): number {
  const top = h.v[0]!;
  const lastK = h.k.pop()!;
  const lastV = h.v.pop()!;
  if (h.k.length > 0) {
    h.k[0] = lastK;
    h.v[0] = lastV;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < h.k.length && less(h, l, m)) m = l;
      if (r < h.k.length && less(h, r, m)) m = r;
      if (m === i) break;
      swap(h, i, m);
      i = m;
    }
  }
  return top;
}

/** Cây đường ngắn nhất từ cạnh nguồn; cạnh có closed[e] = 1 không được đi. */
export function routeTree(sn: SimNetwork, source: number, closed: Uint8Array): RouteTree {
  const E = sn.edgeIds.length;
  const cost = new Float64Array(E).fill(Infinity);
  const prevMove = new Int32Array(E).fill(-1);
  if (closed[source]) return { source, cost, prevMove };
  cost[source] = freeFlowTime(sn, source);
  const done = new Uint8Array(E);
  const heap: Heap = { k: [], v: [] };
  heapPush(heap, cost[source]!, source);
  while (heap.k.length > 0) {
    const e = heapPop(heap);
    if (done[e]) continue;
    done[e] = 1;
    for (const m of sn.outMoves[e]!) {
      const t = sn.moveTo[m]!;
      if (closed[t] || done[t]) continue;
      const c = cost[e]! + TURN_PENALTY_S[sn.moveTurn[m]!] + freeFlowTime(sn, t);
      if (c < cost[t]!) {
        cost[t] = c;
        prevMove[t] = m;
        heapPush(heap, c, t);
      }
    }
  }
  return { source, cost, prevMove };
}

export function extractRoute(sn: SimNetwork, tree: RouteTree, target: number): Route | null {
  if (!Number.isFinite(tree.cost[target]!)) return null;
  const edges = [target];
  const moves: number[] = [];
  let e = target;
  while (e !== tree.source) {
    const m = tree.prevMove[e]!;
    if (m < 0) return null;
    moves.push(m);
    e = sn.moveFrom[m]!;
    edges.push(e);
  }
  return { edges: Int32Array.from(edges.reverse()), moves: Int32Array.from(moves.reverse()) };
}

export function createRouteTable(): RouteTable {
  return { list: [], byKey: new Map() };
}

export function addRoute(t: RouteTable, key: string, r: Route): number {
  const old = t.byKey.get(key);
  if (old !== undefined) return old;
  t.list.push(r);
  t.byKey.set(key, t.list.length - 1);
  return t.list.length - 1;
}
```

`packages/sim/src/testing/grid-network.ts`:
```ts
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
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: `network.test.ts` 12 test PASS; sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/sim/src/engine/network.ts packages/sim/src/engine/network.test.ts packages/sim/src/routing packages/sim/src/testing
git commit -m "M2: biên dịch mạng cho sim, đường tĩnh Dijkstra có phạt rẽ, lưới tổng hợp"
```

---

### Task 4: Mô hình xe: IDM và khe chen của xe máy

**Tệp:**
- Tạo: `packages/sim/src/vehicles/idm.ts`, `packages/sim/src/vehicles/motorbike.ts`
- Test: `packages/sim/src/vehicles/vehicles.test.ts`

**Giao diện:**
- Dùng: `ClassParams`, `CLASS_PARAMS`, `MAX_DECEL`, `DT`, mã loại xe (Task 2).
- Tạo ra:
  - `idmAccel(p, v, v0, gap, dv): number` (gap = Infinity là đường trống), `ballisticSpeed(v, a, dt)`, `ballisticTravel(v, a, dt)`
  - `interface LaneArrays { pos: Float64Array; cls: Uint8Array; sub: Int8Array }` — `VehicleStore` thoả kiểu này
  - `overlaps(a, b)`; `nearestAhead(a, members, self, pos, sub): number`; `nearestBehind(...)`; `slotGaps(a, members, self, pos, len, sub): { ahead; behind }`
  - `interface SlotOption { lane; sub; gapAhead; gapBehind }`, `chooseSlot(current, options, s0, minGain): SlotOption` (trả đúng đối tượng `current` nếu không đổi)

**Mô hình xe máy (spec mục 4):** ô tô/buýt chiếm cả làn (`sub = -1`); xe máy chiếm nửa làn 0 hoặc 1, nên hai xe máy đi song song và hàng đợi xe máy dày gấp ≈ 2 × (6,5 / 2,7) ≈ 5 lần ô tô. "Khe chen": xe máy bị chặn (phía trước trống < 15 m) xét đổi sang nửa làn còn lại hoặc nửa làn của làn kề nếu ở đó trống hơn ≥ 2 m và an toàn trước/sau ≥ s0; mỗi lần đổi cách nhau ≥ 2 s. Nhờ vậy xe máy dồn lên đầu vạch dừng qua các khe giữa ô tô.

**Lưu ý:** không viết `s*/s` trong chú thích `/** */` — chuỗi `*/` đóng chú thích (nguyên mẫu đã vấp lỗi này). Dùng `sSao`.

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/vehicles/vehicles.test.ts`:
```ts
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CLASS_PARAMS, CLS_CAR, CLS_MOTORBIKE, DT } from '../engine/params.ts';
import { ballisticSpeed, ballisticTravel, idmAccel } from './idm.ts';
import { chooseSlot, nearestAhead, nearestBehind, overlaps, slotGaps, type LaneArrays } from './motorbike.ts';

const car = CLASS_PARAMS[CLS_CAR]!;
const mb = CLASS_PARAMS[CLS_MOTORBIKE]!;

describe('IDM', () => {
  it('đường trống: xuất phát với gia tốc a, đạt v0 thì gia tốc 0', () => {
    expect(idmAccel(car, 0, 10, Infinity, 0)).toBe(car.accel);
    expect(idmAccel(car, 10, 10, Infinity, 0)).toBeCloseTo(0, 12);
  });

  it('đứng yên, khoảng cách đúng s0 thì cân bằng; gần hơn thì lùi lực (âm)', () => {
    expect(idmAccel(car, 0, 10, car.s0, 0)).toBeCloseTo(0, 12);
    expect(idmAccel(car, 0, 10, car.s0 / 2, 0)).toBeLessThan(0);
  });

  it('khớp tính tay: v = 10, v0 = 15, gap = 30, dv = 5', () => {
    // sSao = 2 + 10·1,4 + 10·5/(2·√(1,2·2)) = 16 + 16,1374…; a = 1,2·(1 − (10/15)⁴ − (sSao/30)²)
    const sStar = 2 + 14 + 50 / (2 * Math.sqrt(2.4));
    const expected = 1.2 * (1 - (10 / 15) ** 4 - (sStar / 30) ** 2);
    expect(idmAccel(car, 10, 15, 30, 5)).toBeCloseTo(expected, 12);
  });

  it('gia tốc không nhỏ hơn -9 m/s²', () => {
    expect(idmAccel(car, 20, 20, 0.01, 20)).toBe(-9);
  });

  it('cập nhật đạn đạo: không lùi, dừng giữa bước thì chỉ đi tới chỗ dừng', () => {
    expect(ballisticSpeed(1, -4, DT)).toBe(0);
    expect(ballisticTravel(1, -4, DT)).toBeCloseTo(0.125, 12);
    expect(ballisticTravel(10, 1, DT)).toBeCloseTo(5.125, 12);
  });

  it('ô tô 15 m/s tiến tới vật cản đứng yên cách 120 m: dừng trước vật cản, không bao giờ chạm', () => {
    let x = 0;
    let v = 15;
    let minGap = Infinity;
    for (let k = 0; k < 400; k++) {
      const gap = 120 - x;
      const a = idmAccel(car, v, 15, gap, v);
      x += ballisticTravel(v, a, DT);
      v = ballisticSpeed(v, a, DT);
      minGap = Math.min(minGap, 120 - x);
    }
    expect(v).toBeLessThan(0.01);
    expect(minGap).toBeGreaterThan(0.5);
    expect(120 - x).toBeLessThan(car.s0 + 1);
  });
});

function lane(rows: Array<[pos: number, cls: number, sub: number]>): { a: LaneArrays; members: number[] } {
  return {
    a: {
      pos: Float64Array.from(rows, (r) => r[0]),
      cls: Uint8Array.from(rows, (r) => r[1]),
      sub: Int8Array.from(rows, (r) => r[2]),
    },
    members: rows.map((_, i) => i),
  };
}

describe('chiếm chỗ ngang và khoảng trống', () => {
  it('ô tô chồng ngang mọi xe; hai xe máy chỉ chồng khi cùng nửa làn', () => {
    expect(overlaps(-1, 0)).toBe(true);
    expect(overlaps(1, -1)).toBe(true);
    expect(overlaps(0, 0)).toBe(true);
    expect(overlaps(0, 1)).toBe(false);
  });

  // slot 0: ô tô ở 30 m; slot 1: xe máy nửa 0 ở 20 m; slot 2: xe máy nửa 1 ở 12 m.
  const { a, members } = lane([[30, CLS_CAR, -1], [20, CLS_MOTORBIKE, 0], [12, CLS_MOTORBIKE, 1]]);

  it('xe trước gần nhất theo nửa làn', () => {
    expect(nearestAhead(a, members, -1, 10, 0)).toBe(1);
    expect(nearestAhead(a, members, -1, 10, 1)).toBe(2);
    expect(nearestAhead(a, members, -1, 10, -1)).toBe(2);
    expect(nearestAhead(a, members, -1, 25, 1)).toBe(0);
    expect(nearestAhead(a, members, -1, 31, 0)).toBe(-1);
  });

  it('xe sau gần nhất theo nửa làn', () => {
    expect(nearestBehind(a, members, -1, 25, 1)).toBe(2);
    expect(nearestBehind(a, members, -1, 25, -1)).toBe(1);
    expect(nearestBehind(a, members, -1, 5, 0)).toBe(-1);
  });

  it('slotGaps tính theo đuôi xe trước và đầu xe sau', () => {
    const g = slotGaps(a, members, -1, 16, mb.lengthM, 0);
    expect(g.ahead).toBeCloseTo(20 - 1.9 - 16, 12);
    expect(g.behind).toBe(Infinity);
    const h = slotGaps(a, members, -1, 16, mb.lengthM, 1);
    expect(h.ahead).toBeCloseTo(30 - 4.5 - 16, 12);
    expect(h.behind).toBeCloseTo(16 - 1.9 - 12, 12);
  });
});

describe('khe chen (chooseSlot)', () => {
  const cur = { lane: 0, sub: 0, gapAhead: 1, gapBehind: 5 };

  it('chọn chỗ trống phía trước lớn nhất khi lợi đủ minGain và đủ an toàn', () => {
    const opts = [
      { lane: 0, sub: 1, gapAhead: 6, gapBehind: 3 },
      { lane: 1, sub: 0, gapAhead: 9, gapBehind: 0.5 },
      { lane: 1, sub: 1, gapAhead: 8, gapBehind: 2 },
    ];
    expect(chooseSlot(cur, opts, mb.s0, 2)).toBe(opts[2]);
  });

  it('không đổi khi lợi chưa đủ hoặc phía sau quá sát', () => {
    expect(chooseSlot(cur, [{ lane: 0, sub: 1, gapAhead: 2.5, gapBehind: 9 }], mb.s0, 2)).toBe(cur);
    expect(chooseSlot(cur, [{ lane: 0, sub: 1, gapAhead: 50, gapBehind: 0.2 }], mb.s0, 2)).toBe(cur);
  });

  it('hoà thì giữ lựa chọn đứng trước (xác định)', () => {
    const opts = [{ lane: 0, sub: 1, gapAhead: 7, gapBehind: 3 }, { lane: 1, sub: 0, gapAhead: 7, gapBehind: 3 }];
    expect(chooseSlot(cur, opts, mb.s0, 2)).toBe(opts[0]);
  });

  it('kết quả luôn là chỗ hiện tại hoặc một chỗ an toàn tốt hơn (kiểm theo thuộc tính)', () => {
    const opt = fc.record({
      lane: fc.integer({ min: 0, max: 2 }), sub: fc.integer({ min: 0, max: 1 }),
      gapAhead: fc.double({ min: -5, max: 60, noNaN: true }), gapBehind: fc.double({ min: -5, max: 60, noNaN: true }),
    });
    fc.assert(fc.property(opt, fc.array(opt, { maxLength: 6 }), (c, opts) => {
      const r = chooseSlot(c, opts, mb.s0, 2);
      return r === c || (r.gapAhead >= c.gapAhead + 2 && r.gapAhead >= mb.s0 && r.gapBehind >= mb.s0);
    }));
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/vehicles`
Mong đợi: FAIL, báo không tìm thấy `./idm.ts`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/vehicles/idm.ts`:
```ts
import { MAX_DECEL, type ClassParams } from '../engine/params.ts';

// Gia tốc IDM: a·[1 − (v/v0)⁴ − (sSao / s)²], sSao = s0 + max(0, v·T + v·Δv / (2√(a·b))).
// gap = khoảng từ đầu xe tới đuôi xe trước (m), Infinity nếu đường trống; dv = v − v_trước.
export function idmAccel(p: ClassParams, v: number, v0: number, gap: number, dv: number): number {
  const r = v0 > 0 ? v / v0 : 1;
  const free = 1 - r * r * r * r;
  if (gap === Infinity) return Math.max(p.accel * free, -MAX_DECEL);
  const sStar = p.s0 + Math.max(0, v * p.headwayS + (v * dv) / (2 * Math.sqrt(p.accel * p.decel)));
  const s = Math.max(gap, 0.01);
  const q = sStar / s;
  return Math.max(p.accel * (free - q * q), -MAX_DECEL);
}

/** Vận tốc sau dt theo cập nhật đạn đạo, không âm. */
export function ballisticSpeed(v: number, a: number, dt: number): number {
  return Math.max(0, v + a * dt);
}

/** Quãng đường đi trong dt; nếu xe dừng giữa bước thì chỉ tính tới lúc dừng. */
export function ballisticTravel(v: number, a: number, dt: number): number {
  if (v + a * dt >= 0) return v * dt + 0.5 * a * dt * dt;
  return a < 0 ? (-v * v) / (2 * a) : 0;
}
```

`packages/sim/src/vehicles/motorbike.ts`:
```ts
import { CLASS_PARAMS } from '../engine/params.ts';

// Quan hệ chiếm chỗ ngang trong một làn: ô tô/buýt (sub = -1) chiếm cả làn,
// xe máy chiếm nửa làn 0 hoặc 1. Hai xe "chồng ngang" nếu một trong hai chiếm cả làn hoặc cùng nửa làn.
export interface LaneArrays { pos: Float64Array; cls: Uint8Array; sub: Int8Array }

export const overlaps = (a: number, b: number): boolean => a < 0 || b < 0 || a === b;

const lengthOf = (a: LaneArrays, i: number): number => CLASS_PARAMS[a.cls[i]!]!.lengthM;

/** Xe chồng ngang gần nhất phía trước vị trí pos (đuôi gần nhất); -1 nếu không có. self bị bỏ qua. */
export function nearestAhead(a: LaneArrays, members: readonly number[], self: number, pos: number, sub: number): number {
  let best = -1;
  let bestRear = Infinity;
  for (const j of members) {
    if (j === self || !overlaps(sub, a.sub[j]!)) continue;
    const pj = a.pos[j]!;
    if (pj < pos) continue;
    const rear = pj - lengthOf(a, j);
    if (rear < bestRear) {
      bestRear = rear;
      best = j;
    }
  }
  return best;
}

/** Xe chồng ngang gần nhất phía sau (đầu xe lớn nhất mà vẫn < pos); -1 nếu không có. */
export function nearestBehind(a: LaneArrays, members: readonly number[], self: number, pos: number, sub: number): number {
  let best = -1;
  let bestPos = -Infinity;
  for (const j of members) {
    if (j === self || !overlaps(sub, a.sub[j]!)) continue;
    const pj = a.pos[j]!;
    if (pj >= pos) continue;
    if (pj > bestPos) {
      bestPos = pj;
      best = j;
    }
  }
  return best;
}

export interface SlotGaps { ahead: number; behind: number }

/** Khoảng trống trước/sau nếu đặt một xe dài len, đầu xe ở pos, nửa làn sub. Infinity nếu trống. */
export function slotGaps(a: LaneArrays, members: readonly number[], self: number, pos: number, len: number, sub: number): SlotGaps {
  const f = nearestAhead(a, members, self, pos, sub);
  const b = nearestBehind(a, members, self, pos, sub);
  return {
    ahead: f < 0 ? Infinity : a.pos[f]! - lengthOf(a, f) - pos,
    behind: b < 0 ? Infinity : pos - len - a.pos[b]!,
  };
}

export interface SlotOption { lane: number; sub: number; gapAhead: number; gapBehind: number }

/**
 * Khe chen: chọn chỗ có khoảng trống phía trước lớn nhất, chỉ khi hơn chỗ hiện tại ít nhất minGain
 * và cả trước lẫn sau đều ≥ s0. Hoà thì giữ lựa chọn đứng trước trong options (xác định).
 */
export function chooseSlot(current: SlotOption, options: readonly SlotOption[], s0: number, minGain: number): SlotOption {
  let best = current;
  for (const o of options) {
    if (o.gapAhead < s0 || o.gapBehind < s0) continue;
    if (o.gapAhead < current.gapAhead + minGain) continue;
    if (best === current || o.gapAhead > best.gapAhead) best = o;
  }
  return best;
}
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: `vehicles.test.ts` 14 test PASS; sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/sim/src/vehicles/idm.ts packages/sim/src/vehicles/motorbike.ts packages/sim/src/vehicles/vehicles.test.ts
git commit -m "M2: IDM cho ô tô/buýt, chiếm nửa làn và khe chen cho xe máy"
```

---

### Task 5: Đèn cố định Webster, gộp nút đèn sát nhau, kế hoạch pha

**Tệp:**
- Tạo: `packages/sim/src/signals/webster.ts`, `packages/sim/src/signals/cluster.ts`, `packages/sim/src/signals/fixed-plan.ts`
- Test: `packages/sim/src/signals/signals.test.ts`

**Giao diện:**
- Dùng: `YELLOW_S`, `ALL_RED_S`, `LIGHT_*`, `SAT_FLOW_PCU_PER_LANE_H` (Task 2); `bearingDeg`, `haversineM`, kiểu mạng (M1); `loadNetwork` (chỉ test).
- Tạo ra:
  - `interface WebsterOptions`, `WEBSTER_DEFAULTS = { lostPerPhaseS: 4, minCycleS: 30, maxCycleS: 120, minGreenS: 7, maxY: 0.9 }`
  - `interface WebsterTiming { y; Y; lostS; c0S; cycleS; greensS; saturated }`, `websterTiming(y, opts?)`
  - `interface SignalController { id: string; nodes: string[]; groups: string[][] }`, `CLUSTER_RADIUS_M = 40`, `clusterSignals(net, radiusM?)`, `axisOf(bearings)`, `axisDiff(a, b)`
  - `criticalRatios(ctrl, net, flowPcuh: ReadonlyMap<string, number>, satPerLane?): number[]`
  - `interface FixedPlan { controllerId; cycleS; offsetS; greensS; yellowS; allRedS }`, `makeFixedPlan(controllerId, timing, offsetS?)`, `groupStateAt(plan, group, tS): number` (LIGHT_*)

**Webster (spec mục 5.2):** L = số pha × 4 s (vàng 3 + đỏ toàn phần 1); C₀ = (1,5L + 5)/(1 − Y); kẹp chu kỳ vào [30, 120] s; Y ≥ 0,9 thì dùng 120 s và báo `saturated`; thời gian xanh hiệu dụng chia theo y_i/Y, mỗi pha ≥ 7 s. Ví dụ tính tay trong test: y = [0,3; 0,2] → L = 8, C₀ = 17/0,5 = 34 s, xanh 15,6 / 10,4 s.

**Cụm nút (giới hạn đã biết của M1):** nút có đèn cách nhau ≤ 40 m (đường đôi tạo nhiều nút ở một ngã tư) gộp thành một bộ điều khiển. Pha của mọi nút trong cụm xếp vào nhóm theo trục hướng vào so với pha đầu tiên (lệch < 45° là nhóm 0). Trên dữ liệu thật: 28 nút có đèn → 24 bộ điều khiển (cụm 3, 2, 2 nút).

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/signals/signals.test.ts`:
```ts
import type { NetEdge, NetNode, NetworkData, Phase } from '@smtf/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import { loadNetwork } from '@smtf/network';
import { LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW } from '../engine/params.ts';
import { axisDiff, axisOf, clusterSignals } from './cluster.ts';
import { criticalRatios, groupStateAt, makeFixedPlan } from './fixed-plan.ts';
import { websterTiming } from './webster.ts';

describe('websterTiming khớp ví dụ tính tay', () => {
  it('y = [0,3; 0,2]: L = 8, C₀ = (1,5·8 + 5)/(1 − 0,5) = 34 s, xanh 15,6 / 10,4 s', () => {
    const t = websterTiming([0.3, 0.2]);
    expect(t.lostS).toBe(8);
    expect(t.c0S).toBeCloseTo(34, 10);
    expect(t.cycleS).toBeCloseTo(34, 10);
    expect(t.greensS[0]).toBeCloseTo(15.6, 10);
    expect(t.greensS[1]).toBeCloseTo(10.4, 10);
  });

  it('y = [0,4; 0,3]: C₀ = 17/0,3 = 56,667 s, xanh 27,810 / 20,857 s', () => {
    const t = websterTiming([0.4, 0.3]);
    expect(t.cycleS).toBeCloseTo(56.6667, 3);
    expect(t.greensS[0]).toBeCloseTo(27.8095, 3);
    expect(t.greensS[1]).toBeCloseTo(20.8571, 3);
  });

  it('ít xe: C₀ = 18,9 s bị kẹp lên chu kỳ tối thiểu 30 s', () => {
    const t = websterTiming([0.05, 0.05]);
    expect(t.c0S).toBeCloseTo(18.8889, 3);
    expect(t.cycleS).toBe(30);
    expect(t.greensS).toEqual([11, 11]);
  });

  it('pha yếu được nâng lên xanh tối thiểu 7 s, phần còn lại cho pha mạnh', () => {
    const t = websterTiming([0.5, 0.02]);
    expect(t.cycleS).toBeCloseTo(35.4167, 3);
    expect(t.greensS[1]).toBe(7);
    expect(t.greensS[0]).toBeCloseTo(20.4167, 3);
  });

  it('bão hoà (Y ≥ 0,9): dùng chu kỳ tối đa 120 s và báo saturated', () => {
    const t = websterTiming([0.6, 0.4]);
    expect(t.saturated).toBe(true);
    expect(t.cycleS).toBe(120);
    expect(t.greensS[0]).toBeCloseTo(67.2, 10);
  });

  it('Y = 0: chia đều; luôn có Σ xanh = C − L', () => {
    expect(websterTiming([0, 0]).greensS).toEqual([11, 11]);
    fc.assert(fc.property(fc.array(fc.double({ min: 0, max: 0.6, noNaN: true }), { minLength: 1, maxLength: 4 }), (y) => {
      const t = websterTiming(y);
      const sum = t.greensS.reduce((s, g) => s + g, 0);
      return Math.abs(sum - (t.cycleS - t.lostS)) < 1e-9 && t.greensS.every((g) => g >= 7 - 1e-9);
    }));
  });

  it('từ chối y âm hoặc rỗng', () => {
    expect(() => websterTiming([])).toThrow('ít nhất một pha');
    expect(() => websterTiming([-0.1])).toThrow('không hợp lệ');
  });
});

describe('groupStateAt', () => {
  const plan = makeFixedPlan('c:n1', websterTiming([0.3, 0.2]));
  it('dòng thời gian: xanh 0–15,6; vàng 15,6–18,6; đỏ toàn phần 18,6–19,6; nhóm 1 xanh 19,6–30', () => {
    expect([0, 15.5, 15.6, 18.5, 18.6, 19.6, 29.9, 30, 33.5, 34].map((t) => [groupStateAt(plan, 0, t), groupStateAt(plan, 1, t)])).toEqual([
      [LIGHT_GREEN, LIGHT_RED], [LIGHT_GREEN, LIGHT_RED], [LIGHT_YELLOW, LIGHT_RED], [LIGHT_YELLOW, LIGHT_RED],
      [LIGHT_RED, LIGHT_RED], [LIGHT_RED, LIGHT_GREEN], [LIGHT_RED, LIGHT_GREEN], [LIGHT_RED, LIGHT_YELLOW],
      [LIGHT_RED, LIGHT_RED], [LIGHT_GREEN, LIGHT_RED],
    ]);
  });

  it('không bao giờ hai nhóm cùng xanh hoặc vàng (kiểm theo thuộc tính)', () => {
    fc.assert(fc.property(
      fc.array(fc.double({ min: 0, max: 0.4, noNaN: true }), { minLength: 2, maxLength: 4 }),
      fc.double({ min: 0, max: 1000, noNaN: true }),
      (y, t) => {
        const p = makeFixedPlan('c', websterTiming(y));
        return y.map((_, g) => groupStateAt(p, g, t)).filter((s) => s !== LIGHT_RED).length <= 1;
      },
    ));
  });

  it('một nhóm duy nhất thì luôn xanh', () => {
    expect(groupStateAt(makeFixedPlan('c', websterTiming([0.3])), 0, 17)).toBe(LIGHT_GREEN);
  });
});

// Ngã tư mẫu: hai cạnh vào từ Nam (hướng 0°) và từ Tây (hướng 90°). swap đảo thứ tự pha A/B.
function cross(id: string, lon: number, lat: number, swap: boolean) {
  const d = 0.0005;
  const nodes: NetNode[] = [
    { id, osmId: 1, lon, lat, signal: true, boundary: false },
    { id: `${id}s`, osmId: 2, lon, lat: lat - d, signal: false, boundary: false },
    { id: `${id}w`, osmId: 3, lon: lon - d, lat, signal: false, boundary: false },
  ];
  const e = (from: NetNode, name: string): NetEdge => ({
    id: `${from.id}>${id}`.replace('>', '-'), from: from.id, to: id, osmWayId: 1, name, highway: 'tertiary',
    lanes: name === 'Dọc' ? 2 : 1, speedKmh: 30, lengthM: 55, coords: [[from.lon, from.lat], [lon, lat]],
  });
  const edges = [e(nodes[1]!, 'Dọc'), e(nodes[2]!, 'Ngang')];
  const movements = edges.map((x) => ({ id: `${x.id}>out`, node: id, fromEdge: x.id, toEdge: 'out', turn: 'straight' as const }));
  const [ns, ew] = [[movements[0]!.id], [movements[1]!.id]];
  const phases: Phase[] = [
    { id: `${id}:A`, node: id, movements: swap ? ew : ns },
    { id: `${id}:B`, node: id, movements: swap ? ns : ew },
  ];
  return { nodes, edges, movements, phases };
}

function netOf(parts: Array<ReturnType<typeof cross>>): NetworkData {
  return {
    version: 1, area: 'thu', bbox: [105.8, 21, 105.9, 21.1],
    nodes: parts.flatMap((p) => p.nodes), edges: parts.flatMap((p) => p.edges),
    movements: parts.flatMap((p) => p.movements), phases: parts.flatMap((p) => p.phases),
  };
}

describe('clusterSignals', () => {
  it('trục: 0° và 180° cùng trục; 90° lệch 90°', () => {
    expect(axisDiff(axisOf([0, 180]), 0)).toBeLessThan(1e-9);
    expect(axisDiff(axisOf([90]), axisOf([0]))).toBeCloseTo(90, 9);
  });

  it('hai nút cách 20 m gộp một bộ điều khiển, pha cùng trục vào cùng nhóm dù tên A/B ngược nhau', () => {
    const net = netOf([cross('n1', 105.85, 21.03, false), cross('n2', 105.85019, 21.03, true), cross('n3', 105.852, 21.03, false)]);
    const ctrls = clusterSignals(net);
    expect(ctrls.map((c) => c.nodes)).toEqual([['n1', 'n2'], ['n3']]);
    expect(ctrls[0]!.groups).toEqual([['n1:A', 'n2:B'], ['n1:B', 'n2:A']]);
    expect(ctrls[0]!.id).toBe('c:n1');
  });

  it('criticalRatios: y = lưu lượng / (1.800 × số làn), lấy lớn nhất trong nhóm', () => {
    const net = netOf([cross('n1', 105.85, 21.03, false)]);
    const [ctrl] = clusterSignals(net);
    const flows = new Map([['n1s-n1>out', 1800], ['n1w-n1>out', 450]]);
    expect(criticalRatios(ctrl!, net, flows)).toEqual([0.5, 0.25]);
  });
});

describe('đèn khu Hồ Gươm', () => {
  const net = loadNetwork(networkJson as unknown);
  const ctrls = clusterSignals(net);

  it('28 nút có đèn gộp thành 24 bộ điều khiển với bán kính 40 m', () => {
    expect(net.nodes.filter((n) => n.signal)).toHaveLength(28);
    expect(ctrls).toHaveLength(24);
  });

  it('mọi pha thuộc đúng một nhóm của đúng một bộ điều khiển', () => {
    const all = ctrls.flatMap((c) => c.groups.flat());
    expect([...all].sort()).toEqual(net.phases.map((p) => p.id).sort());
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/signals`
Mong đợi: FAIL, báo không tìm thấy `./cluster.ts`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/signals/webster.ts`:
```ts
import { ALL_RED_S, YELLOW_S } from '../engine/params.ts';

export interface WebsterOptions { lostPerPhaseS: number; minCycleS: number; maxCycleS: number; minGreenS: number; maxY: number }

export const WEBSTER_DEFAULTS: Readonly<WebsterOptions> = Object.freeze({
  lostPerPhaseS: YELLOW_S + ALL_RED_S, minCycleS: 30, maxCycleS: 120, minGreenS: 7, maxY: 0.9,
});

export interface WebsterTiming {
  y: number[];        // tỉ số lưu lượng tới hạn từng pha
  Y: number;
  lostS: number;      // L = số pha × thời gian mất mát mỗi pha
  c0S: number;        // chu kỳ Webster chưa kẹp; Infinity nếu bão hoà
  cycleS: number;     // chu kỳ dùng thật (đã kẹp)
  greensS: number[];  // thời gian xanh hiệu dụng từng pha; Σ = cycleS − lostS
  saturated: boolean; // Y ≥ maxY: dùng chu kỳ tối đa
}

// Chia G theo tỉ lệ y; pha nào dưới xanh tối thiểu thì nâng lên, phần còn lại chia lại cho các pha khác.
function splitGreen(y: readonly number[], G: number, minG: number): number[] {
  const n = y.length;
  const fixed = new Array<boolean>(n).fill(false);
  let greens: number[] = [];
  for (let iter = 0; iter <= n; iter++) {
    const freeIdx = y.map((_, i) => i).filter((i) => !fixed[i]);
    const freeY = freeIdx.reduce((s, i) => s + y[i]!, 0);
    const freeG = G - (n - freeIdx.length) * minG;
    greens = y.map((v, i) => (fixed[i] ? minG : freeY > 0 ? (freeG * v) / freeY : freeG / freeIdx.length));
    let changed = false;
    greens.forEach((g, i) => {
      if (!fixed[i] && g < minG) {
        fixed[i] = true;
        changed = true;
      }
    });
    if (!changed) return greens;
  }
  return greens;
}

/** Đèn cố định Webster (spec mục 5.2): C₀ = (1,5L + 5) / (1 − Y), chia xanh theo y. */
export function websterTiming(y: readonly number[], opts: WebsterOptions = WEBSTER_DEFAULTS): WebsterTiming {
  if (y.length === 0) throw new Error('Webster cần ít nhất một pha');
  for (const v of y) if (!Number.isFinite(v) || v < 0) throw new Error(`Tỉ số lưu lượng không hợp lệ: ${v}`);
  const n = y.length;
  const lostS = n * opts.lostPerPhaseS;
  const Y = y.reduce((s, v) => s + v, 0);
  const saturated = Y >= opts.maxY;
  const c0S = saturated ? Infinity : (1.5 * lostS + 5) / (1 - Y);
  let cycleS = Math.min(opts.maxCycleS, Math.max(opts.minCycleS, c0S));
  if (cycleS - lostS < n * opts.minGreenS) cycleS = lostS + n * opts.minGreenS;
  return { y: [...y], Y, lostS, c0S, cycleS, greensS: splitGreen(y, cycleS - lostS, opts.minGreenS), saturated };
}
```

`packages/sim/src/signals/cluster.ts`:
```ts
import { bearingDeg, haversineM, type NetEdge, type NetworkData, type Phase } from '@smtf/shared';

// Một bộ điều khiển đèn cho một "cụm" nút có đèn sát nhau (giới hạn đã biết của M1: đường đôi tạo
// nhiều nút có đèn ở một ngã tư). Các pha của mọi nút trong cụm được xếp vào nhóm theo trục hướng vào;
// mỗi nhóm xanh cùng lúc. Nhóm 0 chứa pha cùng trục với pha đầu tiên của cụm.
export interface SignalController { id: string; nodes: string[]; groups: string[][] }

export const CLUSTER_RADIUS_M = 40;

/** Trục (0–180°) trung bình của các hướng, coi hai hướng ngược nhau là cùng trục. */
export function axisOf(bearings: readonly number[]): number {
  let cx = 0;
  let cy = 0;
  for (const b of bearings) {
    const r = (2 * b * Math.PI) / 180;
    cx += Math.cos(r);
    cy += Math.sin(r);
  }
  const a = (Math.atan2(cy, cx) * 180) / Math.PI / 2;
  return (a + 180) % 180;
}

export function axisDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % 180;
  return Math.min(d, 180 - d);
}

const arrivalBearing = (e: NetEdge): number => bearingDeg(e.coords[e.coords.length - 2]!, e.coords[e.coords.length - 1]!);

export function clusterSignals(net: NetworkData, radiusM = CLUSTER_RADIUS_M): SignalController[] {
  const phasesOf = new Map<string, Phase[]>();
  for (const p of net.phases) phasesOf.set(p.node, [...(phasesOf.get(p.node) ?? []), p]);
  const sig = net.nodes.filter((n) => n.signal && (phasesOf.get(n.id)?.length ?? 0) > 0);
  const parent = sig.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i]!;
    return i;
  };
  for (let i = 0; i < sig.length; i++) {
    for (let j = i + 1; j < sig.length; j++) {
      if (haversineM([sig[i]!.lon, sig[i]!.lat], [sig[j]!.lon, sig[j]!.lat]) > radiusM) continue;
      const a = find(i);
      const b = find(j);
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  }
  const members = new Map<number, number[]>();
  sig.forEach((_, i) => members.set(find(i), [...(members.get(find(i)) ?? []), i]));

  const edgeById = new Map(net.edges.map((e) => [e.id, e]));
  const moveById = new Map(net.movements.map((m) => [m.id, m]));
  const phaseAxis = (p: Phase): number => axisOf(p.movements.map((mid) => {
    const m = moveById.get(mid);
    const e = m ? edgeById.get(m.fromEdge) : undefined;
    if (!e) throw new Error(`Pha ${p.id} nhắc chuyển động ${mid} không có trong mạng`);
    return arrivalBearing(e);
  }));

  return [...members.values()].map((idx) => {
    const nodes = idx.map((i) => sig[i]!.id);
    const phases = nodes.flatMap((id) => phasesOf.get(id) ?? []);
    const ref = phaseAxis(phases[0]!);
    const g0 = phases.filter((p) => axisDiff(phaseAxis(p), ref) < 45).map((p) => p.id);
    const g1 = phases.filter((p) => axisDiff(phaseAxis(p), ref) >= 45).map((p) => p.id);
    return { id: `c:${nodes[0]!}`, nodes, groups: g1.length > 0 ? [g0, g1] : [g0] };
  });
}
```

`packages/sim/src/signals/fixed-plan.ts`:
```ts
import type { NetworkData } from '@smtf/shared';
import { ALL_RED_S, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, SAT_FLOW_PCU_PER_LANE_H, YELLOW_S } from '../engine/params.ts';
import type { SignalController } from './cluster.ts';
import type { WebsterTiming } from './webster.ts';

/**
 * Tỉ số lưu lượng tới hạn y của từng nhóm pha: lớn nhất trên các cạnh vào của nhóm,
 * y(cạnh) = Σ lưu lượng (PCU/giờ) các chuyển động của pha đi từ cạnh đó / (lưu lượng bão hoà × số làn).
 */
export function criticalRatios(
  ctrl: SignalController, net: NetworkData, flowPcuh: ReadonlyMap<string, number>, satPerLane = SAT_FLOW_PCU_PER_LANE_H,
): number[] {
  const phaseById = new Map(net.phases.map((p) => [p.id, p]));
  const moveById = new Map(net.movements.map((m) => [m.id, m]));
  const lanesOf = new Map(net.edges.map((e) => [e.id, e.lanes]));
  return ctrl.groups.map((group) => {
    let yMax = 0;
    for (const pid of group) {
      const phase = phaseById.get(pid);
      if (!phase) throw new Error(`Bộ điều khiển ${ctrl.id} nhắc pha không có: ${pid}`);
      const byEdge = new Map<string, number>();
      for (const mid of phase.movements) {
        const m = moveById.get(mid);
        if (!m) throw new Error(`Pha ${pid} nhắc chuyển động không có: ${mid}`);
        byEdge.set(m.fromEdge, (byEdge.get(m.fromEdge) ?? 0) + (flowPcuh.get(mid) ?? 0));
      }
      for (const [edgeId, q] of byEdge) yMax = Math.max(yMax, q / (satPerLane * (lanesOf.get(edgeId) ?? 1)));
    }
    return yMax;
  });
}

// Kế hoạch đèn cố định: lần lượt từng nhóm xanh → vàng → đỏ toàn phần.
export interface FixedPlan { controllerId: string; cycleS: number; offsetS: number; greensS: number[]; yellowS: number; allRedS: number }

export function makeFixedPlan(controllerId: string, timing: WebsterTiming, offsetS = 0): FixedPlan {
  return { controllerId, cycleS: timing.cycleS, offsetS, greensS: [...timing.greensS], yellowS: YELLOW_S, allRedS: ALL_RED_S };
}

/** Trạng thái đèn của nhóm `group` tại thời điểm tS. Nhóm duy nhất thì luôn xanh (không có xung đột). */
export function groupStateAt(plan: FixedPlan, group: number, tS: number): number {
  const n = plan.greensS.length;
  if (n === 1) return LIGHT_GREEN;
  let tc = (((tS + plan.offsetS) % plan.cycleS) + plan.cycleS) % plan.cycleS;
  for (let g = 0; g < n; g++) {
    const green = plan.greensS[g]!;
    if (tc < green) return g === group ? LIGHT_GREEN : LIGHT_RED;
    tc -= green;
    if (tc < plan.yellowS) return g === group ? LIGHT_YELLOW : LIGHT_RED;
    tc -= plan.yellowS;
    if (tc < plan.allRedS) return LIGHT_RED;
    tc -= plan.allRedS;
  }
  return LIGHT_RED; // sai số làm tròn ở cuối chu kỳ
}
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: `signals.test.ts` 15 test PASS; sạch. Nếu ca "28 nút có đèn gộp thành 24 bộ điều khiển" lệch vì `network.json` đã dựng lại: dừng, ghi số thật vào báo cáo, không tự sửa số.

- [ ] **Bước 5: Commit**

```bash
git add packages/sim/src/signals
git commit -m "M2: đèn cố định Webster, gộp nút đèn sát nhau, kế hoạch pha theo thời gian"
```

---

### Task 6: Kịch bản OD: định dạng, cửa vào/ra, biên dịch nhu cầu, 3 tệp dữ liệu

**Tệp:**
- Tạo: `packages/sim/src/demand/scenario.ts`, `packages/sim/src/demand/demand.ts`, `data/hoan-kiem/scenarios/sang-cao-diem.json`, `data/hoan-kiem/scenarios/trua.json`, `data/hoan-kiem/scenarios/toi-cuoi-tuan.json`
- Test: `packages/sim/src/demand/demand.test.ts`

**Giao diện:**
- Dùng: `compileNetwork`, `SimNetwork`, `routeTree`, `extractRoute`, `createRouteTable`, `addRoute`, `RouteTable`, `makeGridNetwork` (Task 3); `PCU`, `VEHICLE_CLASSES`, `bearingDeg` (`@smtf/shared`).
- Tạo ra:
  - `type Gate = 'bac' | 'dong' | 'nam' | 'tay'`, `GATES`, `interface OdRow`, `interface Scenario { id; name; description; source; mix; od; closedStreets; warmStartVehicles }`
  - `parseScenario(json: unknown): Scenario` — lỗi bắt đầu bằng "Kịch bản sai định dạng"
  - `totalVehPerHour(s)`, `gateOf(net, lon, lat): Gate`, `interface GateEdges`, `resolveGates(net): GateEdges`
  - `interface DemandStream { entryEdge; ratePerS; routes: Int32Array }`, `interface Demand { scenario; streams; routes; mixCum; avgPcu; movementFlowPcuh; closed; totalVehPerHour }`
  - `closedMask(sn, streets): Uint8Array`, `compileDemand(sn, scenario): Demand`

**Cửa theo hướng:** nút biên được gán cửa theo hướng nhìn từ tâm bbox (Bắc [315°, 45°), Đông [45°, 135°), Nam [135°, 225°), Tây [225°, 315°)). Kịch bản không nhắc id OSM, nên dựng lại `network.json` không làm hỏng kịch bản. Dữ liệu thật: vào/ra Bắc 7/6, Đông 7/7, Nam 7/8, Tây 9/10; mọi cặp OD đều có đường kể cả khi đóng 44 cạnh của 3 phố đi bộ.

**Nguồn số liệu:** số OD là giả định của nhóm dự án, ghi rõ trong trường `source`; tổng: sáng cao điểm 9.900 xe/giờ, trưa 6.100, tối cuối tuần 5.000. Tên phố đóng lấy đúng `rules.json` (tên OSM có tiền tố "Phố ").

- [ ] **Bước 1: Viết dữ liệu kịch bản**

`data/hoan-kiem/scenarios/sang-cao-diem.json`:
```json
{
  "id": "sang-cao-diem",
  "name": "Sáng cao điểm",
  "description": "7:00–8:30 ngày thường; dòng chính từ phía Nam và phía Đông đi vào trung tâm và lên phía Bắc.",
  "source": "Số giả định do nhóm dự án ước lượng, KHÔNG phải số đo. Căn cứ định tính: giờ cao điểm các trục nội đô Hà Nội thường vài nghìn xe/giờ mỗi trục, đa số là xe máy; tỉ lệ loại xe theo spec mục 4. Sẽ hiệu chỉnh bằng số đếm camera ở giai đoạn 4.",
  "mix": { "motorbike": 0.75, "car": 0.22, "bus": 0.03 },
  "od": [
    { "from": "nam", "to": "bac", "vehPerHour": 1500 },
    { "from": "nam", "to": "tay", "vehPerHour": 1100 },
    { "from": "nam", "to": "dong", "vehPerHour": 600 },
    { "from": "dong", "to": "tay", "vehPerHour": 1300 },
    { "from": "dong", "to": "bac", "vehPerHour": 700 },
    { "from": "dong", "to": "nam", "vehPerHour": 500 },
    { "from": "tay", "to": "dong", "vehPerHour": 1000 },
    { "from": "tay", "to": "nam", "vehPerHour": 700 },
    { "from": "tay", "to": "bac", "vehPerHour": 500 },
    { "from": "bac", "to": "nam", "vehPerHour": 900 },
    { "from": "bac", "to": "tay", "vehPerHour": 600 },
    { "from": "bac", "to": "dong", "vehPerHour": 500 }
  ],
  "closedStreets": [],
  "warmStartVehicles": 400
}
```

`data/hoan-kiem/scenarios/trua.json`:
```json
{
  "id": "trua",
  "name": "Buổi trưa",
  "description": "11:00–13:00 ngày thường; lưu lượng khoảng 60% cao điểm sáng, phân bố đều các hướng.",
  "source": "Số giả định do nhóm dự án ước lượng, KHÔNG phải số đo. Căn cứ định tính: giờ cao điểm các trục nội đô Hà Nội thường vài nghìn xe/giờ mỗi trục, đa số là xe máy; tỉ lệ loại xe theo spec mục 4. Sẽ hiệu chỉnh bằng số đếm camera ở giai đoạn 4.",
  "mix": { "motorbike": 0.72, "car": 0.25, "bus": 0.03 },
  "od": [
    { "from": "nam", "to": "bac", "vehPerHour": 700 },
    { "from": "nam", "to": "tay", "vehPerHour": 550 },
    { "from": "nam", "to": "dong", "vehPerHour": 400 },
    { "from": "dong", "to": "tay", "vehPerHour": 650 },
    { "from": "dong", "to": "bac", "vehPerHour": 450 },
    { "from": "dong", "to": "nam", "vehPerHour": 400 },
    { "from": "tay", "to": "dong", "vehPerHour": 650 },
    { "from": "tay", "to": "nam", "vehPerHour": 500 },
    { "from": "tay", "to": "bac", "vehPerHour": 400 },
    { "from": "bac", "to": "nam", "vehPerHour": 650 },
    { "from": "bac", "to": "tay", "vehPerHour": 400 },
    { "from": "bac", "to": "dong", "vehPerHour": 350 }
  ],
  "closedStreets": [],
  "warmStartVehicles": 250
}
```

`data/hoan-kiem/scenarios/toi-cuoi-tuan.json`:
```json
{
  "id": "toi-cuoi-tuan",
  "name": "Tối cuối tuần (phố đi bộ)",
  "description": "19:00–22:00 thứ Sáu đến Chủ nhật; các phố quanh hồ đóng cho xe, xe phải đi vòng ngoài.",
  "source": "Số giả định do nhóm dự án ước lượng, KHÔNG phải số đo. Căn cứ định tính: giờ cao điểm các trục nội đô Hà Nội thường vài nghìn xe/giờ mỗi trục, đa số là xe máy; tỉ lệ loại xe theo spec mục 4. Sẽ hiệu chỉnh bằng số đếm camera ở giai đoạn 4. Danh sách phố đóng lấy đúng data/hoan-kiem/rules.json (pedestrianWeekend).",
  "mix": { "motorbike": 0.8, "car": 0.18, "bus": 0.02 },
  "od": [
    { "from": "nam", "to": "bac", "vehPerHour": 500 },
    { "from": "nam", "to": "tay", "vehPerHour": 450 },
    { "from": "nam", "to": "dong", "vehPerHour": 350 },
    { "from": "dong", "to": "tay", "vehPerHour": 500 },
    { "from": "dong", "to": "bac", "vehPerHour": 350 },
    { "from": "dong", "to": "nam", "vehPerHour": 350 },
    { "from": "tay", "to": "dong", "vehPerHour": 500 },
    { "from": "tay", "to": "nam", "vehPerHour": 400 },
    { "from": "tay", "to": "bac", "vehPerHour": 350 },
    { "from": "bac", "to": "nam", "vehPerHour": 500 },
    { "from": "bac", "to": "tay", "vehPerHour": 400 },
    { "from": "bac", "to": "dong", "vehPerHour": 350 }
  ],
  "closedStreets": ["Phố Đinh Tiên Hoàng", "Phố Lê Thái Tổ", "Phố Hàng Khay"],
  "warmStartVehicles": 200
}
```

- [ ] **Bước 2: Viết test hỏng**

`packages/sim/src/demand/demand.test.ts`:
```ts
import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import rulesJson from '../../../../data/hoan-kiem/rules.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import toiJson from '../../../../data/hoan-kiem/scenarios/toi-cuoi-tuan.json' with { type: 'json' };
import truaJson from '../../../../data/hoan-kiem/scenarios/trua.json' with { type: 'json' };
import { compileNetwork } from '../engine/network.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { compileDemand } from './demand.ts';
import { GATES, gateOf, parseScenario, resolveGates, totalVehPerHour, type Scenario } from './scenario.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 1, speedKmh: 36, signals: true });
const base = {
  id: 'thu', name: 'Thử', description: 'Kịch bản thử', source: 'giả định',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: [{ from: 'bac', to: 'nam', vehPerHour: 3600 }], closedStreets: [], warmStartVehicles: 0,
};

describe('parseScenario', () => {
  it('nhận kịch bản đúng', () => {
    const s = parseScenario(base);
    expect(s.od).toEqual([{ from: 'bac', to: 'nam', vehPerHour: 3600 }]);
    expect(totalVehPerHour(s)).toBe(3600);
  });

  it.each([
    [{ ...base, id: 'Có Dấu' }, 'id'],
    [{ ...base, mix: { motorbike: 0.5, car: 0.2, bus: 0.1 } }, 'tổng mix'],
    [{ ...base, od: [] }, 'od phải là mảng'],
    [{ ...base, od: [{ from: 'bac', to: 'bac', vehPerHour: 1 }] }, 'trùng'],
    [{ ...base, od: [{ from: 'len', to: 'nam', vehPerHour: 1 }] }, 'from/to'],
    [{ ...base, od: [{ from: 'bac', to: 'nam', vehPerHour: -5 }] }, 'vehPerHour'],
    [{ ...base, warmStartVehicles: 1.5 }, 'warmStartVehicles'],
    [{ ...base, source: '' }, 'source'],
  ])('từ chối kịch bản sai (%#)', (json, msg) => {
    expect(() => parseScenario(json)).toThrow(msg);
  });
});

describe('cửa vào/ra', () => {
  it('gateOf theo hướng từ tâm bbox', () => {
    const [w, s, e, n] = grid.bbox;
    expect(gateOf(grid, (w + e) / 2, n + 0.01)).toBe('bac');
    expect(gateOf(grid, e + 0.01, (s + n) / 2)).toBe('dong');
    expect(gateOf(grid, (w + e) / 2, s - 0.01)).toBe('nam');
    expect(gateOf(grid, w - 0.01, (s + n) / 2)).toBe('tay');
  });

  it('lưới 3×3: mỗi cửa có 3 cạnh vào và 3 cạnh ra', () => {
    const g = resolveGates(grid);
    for (const k of GATES) {
      expect(g.entries[k]).toHaveLength(3);
      expect(g.exits[k]).toHaveLength(3);
    }
    expect(g.entries.bac).toEqual(['bN0~g0_2', 'bN1~g1_2', 'bN2~g2_2']);
  });
});

describe('compileDemand', () => {
  const sn = compileNetwork(grid);
  const d = compileDemand(sn, parseScenario(base));

  it('chia đều lưu lượng cho các cạnh vào của cửa', () => {
    expect(d.streams).toHaveLength(3);
    for (const s of d.streams) {
      expect(s.ratePerS).toBeCloseTo(1 / 3, 12);
      expect(s.routes).toHaveLength(3);
    }
  });

  it('mixCum và PCU trung bình: 0,75·0,3 + 0,22·1 + 0,03·2 = 0,505', () => {
    expect(Array.from(d.mixCum)).toEqual([0.75, 0.97, 1]);
    expect(d.avgPcu).toBeCloseTo(0.505, 12);
  });

  it('lưu lượng trên chuyển động cộng lại đúng tổng lưu lượng đi vào nút', () => {
    // Tuyến từ cửa Bắc cột i tới cửa Nam cột j qua 3 + |i − j| nút trong; 9 cặp chia đều nên trung bình 3 + 8/9 nút.
    // Tổng PCU/giờ qua mọi chuyển động = 3600 × 0,505 × (3 + 8/9) = 7070.
    const total = [...d.movementFlowPcuh.values()].reduce((s, q) => s + q, 0);
    expect(total).toBeCloseTo(3600 * 0.505 * (3 + 8 / 9), 6);
  });

  it('phố bị đóng không có trong tuyến nào; tên phố lạ thì ném lỗi', () => {
    const closed = compileDemand(sn, parseScenario({ ...base, closedStreets: ['Phố Dọc 1'] }));
    for (const r of closed.routes.list) for (const e of r.edges) expect(sn.edgeName[e]).not.toBe('Phố Dọc 1');
    expect(() => compileDemand(sn, parseScenario({ ...base, closedStreets: ['Phố Ma'] }))).toThrow('Phố "Phố Ma"');
  });
});

describe('ba kịch bản khu Hồ Gươm', () => {
  const net = loadNetwork(networkJson as unknown);
  const sn = compileNetwork(net);
  const files: Array<[string, unknown]> = [['sang-cao-diem', sangJson], ['trua', truaJson], ['toi-cuoi-tuan', toiJson]];
  const parsed = new Map<string, Scenario>(files.map(([name, json]) => [name, parseScenario(json)]));

  it.each(files)('%s: hợp lệ, id khớp tên tệp, có ghi nguồn, tỉ lệ xe máy ≥ 70%%', (name) => {
    const s = parsed.get(name)!;
    expect(s.id).toBe(name);
    expect(s.source).toContain('giả định');
    expect(s.mix.motorbike).toBeGreaterThanOrEqual(0.7);
  });

  it.each(files)('%s: mọi dòng OD có đường đi trên mạng thật', (name) => {
    const d = compileDemand(sn, parsed.get(name)!);
    expect(d.streams.length).toBeGreaterThanOrEqual(parsed.get(name)!.od.length);
    expect(d.movementFlowPcuh.size).toBeGreaterThan(50);
  });

  it('sáng cao điểm > trưa > tối cuối tuần về tổng lưu lượng', () => {
    const t = (n: string): number => totalVehPerHour(parsed.get(n)!);
    expect(t('sang-cao-diem')).toBeGreaterThan(t('trua'));
    expect(t('trua')).toBeGreaterThan(t('toi-cuoi-tuan'));
  });

  it('tối cuối tuần đóng đúng các phố đi bộ của rules.json', () => {
    const want = (rulesJson.pedestrianWeekend as string[]).map((s) => s.normalize('NFC'));
    expect(parsed.get('toi-cuoi-tuan')!.closedStreets).toEqual(want);
  });
});
```

- [ ] **Bước 3: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/demand`
Mong đợi: FAIL, báo không tìm thấy `./demand.ts`.

- [ ] **Bước 4: Viết mã**

`packages/sim/src/demand/scenario.ts`:
```ts
import { bearingDeg, type NetworkData, type VehicleClass } from '@smtf/shared';

// Kịch bản OD giữa 4 cửa của khu (spec mục 4). Cửa xác định theo hướng của nút biên so với tâm bbox,
// nên không phụ thuộc id OSM: dựng lại network.json không làm hỏng kịch bản.
export type Gate = 'bac' | 'dong' | 'nam' | 'tay';
export const GATES: readonly Gate[] = Object.freeze(['bac', 'dong', 'nam', 'tay']);

export interface OdRow { from: Gate; to: Gate; vehPerHour: number }

export interface Scenario {
  id: string;
  name: string;
  description: string;
  source: string;                       // nguồn ước lượng số liệu
  mix: Record<VehicleClass, number>;    // tỉ lệ loại xe, tổng = 1
  od: OdRow[];
  closedStreets: string[];              // tên phố đóng cho xe (phố đi bộ), so sau chuẩn hoá NFC
  warmStartVehicles: number;            // số xe đặt sẵn trên mạng lúc bắt đầu
}

function fail(msg: string): never {
  throw new Error(`Kịch bản sai định dạng: ${msg}`);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isGate = (v: unknown): v is Gate => GATES.includes(v as Gate);

export function parseScenario(json: unknown): Scenario {
  if (!isObj(json)) fail('cần một object');
  for (const k of ['id', 'name', 'description', 'source']) {
    if (typeof json[k] !== 'string' || json[k] === '') fail(`thiếu trường chữ "${k}"`);
  }
  const id = json.id as string;
  if (!/^[a-z0-9-]+$/.test(id)) fail(`id "${id}" chỉ được gồm a-z, 0-9 và dấu gạch ngang`);
  const mixRaw = json.mix;
  if (!isObj(mixRaw)) fail('thiếu mix');
  const mix = { motorbike: mixRaw.motorbike, car: mixRaw.car, bus: mixRaw.bus };
  for (const [k, v] of Object.entries(mix)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail(`mix.${k} phải là số ≥ 0`);
  }
  const m = mix as Record<VehicleClass, number>;
  if (Math.abs(m.motorbike + m.car + m.bus - 1) > 1e-6) fail('tổng mix phải bằng 1');
  if (!Array.isArray(json.od) || json.od.length === 0) fail('od phải là mảng khác rỗng');
  const od = json.od.map((row: unknown, i: number): OdRow => {
    if (!isObj(row) || !isGate(row.from) || !isGate(row.to)) fail(`od[${i}] cần from/to thuộc ${GATES.join(', ')}`);
    if (row.from === row.to) fail(`od[${i}] có from trùng to`);
    if (typeof row.vehPerHour !== 'number' || !Number.isFinite(row.vehPerHour) || row.vehPerHour < 0) fail(`od[${i}].vehPerHour phải ≥ 0`);
    return { from: row.from, to: row.to, vehPerHour: row.vehPerHour };
  });
  const closed = json.closedStreets;
  if (!Array.isArray(closed) || !closed.every((s) => typeof s === 'string' && s !== '')) fail('closedStreets phải là mảng tên phố');
  const warm = json.warmStartVehicles;
  if (!Number.isInteger(warm) || (warm as number) < 0 || (warm as number) > 5000) fail('warmStartVehicles phải nguyên 0..5000');
  return {
    id, name: json.name as string, description: json.description as string, source: json.source as string,
    mix: m, od, closedStreets: (closed as string[]).map((s) => s.normalize('NFC')), warmStartVehicles: warm as number,
  };
}

export function totalVehPerHour(s: Scenario): number {
  return s.od.reduce((sum, r) => sum + r.vehPerHour, 0);
}

/** Cửa của một điểm theo hướng từ tâm bbox: Bắc [315°, 45°), Đông [45°, 135°), Nam [135°, 225°), Tây [225°, 315°). */
export function gateOf(net: NetworkData, lon: number, lat: number): Gate {
  const [w, s, e, n] = net.bbox;
  const b = bearingDeg([(w + e) / 2, (s + n) / 2], [lon, lat]);
  if (b >= 315 || b < 45) return 'bac';
  if (b < 135) return 'dong';
  if (b < 225) return 'nam';
  return 'tay';
}

export interface GateEdges { entries: Record<Gate, string[]>; exits: Record<Gate, string[]> }

/** Cạnh vào (từ nút biên) và cạnh ra (tới nút biên) của từng cửa, theo thứ tự trong mạng. */
export function resolveGates(net: NetworkData): GateEdges {
  const byId = new Map(net.nodes.map((n) => [n.id, n]));
  const empty = (): Record<Gate, string[]> => ({ bac: [], dong: [], nam: [], tay: [] });
  const out: GateEdges = { entries: empty(), exits: empty() };
  for (const e of net.edges) {
    const f = byId.get(e.from);
    const t = byId.get(e.to);
    if (!f || !t) throw new Error(`Cạnh ${e.id} trỏ tới nút không có`);
    if (f.boundary && !t.boundary) out.entries[gateOf(net, f.lon, f.lat)].push(e.id);
    if (t.boundary && !f.boundary) out.exits[gateOf(net, t.lon, t.lat)].push(e.id);
  }
  return out;
}
```

`packages/sim/src/demand/demand.ts`:
```ts
import { PCU, VEHICLE_CLASSES } from '@smtf/shared';
import type { SimNetwork } from '../engine/network.ts';
import { addRoute, createRouteTable, extractRoute, routeTree, type RouteTable, type RouteTree } from '../routing/static-route.ts';
import { resolveGates, totalVehPerHour, type Scenario } from './scenario.ts';

// Dòng xe Poisson ở một cạnh vào; mỗi xe chọn đều một tuyến trong `routes`.
export interface DemandStream { entryEdge: number; ratePerS: number; routes: Int32Array }

export interface Demand {
  scenario: Scenario;
  streams: DemandStream[];
  routes: RouteTable;
  mixCum: Float64Array;                 // tích luỹ tỉ lệ theo mã loại xe
  avgPcu: number;                       // PCU trung bình một xe theo mix
  movementFlowPcuh: Map<string, number>; // lưu lượng giả định trên mỗi chuyển động (PCU/giờ), cho Webster
  closed: Uint8Array;
  totalVehPerHour: number;
}

export function closedMask(sn: SimNetwork, streets: readonly string[]): Uint8Array {
  const want = new Set(streets.map((s) => s.normalize('NFC')));
  const mask = new Uint8Array(sn.edgeIds.length);
  const seen = new Set<string>();
  sn.edgeName.forEach((name, e) => {
    if (want.has(name)) {
      mask[e] = 1;
      seen.add(name);
    }
  });
  for (const s of want) if (!seen.has(s)) throw new Error(`Phố "${s}" trong closedStreets không có trong mạng`);
  return mask;
}

export function compileDemand(sn: SimNetwork, scenario: Scenario): Demand {
  const closed = closedMask(sn, scenario.closedStreets);
  const gates = resolveGates(sn.source);
  const routes = createRouteTable();
  const trees = new Map<number, RouteTree>();
  const flowVeh = new Float64Array(sn.movementIds.length);
  const streams: DemandStream[] = [];
  const toIdx = (ids: readonly string[]): number[] => ids.map((id) => sn.edgeIndex.get(id)!).filter((e) => !closed[e]);

  for (const row of scenario.od) {
    if (row.vehPerHour <= 0) continue;
    const exits = toIdx(gates.exits[row.to]);
    const perEntry: Array<{ entry: number; ids: number[] }> = [];
    for (const entry of toIdx(gates.entries[row.from])) {
      let tree = trees.get(entry);
      if (!tree) {
        tree = routeTree(sn, entry, closed);
        trees.set(entry, tree);
      }
      const ids: number[] = [];
      for (const exit of exits) {
        const key = `${entry}>${exit}`;
        let id = routes.byKey.get(key);
        if (id === undefined) {
          const r = extractRoute(sn, tree, exit);
          if (!r) continue;
          id = addRoute(routes, key, r);
        }
        ids.push(id);
      }
      if (ids.length > 0) perEntry.push({ entry, ids });
    }
    if (perEntry.length === 0) throw new Error(`Kịch bản ${scenario.id}: cặp cửa ${row.from} → ${row.to} không có đường đi nào`);
    const rate = row.vehPerHour / 3600 / perEntry.length;
    for (const p of perEntry) {
      streams.push({ entryEdge: p.entry, ratePerS: rate, routes: Int32Array.from(p.ids) });
      for (const id of p.ids) {
        for (const m of routes.list[id]!.moves) flowVeh[m] = flowVeh[m]! + rate / p.ids.length;
      }
    }
  }

  const shares = VEHICLE_CLASSES.map((c) => scenario.mix[c]);
  const mixCum = new Float64Array(shares.length);
  shares.reduce((acc, v, i) => (mixCum[i] = acc + v), 0);
  mixCum[mixCum.length - 1] = 1;
  const avgPcu = VEHICLE_CLASSES.reduce((s, c) => s + scenario.mix[c] * PCU[c], 0);
  const movementFlowPcuh = new Map<string, number>();
  flowVeh.forEach((q, m) => {
    if (q > 0) movementFlowPcuh.set(sn.movementIds[m]!, q * 3600 * avgPcu);
  });
  return { scenario, streams, routes, mixCum, avgPcu, movementFlowPcuh, closed, totalVehPerHour: totalVehPerHour(scenario) };
}
```

- [ ] **Bước 5: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: `demand.test.ts` 23 test PASS; sạch.

- [ ] **Bước 6: Commit**

```bash
git add packages/sim/src/demand data/hoan-kiem/scenarios
git commit -m "M2: kịch bản OD theo 4 cửa, biên dịch nhu cầu, 3 kịch bản Hồ Gươm có ghi nguồn"
```

---

### Task 7: Trạng thái động, làn, sinh xe, chèn vào cửa, nạp sẵn, bất biến

**Tệp:**
- Tạo: `packages/sim/src/engine/state.ts`, `packages/sim/src/engine/lanes.ts`, `packages/sim/src/engine/spawner.ts`, `packages/sim/src/engine/prefill.ts`, `packages/sim/src/engine/invariants.ts`
- Test: `packages/sim/src/engine/spawner.test.ts`

**Giao diện:**
- Dùng: `createStore`, `allocSlot`, `VehicleStore` (Task 2); `createRng`, `rngNext`, `rngInt`, `rngExp` (Task 2); `nearestAhead`, `slotGaps`, `overlaps` (Task 4); `Demand`, `DemandStream`, `compileDemand`, `parseScenario` (Task 6); `SimNetwork`, `RouteTable` (Task 3).
- Tạo ra:
  - `interface PendingVehicle`, `interface SimState { time; steps; rng; nextId; spawned; arrived; tripTimeSum; store; lanes; pending; nextArrival }`, `createState(sn, seed, streamCount)`, `pendingCount(st)`
  - `insertSorted(st, lane, slot)`, `removeFromLane(st, lane, slot)`, `sortLane(st, lane)` — làn tăng dần theo (pos, id)
  - `interface PlaceOptions`, `placeVehicle(st, o): number` (không tăng `spawned`), `pickClass(mixCum, u)`, `interface SlotPick`, `createSlotPick()`, `bestSlotAt(sn, st, edge, cls, pos, out)`
  - `initArrivals(st, demand)`, `generateArrivals(st, demand, untilT)`, `insertPending(sn, st): number`
  - `prefill(sn, st, demand, count, maxTries?): number` (tăng `spawned`)
  - `interface Conservation`, `conservation(st)`, `findOverlaps(st, tol?)`, `laneConsistency(sn, st, routes)`

**Quy ước:** `pos` là vị trí đầu xe tính từ đầu cạnh (m); đuôi xe = `pos − lengthM`. Bảo toàn: `spawned = pending + active + arrived` (xe nạp sẵn tính vào `spawned`).

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/engine/spawner.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { compileDemand } from '../demand/demand.ts';
import { parseScenario } from '../demand/scenario.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { conservation, findOverlaps, laneConsistency } from './invariants.ts';
import { insertSorted, removeFromLane, sortLane } from './lanes.ts';
import { compileNetwork } from './network.ts';
import { CLS_CAR, CLS_MOTORBIKE } from './params.ts';
import { prefill } from './prefill.ts';
import { generateArrivals, initArrivals, insertPending, pickClass, placeVehicle } from './spawner.ts';
import { createState, pendingCount } from './state.ts';

const sn = compileNetwork(makeGridNetwork({ cols: 4, rows: 4, blockM: 120, lanes: 2, speedKmh: 36, signals: true }));
const scenario = parseScenario({
  id: 'thu', name: 'Thử', description: 'Thử', source: 'giả định',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: [{ from: 'tay', to: 'dong', vehPerHour: 2400 }, { from: 'bac', to: 'nam', vehPerHour: 1200 }],
  closedStreets: [], warmStartVehicles: 0,
});
const demand = compileDemand(sn, scenario);
const fresh = (seed = 1) => {
  const st = createState(sn, seed, demand.streams.length);
  initArrivals(st, demand);
  return st;
};

describe('làn sắp theo (pos, id)', () => {
  it('chèn, xoá, sắp lại', () => {
    const st = fresh();
    const e = demand.routes.list[0]!.edges[0]!;
    const lane = sn.edgeLaneStart[e]!;
    const mk = (id: number, pos: number) => placeVehicle(st, { id, cls: CLS_CAR, route: 0, step: 0, edge: e, lane, sub: -1, pos, speed: 0, v0f: 1, spawnT: 0 });
    const a = mk(1, 50);
    const b = mk(2, 10);
    const c = mk(3, 30);
    expect(st.lanes[lane]).toEqual([b, c, a]);
    st.store.pos[b] = 40;
    sortLane(st, lane);
    expect(st.lanes[lane]).toEqual([c, b, a]);
    removeFromLane(st, lane, b);
    expect(st.lanes[lane]).toEqual([c, a]);
    expect(() => removeFromLane(st, lane, b)).toThrow('không nằm trong làn');
    st.store.pos[b] = 30;
    insertSorted(st, lane, b);
    expect(st.lanes[lane]).toEqual([b, c, a]); // cùng pos thì id nhỏ đứng trước
  });
});

describe('sinh xe theo OD', () => {
  it('pickClass theo tỉ lệ tích luỹ', () => {
    expect([0, 0.749, 0.75, 0.969, 0.97, 0.9999].map((u) => pickClass(demand.mixCum, u))).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it('1 giờ sinh ≈ 3.600 xe (±4σ), tỉ lệ loại xe ≈ 75/22/3', () => {
    const st = fresh(11);
    generateArrivals(st, demand, 3600);
    const all = st.pending.flat();
    expect(all.length).toBe(st.spawned);
    expect(st.spawned).toBeGreaterThan(3600 - 240);
    expect(st.spawned).toBeLessThan(3600 + 240);
    const share = (c: number) => all.filter((p) => p.cls === c).length / all.length;
    expect(share(CLS_MOTORBIKE)).toBeCloseTo(0.75, 1);
    expect(share(CLS_CAR)).toBeCloseTo(0.22, 1);
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length); // id không trùng
  });

  it('cùng seed sinh ra cùng dãy xe', () => {
    const a = fresh(5);
    const b = fresh(5);
    generateArrivals(a, demand, 600);
    generateArrivals(b, demand, 600);
    expect(b.pending).toEqual(a.pending);
  });
});

describe('chèn xe vào cửa', () => {
  it('xe vào đầu cạnh khi có chỗ; hàng chờ còn lại được giữ; bảo toàn số xe', () => {
    const st = fresh(2);
    generateArrivals(st, demand, 60);
    const before = pendingCount(st);
    const n = insertPending(sn, st);
    expect(n).toBeGreaterThan(0);
    expect(pendingCount(st)).toBe(before - n);
    expect(conservation(st).ok).toBe(true);
    expect(findOverlaps(st)).toEqual([]);
    expect(laneConsistency(sn, st, demand.routes)).toEqual([]);
  });

  it('cửa bị chặn sát vạch đầu thì không chèn thêm', () => {
    const st = fresh(3);
    generateArrivals(st, demand, 60);
    for (const e of sn.entryEdges) {
      for (let l = sn.edgeLaneStart[e]!; l < sn.edgeLaneStart[e]! + sn.edgeLanes[e]!; l++) {
        placeVehicle(st, { id: 900_000 + l, cls: CLS_CAR, route: 0, step: 0, edge: e, lane: l, sub: -1, pos: 5, speed: 0, v0f: 1, spawnT: 0 });
      }
    }
    expect(insertPending(sn, st)).toBe(0);
  });
});

describe('nạp sẵn', () => {
  it('đặt đúng số xe, không xuyên nhau, đúng tuyến, tăng spawned', () => {
    const st = fresh(4);
    expect(prefill(sn, st, demand, 500)).toBe(500);
    expect(st.store.count).toBe(500);
    expect(st.spawned).toBe(500);
    expect(findOverlaps(st)).toEqual([]);
    expect(laneConsistency(sn, st, demand.routes)).toEqual([]);
    expect(conservation(st).ok).toBe(true);
  });

  it('xác định theo seed', () => {
    const a = fresh(9);
    const b = fresh(9);
    prefill(sn, a, demand, 200);
    prefill(sn, b, demand, 200);
    expect(Array.from(b.store.pos)).toEqual(Array.from(a.store.pos));
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/engine/spawner.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./invariants.ts`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/engine/state.ts`:
```ts
import { createStore, type VehicleStore } from '../vehicles/store.ts';
import type { SimNetwork } from './network.ts';
import { createRng, type Rng } from './rng.ts';

export interface PendingVehicle { id: number; cls: number; route: number; v0f: number; spawnT: number }

// Toàn bộ trạng thái động của sim. Hash trạng thái được tính từ đúng các trường này.
// M3 sẽ thêm luồng RNG riêng cho định tuyến (ref-m3 mục 9), không dùng chung `rng` sinh xe.
export interface SimState {
  time: number;          // = steps × DT
  steps: number;
  rng: Rng;              // luồng RNG sinh xe
  nextId: number;
  spawned: number;       // đã sinh (gồm cả xe nạp sẵn)
  arrived: number;
  tripTimeSum: number;
  store: VehicleStore;
  lanes: number[][];     // theo làn toàn cục: slot xe, tăng dần theo (pos, id)
  pending: PendingVehicle[][]; // theo chỉ số cạnh: hàng chờ vào ở cạnh vào khu
  nextArrival: Float64Array;   // theo dòng nhu cầu: thời điểm xe kế tiếp đến
}

export function createState(sn: SimNetwork, seed: number, streamCount: number): SimState {
  return {
    time: 0, steps: 0, rng: createRng(seed), nextId: 1, spawned: 0, arrived: 0, tripTimeSum: 0,
    store: createStore(1024),
    lanes: Array.from({ length: sn.laneCount }, () => []),
    pending: Array.from({ length: sn.edgeIds.length }, () => []),
    nextArrival: new Float64Array(streamCount).fill(Infinity),
  };
}

export function pendingCount(st: SimState): number {
  let n = 0;
  for (const q of st.pending) n += q.length;
  return n;
}
```

`packages/sim/src/engine/lanes.ts`:
```ts
import type { VehicleStore } from '../vehicles/store.ts';
import type { SimState } from './state.ts';

// Mỗi làn giữ danh sách slot tăng dần theo (pos, id): đuôi hàng ở đầu mảng, xe dẫn đầu ở cuối mảng.
const before = (s: VehicleStore, a: number, b: number): boolean =>
  s.pos[a]! < s.pos[b]! || (s.pos[a] === s.pos[b] && s.id[a]! < s.id[b]!);

export function insertSorted(st: SimState, lane: number, slot: number): void {
  const arr = st.lanes[lane]!;
  let k = 0;
  while (k < arr.length && before(st.store, arr[k]!, slot)) k++;
  arr.splice(k, 0, slot);
}

export function removeFromLane(st: SimState, lane: number, slot: number): void {
  const arr = st.lanes[lane]!;
  const k = arr.indexOf(slot);
  if (k < 0) throw new Error(`Xe ở slot ${slot} không nằm trong làn ${lane}`);
  arr.splice(k, 1);
}

/** Sắp chèn: mảng gần như đã sắp nên gần O(n). */
export function sortLane(st: SimState, lane: number): void {
  const arr = st.lanes[lane]!;
  for (let k = 1; k < arr.length; k++) {
    const x = arr[k]!;
    let j = k - 1;
    while (j >= 0 && before(st.store, x, arr[j]!)) {
      arr[j + 1] = arr[j]!;
      j--;
    }
    arr[j + 1] = x;
  }
}
```

`packages/sim/src/engine/spawner.ts`:
```ts
import type { Demand, DemandStream } from '../demand/demand.ts';
import { nearestAhead, slotGaps } from '../vehicles/motorbike.ts';
import { allocSlot } from '../vehicles/store.ts';
import { insertSorted } from './lanes.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS } from './params.ts';
import { rngExp, rngInt, rngNext } from './rng.ts';
import type { PendingVehicle, SimState } from './state.ts';

export interface PlaceOptions {
  id: number; cls: number; route: number; step: number; edge: number; lane: number; sub: number;
  pos: number; speed: number; v0f: number; spawnT: number;
}

/** Đặt xe vào làn (không kiểm chỗ, không tăng `spawned`: nơi gọi tự lo). Trả slot. */
export function placeVehicle(st: SimState, o: PlaceOptions): number {
  const s = st.store;
  const i = allocSlot(s);
  s.id[i] = o.id;
  s.cls[i] = o.cls;
  s.route[i] = o.route;
  s.step[i] = o.step;
  s.edge[i] = o.edge;
  s.lane[i] = o.lane;
  s.sub[i] = o.sub;
  s.pos[i] = o.pos;
  s.speed[i] = o.speed;
  s.v0f[i] = o.v0f;
  s.spawnT[i] = o.spawnT;
  s.lastLc[i] = -Infinity;
  s.mark[i] = 0;
  insertSorted(st, o.lane, i);
  return i;
}

/** Chọn mã loại xe theo tỉ lệ tích luỹ. */
export function pickClass(mixCum: Float64Array, u: number): number {
  let c = 0;
  while (c < mixCum.length - 1 && u >= mixCum[c]!) c++;
  return c;
}

export interface SlotPick { lane: number; sub: number; ahead: number; behind: number; leader: number }

export const createSlotPick = (): SlotPick => ({ lane: -1, sub: -1, ahead: -Infinity, behind: -Infinity, leader: -1 });

/** Chỗ (làn, nửa làn) rộng nhất trên cạnh tại vị trí pos cho loại xe cls. Hoà thì giữ chỗ đứng trước. */
export function bestSlotAt(sn: SimNetwork, st: SimState, edge: number, cls: number, pos: number, out: SlotPick): void {
  const p = CLASS_PARAMS[cls]!;
  Object.assign(out, createSlotPick());
  const first = sn.edgeLaneStart[edge]!;
  const subMin = p.fullWidth ? -1 : 0;
  const subMax = p.fullWidth ? -1 : 1;
  for (let l = first; l < first + sn.edgeLanes[edge]!; l++) {
    for (let sb = subMin; sb <= subMax; sb++) {
      const g = slotGaps(st.store, st.lanes[l]!, -1, pos, p.lengthM, sb);
      if (Math.min(g.ahead, g.behind) > Math.min(out.ahead, out.behind)) {
        out.lane = l;
        out.sub = sb;
        out.ahead = g.ahead;
        out.behind = g.behind;
        out.leader = nearestAhead(st.store, st.lanes[l]!, -1, pos, sb);
      }
    }
  }
}

export function initArrivals(st: SimState, demand: Demand): void {
  demand.streams.forEach((sm, k) => {
    st.nextArrival[k] = rngExp(st.rng, sm.ratePerS);
  });
}

function newPending(st: SimState, demand: Demand, sm: DemandStream, t: number): PendingVehicle {
  const cls = pickClass(demand.mixCum, rngNext(st.rng));
  const route = sm.routes[rngInt(st.rng, sm.routes.length)]!;
  const v0f = 0.9 + 0.2 * rngNext(st.rng);
  st.spawned++;
  return { id: st.nextId++, cls, route, v0f, spawnT: t };
}

/** Sinh mọi xe có thời điểm đến ≤ untilT vào hàng chờ của cạnh vào (dòng Poisson theo từng dòng nhu cầu). */
export function generateArrivals(st: SimState, demand: Demand, untilT: number): void {
  demand.streams.forEach((sm, k) => {
    while (st.nextArrival[k]! <= untilT) {
      const t = st.nextArrival[k]!;
      st.pending[sm.entryEdge]!.push(newPending(st, demand, sm, t));
      st.nextArrival[k] = t + rngExp(st.rng, sm.ratePerS);
    }
  });
}

const pick = createSlotPick();

/** Đưa xe từ hàng chờ vào đầu cạnh vào nếu có chỗ; mỗi cạnh tối đa 2 × số làn xe mỗi bước. */
export function insertPending(sn: SimNetwork, st: SimState): number {
  let inserted = 0;
  for (const e of sn.entryEdges) {
    const q = st.pending[e]!;
    let budget = 2 * sn.edgeLanes[e]!;
    while (q.length > 0 && budget > 0) {
      budget--;
      const pv = q[0]!;
      const p = CLASS_PARAMS[pv.cls]!;
      bestSlotAt(sn, st, e, pv.cls, 0, pick);
      if (pick.ahead < p.s0 + 1) break;
      const v0 = sn.edgeSpeed[e]! * p.speedFactor * pv.v0f;
      const speed = pick.leader < 0 ? v0 : Math.min(v0, st.store.speed[pick.leader]!);
      placeVehicle(st, {
        id: pv.id, cls: pv.cls, route: pv.route, step: 0, edge: e, lane: pick.lane, sub: pick.sub,
        pos: 0, speed, v0f: pv.v0f, spawnT: pv.spawnT,
      });
      q.shift();
      inserted++;
    }
  }
  return inserted;
}
```

`packages/sim/src/engine/prefill.ts`:
```ts
import type { Demand } from '../demand/demand.ts';
import { slotGaps } from '../vehicles/motorbike.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS } from './params.ts';
import { rngInt, rngNext } from './rng.ts';
import { pickClass, placeVehicle } from './spawner.ts';
import type { SimState } from './state.ts';

const PREFILL_CLEARANCE_M = 2;

/**
 * Đặt sẵn tối đa `count` xe đứng yên rải trên các tuyến của kịch bản (khởi động nóng, và giữ đủ xe khi đo hiệu năng).
 * Mỗi lần thử chọn dòng theo cường độ, tuyến, cạnh, làn, vị trí ngẫu nhiên; bỏ qua nếu không đủ khoảng trống.
 * Trả số xe đã đặt; tăng `spawned` tương ứng.
 */
export function prefill(sn: SimNetwork, st: SimState, demand: Demand, count: number, maxTries = count * 20): number {
  if (demand.streams.length === 0 || count <= 0) return 0;
  const cum = new Float64Array(demand.streams.length);
  demand.streams.reduce((acc, s, k) => (cum[k] = acc + s.ratePerS), 0);
  const total = cum[cum.length - 1]!;
  let placed = 0;
  for (let t = 0; t < maxTries && placed < count; t++) {
    const u = rngNext(st.rng) * total;
    let k = 0;
    while (k < cum.length - 1 && u >= cum[k]!) k++;
    const sm = demand.streams[k]!;
    const routeId = sm.routes[rngInt(st.rng, sm.routes.length)]!;
    const route = demand.routes.list[routeId]!;
    const step = rngInt(st.rng, route.edges.length);
    const e = route.edges[step]!;
    const cls = pickClass(demand.mixCum, rngNext(st.rng));
    const p = CLASS_PARAMS[cls]!;
    const len = sn.edgeLength[e]!;
    const room = len - p.lengthM - 2 * p.s0;
    const posU = rngNext(st.rng);
    const lane = sn.edgeLaneStart[e]! + rngInt(st.rng, sn.edgeLanes[e]!);
    const sub = p.fullWidth ? -1 : rngInt(st.rng, 2);
    if (room <= 0) continue;
    const pos = p.lengthM + p.s0 + posU * room; // cả thân xe nằm trong cạnh, cách vạch cuối ≥ s0
    const g = slotGaps(st.store, st.lanes[lane]!, -1, pos, p.lengthM, sub);
    if (g.ahead < PREFILL_CLEARANCE_M || g.behind < PREFILL_CLEARANCE_M) continue;
    placeVehicle(st, {
      id: st.nextId++, cls, route: routeId, step, edge: e, lane, sub, pos, speed: 0,
      v0f: 0.9 + 0.2 * rngNext(st.rng), spawnT: st.time,
    });
    st.spawned++;
    placed++;
  }
  return placed;
}
```

`packages/sim/src/engine/invariants.ts`:
```ts
import { overlaps } from '../vehicles/motorbike.ts';
import type { RouteTable } from '../routing/static-route.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS } from './params.ts';
import { pendingCount, type SimState } from './state.ts';

// Bất biến dùng trong test (spec mục 10): bảo toàn số xe, xe không xuyên nhau, dữ liệu làn nhất quán.

export interface Conservation { spawned: number; pending: number; active: number; arrived: number; ok: boolean }

export function conservation(st: SimState): Conservation {
  const pending = pendingCount(st);
  const active = st.store.count;
  return { spawned: st.spawned, pending, active, arrived: st.arrived, ok: st.spawned === pending + active + st.arrived };
}

/** Mọi cặp xe chồng ngang trong cùng làn: đuôi xe trước phải không nhỏ hơn đầu xe sau. */
export function findOverlaps(st: SimState, tol = 1e-6): string[] {
  const s = st.store;
  const out: string[] = [];
  st.lanes.forEach((arr, l) => {
    for (const i of arr) {
      for (const j of arr) {
        if (i === j || !overlaps(s.sub[i]!, s.sub[j]!) || s.pos[j]! < s.pos[i]!) continue;
        const gap = s.pos[j]! - CLASS_PARAMS[s.cls[j]!]!.lengthM - s.pos[i]!;
        if (gap < -tol) out.push(`Làn ${l}: xe ${s.id[i]} xuyên xe ${s.id[j]} (${gap.toFixed(3)} m)`);
      }
    }
  });
  return out;
}

/** Mỗi xe sống nằm đúng một làn, làn thuộc cạnh của xe, cạnh khớp tuyến, nửa làn hợp loại xe. */
export function laneConsistency(sn: SimNetwork, st: SimState, routes: RouteTable): string[] {
  const s = st.store;
  const out: string[] = [];
  const seen = new Map<number, number>();
  st.lanes.forEach((arr, l) => {
    for (const i of arr) {
      seen.set(i, (seen.get(i) ?? 0) + 1);
      if (s.lane[i] !== l) out.push(`Xe ${s.id[i]} ghi làn ${s.lane[i]} nhưng nằm ở làn ${l}`);
      if (sn.laneEdge[l] !== s.edge[i]) out.push(`Xe ${s.id[i]}: làn ${l} không thuộc cạnh ${s.edge[i]}`);
    }
  });
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    if (seen.get(i) !== 1) out.push(`Xe ${s.id[i]} nằm ở ${seen.get(i) ?? 0} làn`);
    const route = routes.list[s.route[i]!];
    if (!route || route.edges[s.step[i]!] !== s.edge[i]) out.push(`Xe ${s.id[i]}: cạnh không khớp tuyến`);
    const full = CLASS_PARAMS[s.cls[i]!]!.fullWidth;
    if (full ? s.sub[i] !== -1 : s.sub[i] !== 0 && s.sub[i] !== 1) out.push(`Xe ${s.id[i]}: nửa làn ${s.sub[i]} sai loại xe`);
  }
  return out;
}
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: `spawner.test.ts` 8 test PASS; sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/sim/src/engine/state.ts packages/sim/src/engine/lanes.ts packages/sim/src/engine/spawner.ts packages/sim/src/engine/prefill.ts packages/sim/src/engine/invariants.ts packages/sim/src/engine/spawner.test.ts
git commit -m "M2: trạng thái sim, sinh xe Poisson theo OD, chèn vào cửa, nạp sẵn, kiểm bất biến"
```

---

### Task 8: Bước mô phỏng: xe máy chen ngang, bám xe, qua nút, ra khỏi khu

**Tệp:**
- Tạo: `packages/sim/src/engine/downstream.ts`, `packages/sim/src/engine/lane-pass.ts`, `packages/sim/src/engine/lateral-pass.ts`, `packages/sim/src/engine/step.ts`
- Test: `packages/sim/src/engine/step.test.ts`

**Giao diện:**
- Dùng: mọi thứ của Task 2, 4, 7; `addRoute`, `extractRoute`, `routeTree`, `createRouteTable`, `compileNetwork`, `makeGridNetwork` (Task 3, trong test).
- Tạo ra:
  - `interface Downstream { lane; sub; space; tail }`, `createDownstream()`, `downstreamSpace(sn, st, edge, cls, out)`
  - `longitudinalPass(sn, st, routes, moveState)`, `lateralPass(sn, st)`
  - `stepSim(sn: SimNetwork, st: SimState, routes: RouteTable, moveState: Uint8Array): void` — `moveState[m]` là `LIGHT_*` của chuyển động `m` trong cả bước

**Thuật toán một bước (xác định, không dùng đồng hồ):**
1. `lateralPass`: xe máy bị chặn xét khe chen (Task 4).
2. `longitudinalPass`: duyệt từng làn, xe dẫn đầu trước. Mỗi xe tìm xe chặn gần nhất đã cập nhật trong cùng làn (một biến chặn cho mỗi nửa làn; ô tô lấy cái gần hơn).
   - Có xe chặn: IDM theo đuôi xe đó; kẹp vị trí ≤ đuôi − 0,1 m.
   - Không có, cạnh cuối tuyến: đường trống; qua vạch cuối thì ra khỏi khu (`arrived++`, cộng thời gian chuyến).
   - Không có, còn cạnh sau: tính chỗ trống đầu cạnh sau (`downstreamSpace`). Đèn xanh, hoặc vàng mà không kịp dừng (`toLine ≤ v²/2b`): bám theo đuôi xe cuối hàng bên kia nút (gap = toLine + space; space có thể âm khi xe dài còn thò về cạnh này). Đèn đỏ: vật cản ở vạch, kẹp vị trí ≤ cuối cạnh − 0,05 m.
   - Qua vạch thì chuyển sang làn/nửa làn đã chọn của cạnh sau, `pos` mới = quãng vượt, **kẹp ≤ chiều dài cạnh sau − 0,05 m** (mạng thật có 45 cạnh ngắn hơn 5 m, ngắn nhất 1,07 m; nguyên mẫu đã gặp xe xuyên nhau khi thiếu phép kẹp này — test "cạnh rất ngắn" giữ lại lỗi đó).
3. Sắp lại mọi làn theo (pos, id); `steps += 1`, `time = steps × DT`.

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/engine/step.test.ts`:
```ts
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addRoute, createRouteTable, extractRoute, routeTree } from '../routing/static-route.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { conservation, findOverlaps, laneConsistency } from './invariants.ts';
import { compileNetwork, type SimNetwork } from './network.ts';
import { CLASS_PARAMS, CLS_BUS, CLS_CAR, CLS_MOTORBIKE, LIGHT_GREEN, LIGHT_RED, STOP_EPS_M } from './params.ts';
import { placeVehicle } from './spawner.ts';
import { createState, type SimState } from './state.ts';
import { stepSim } from './step.ts';

// Phố thẳng Tây → Đông: bW0 → g0_0 → g1_0 → g2_0 → bE0, mỗi đoạn 100 m.
function setup(lanes: number) {
  const sn = compileNetwork(makeGridNetwork({ cols: 3, rows: 1, blockM: 100, lanes, speedKmh: 36, signals: true }));
  const routes = createRouteTable();
  const from = sn.edgeIndex.get('bW0~g0_0')!;
  const to = sn.edgeIndex.get('g2_0~bE0')!;
  const route = addRoute(routes, 'thang', extractRoute(sn, routeTree(sn, from, new Uint8Array(sn.edgeIds.length)), to)!);
  const st = createState(sn, 1, 0);
  const green = new Uint8Array(sn.movementIds.length).fill(LIGHT_GREEN);
  const red = new Uint8Array(sn.movementIds.length).fill(LIGHT_RED);
  let nextId = 1;
  const put = (cls: number, step: number, pos: number, opts: { lane?: number; sub?: number; speed?: number } = {}): number => {
    const e = routes.list[route]!.edges[step]!;
    st.spawned++;
    return placeVehicle(st, {
      id: nextId++, cls, route, step, edge: e, lane: sn.edgeLaneStart[e]! + (opts.lane ?? 0),
      sub: CLASS_PARAMS[cls]!.fullWidth ? -1 : (opts.sub ?? 0), pos, speed: opts.speed ?? 0, v0f: 1, spawnT: 0,
    });
  };
  return { sn, routes, route, st, green, red, put, entry: from };
}

function check(sn: SimNetwork, st: SimState, routes: ReturnType<typeof createRouteTable>): void {
  expect(findOverlaps(st)).toEqual([]);
  expect(laneConsistency(sn, st, routes)).toEqual([]);
  expect(conservation(st).ok).toBe(true);
}

describe('stepSim', () => {
  it('đèn xanh: một ô tô đi hết 4 đoạn (400 m) rồi ra khỏi khu', () => {
    const { sn, routes, st, green, put } = setup(1);
    put(CLS_CAR, 0, 5, { speed: 10 });
    let k = 0;
    while (st.store.count > 0 && k < 400) {
      stepSim(sn, st, routes, green);
      k++;
    }
    expect(st.arrived).toBe(1);
    expect(st.time).toBe(k * 0.5);
    // 395 m ở 10 m/s = 39,5 s; ghi nhận đến ở cuối bước vượt vạch nên trong [39,5; 40,5].
    expect(st.tripTimeSum).toBeGreaterThanOrEqual(39.5);
    expect(st.tripTimeSum).toBeLessThanOrEqual(40.5);
  });

  it('đèn đỏ: xe dừng trước vạch cuối cạnh và không bao giờ sang cạnh sau', () => {
    const { sn, routes, st, red, put, entry } = setup(1);
    const i = put(CLS_CAR, 0, 5, { speed: 10 });
    for (let k = 0; k < 200; k++) {
      stepSim(sn, st, routes, red);
      expect(st.store.edge[i]).toBe(entry);
      expect(st.store.pos[i]).toBeLessThanOrEqual(sn.edgeLength[entry]! - STOP_EPS_M + 1e-9);
    }
    expect(st.store.speed[i]).toBeLessThan(0.01);
  });

  it('hàng đợi 12 ô tô trước đèn đỏ: không xuyên nhau, mỗi xe chiếm ≈ dài xe + s0', () => {
    const { sn, routes, st, red, put, entry } = setup(1);
    for (let k = 0; k < 12; k++) put(CLS_CAR, 0, 5 + k * 8, { speed: 8 });
    for (let k = 0; k < 300; k++) {
      stepSim(sn, st, routes, red);
      check(sn, st, routes);
    }
    const lane = st.lanes[sn.edgeLaneStart[entry]!]!;
    const queue = sn.edgeLength[entry]! - (st.store.pos[lane[0]!]! - 4.5);
    expect(queue / 12).toBeGreaterThan(4.5 + 1.5);
    expect(queue / 12).toBeLessThan(4.5 + 3);
  });

  it('xe máy xếp hàng dày hơn ô tô: 24 xe máy chiếm ít chỗ hơn 12 ô tô', () => {
    const queueLen = (cls: number, n: number): number => {
      const { sn, routes, st, red, put, entry } = setup(1);
      for (let k = 0; k < n; k++) put(cls, 0, 3 + k * 3.5, { sub: k % 2, speed: 5 });
      for (let k = 0; k < 300; k++) stepSim(sn, st, routes, red);
      expect(findOverlaps(st)).toEqual([]);
      const rear = Math.min(...st.lanes[sn.edgeLaneStart[entry]!]!.map((i) => st.store.pos[i]! - CLASS_PARAMS[cls]!.lengthM));
      return sn.edgeLength[entry]! - rear;
    };
    expect(queueLen(CLS_MOTORBIKE, 24)).toBeLessThan(queueLen(CLS_CAR, 12) / 2);
  });

  it('xe máy dồn lên đầu vạch: chen sang nửa làn/làn trống để vượt ô tô đang chờ', () => {
    const { sn, routes, st, red, put, entry } = setup(2);
    // làn 0: 3 ô tô sát vạch; làn 1 trống; 6 xe máy phía sau ở làn 0.
    for (let k = 0; k < 3; k++) put(CLS_CAR, 0, 99 - k * 7, { lane: 0 });
    for (let k = 0; k < 6; k++) put(CLS_MOTORBIKE, 0, 60 - k * 4, { lane: 0, sub: k % 2, speed: 6 });
    for (let k = 0; k < 200; k++) {
      stepSim(sn, st, routes, red);
      check(sn, st, routes);
    }
    const nearLine = [...st.lanes.flat()].filter((i) => st.store.cls[i] === CLS_MOTORBIKE && st.store.edge[i] === entry && st.store.pos[i]! > 90);
    expect(nearLine.length).toBeGreaterThanOrEqual(4);
  });

  it('cạnh sau kín: xe dừng sau đuôi hàng chờ bên kia nút dù đèn xanh, kể cả khi đuôi hàng thò về cạnh này', () => {
    const { sn, routes, st, green, put, entry } = setup(1);
    const next = routes.list[0]!.edges[1]!;
    // Hàng chờ kín cạnh sau: buýt ở vạch, 12 ô tô sát nhau, cuối hàng là buýt thứ hai thò đuôi ≈ 8,5 m về cạnh trước.
    put(CLS_BUS, 1, 97);
    for (let k = 0; k < 12; k++) put(CLS_CAR, 1, 82 - 6.5 * k);
    put(CLS_BUS, 1, 3.5);
    const i = put(CLS_CAR, 0, 50, { speed: 10 });
    const hold = new Uint8Array(green);
    for (const m of sn.outMoves[next]!) hold[m] = LIGHT_RED; // giữ hàng chờ ở cạnh sau đứng yên
    for (let k = 0; k < 120; k++) {
      stepSim(sn, st, routes, hold);
      check(sn, st, routes);
    }
    const tailRear = Math.min(...st.lanes[sn.edgeLaneStart[next]!]!.map((j) => st.store.pos[j]! - CLASS_PARAMS[st.store.cls[j]!]!.lengthM));
    expect(tailRear).toBeLessThan(0);
    expect(st.store.edge[i]).toBe(entry);
    expect(st.store.pos[i]).toBeLessThanOrEqual(sn.edgeLength[entry]! + tailRear + 1e-9);
    expect(st.store.speed[i]).toBeLessThan(0.01);
  });

  it('kiểm theo thuộc tính: xe ngẫu nhiên, đèn đổi ngẫu nhiên → không xuyên nhau, bảo toàn, nhất quán', () => {
    fc.assert(fc.property(
      fc.array(fc.record({
        cls: fc.constantFrom(CLS_MOTORBIKE, CLS_MOTORBIKE, CLS_CAR, CLS_BUS),
        step: fc.integer({ min: 0, max: 3 }), pos: fc.double({ min: 13, max: 95, noNaN: true }),
        lane: fc.integer({ min: 0, max: 1 }), sub: fc.integer({ min: 0, max: 1 }), speed: fc.double({ min: 0, max: 10, noNaN: true }),
      }), { maxLength: 40 }),
      fc.array(fc.boolean(), { minLength: 10, maxLength: 10 }),
      (cars, lights) => {
        const { sn, routes, st, put } = setup(2);
        for (const c of cars) {
          const e = routes.list[0]!.edges[c.step]!;
          const lane = st.lanes[sn.edgeLaneStart[e]! + c.lane]!;
          const sub = CLASS_PARAMS[c.cls]!.fullWidth ? -1 : c.sub;
          const clash = lane.some((j) => (sub < 0 || st.store.sub[j]! < 0 || st.store.sub[j] === sub)
            && Math.abs(st.store.pos[j]! - c.pos) < 14);
          if (!clash) put(c.cls, c.step, c.pos, { lane: c.lane, sub: c.sub, speed: c.speed });
        }
        const state = new Uint8Array(sn.movementIds.length);
        for (let k = 0; k < 300; k++) {
          state.fill(lights[Math.floor(k / 30)] ? LIGHT_GREEN : LIGHT_RED);
          stepSim(sn, st, routes, state);
          if (findOverlaps(st).length > 0 || !conservation(st).ok || laneConsistency(sn, st, routes).length > 0) return false;
        }
        return true;
      },
    ), { numRuns: 40 });
  });

  it('cạnh rất ngắn (2 m, như ngã tư đường đôi thật): xe không bao giờ nằm quá cuối cạnh, không xuyên nhau', () => {
    const sn = compileNetwork(makeGridNetwork({ cols: 6, rows: 1, blockM: 2, lanes: 1, speedKmh: 50, signals: false }));
    const routes = createRouteTable();
    const from = sn.edgeIndex.get('bW0~g0_0')!;
    const route = addRoute(routes, 'r', extractRoute(sn, routeTree(sn, from, new Uint8Array(sn.edgeIds.length)), sn.edgeIndex.get('g5_0~bE0')!)!);
    const st = createState(sn, 1, 0);
    const green = new Uint8Array(sn.movementIds.length).fill(LIGHT_GREEN);
    for (let k = 0; k < 4; k++) {
      st.spawned++;
      placeVehicle(st, { id: k + 1, cls: k % 2 ? CLS_CAR : CLS_MOTORBIKE, route, step: k, edge: routes.list[route]!.edges[k]!,
        lane: sn.edgeLaneStart[routes.list[route]!.edges[k]!]!, sub: k % 2 ? -1 : 0, pos: 1.95, speed: 12, v0f: 1, spawnT: 0 });
    }
    for (let k = 0; k < 60; k++) {
      stepSim(sn, st, routes, green);
      check(sn, st, routes);
      for (let i = 0; i < st.store.cap; i++) {
        if (st.store.alive[i]) expect(st.store.pos[i]).toBeLessThanOrEqual(sn.edgeLength[st.store.edge[i]!]!);
      }
    }
    expect(st.arrived).toBe(4);
  });

  it('ném lỗi khi moveState sai kích thước', () => {
    const { sn, routes, st } = setup(1);
    expect(() => stepSim(sn, st, routes, new Uint8Array(1))).toThrow('moveState có 1 phần tử');
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/engine/step.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./step.ts`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/engine/downstream.ts`:
```ts
import { nearestAhead } from '../vehicles/motorbike.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS } from './params.ts';
import type { SimState } from './state.ts';

// Chỗ trống ở đầu cạnh kế tiếp: (làn, nửa làn) có đuôi xe cuối hàng xa đầu cạnh nhất.
// space = vị trí đuôi xe cuối hàng tính từ đầu cạnh (có thể âm: xe dài còn thò về cạnh trước); Infinity nếu làn trống.
export interface Downstream { lane: number; sub: number; space: number; tail: number }

export const createDownstream = (): Downstream => ({ lane: -1, sub: -1, space: -Infinity, tail: -1 });

export function downstreamSpace(sn: SimNetwork, st: SimState, edge: number, cls: number, out: Downstream): void {
  const s = st.store;
  const full = CLASS_PARAMS[cls]!.fullWidth;
  out.lane = -1;
  out.sub = -1;
  out.space = -Infinity;
  out.tail = -1;
  const first = sn.edgeLaneStart[edge]!;
  for (let l = first; l < first + sn.edgeLanes[edge]!; l++) {
    for (let sb = full ? -1 : 0; sb <= (full ? -1 : 1); sb++) {
      const t = nearestAhead(s, st.lanes[l]!, -1, -Infinity, sb);
      const space = t < 0 ? Infinity : s.pos[t]! - CLASS_PARAMS[s.cls[t]!]!.lengthM;
      if (space > out.space) {
        out.lane = l;
        out.sub = sb;
        out.space = space;
        out.tail = t;
      }
    }
  }
}
```

`packages/sim/src/engine/lane-pass.ts`:
```ts
import type { RouteTable } from '../routing/static-route.ts';
import { ballisticSpeed, ballisticTravel, idmAccel } from '../vehicles/idm.ts';
import { freeSlot } from '../vehicles/store.ts';
import { createDownstream, downstreamSpace } from './downstream.ts';
import { insertSorted } from './lanes.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS, DT, LIGHT_GREEN, LIGHT_YELLOW, MIN_GAP_M, STOP_EPS_M } from './params.ts';
import type { SimState } from './state.ts';

// Cập nhật dọc (bám xe IDM + qua nút) cho mọi xe, từng làn, xe dẫn đầu trước (Gauss–Seidel, xác định).
// Bất biến: không xe nào vượt đuôi xe chồng ngang phía trước; không xe nào qua vạch khi đèn đỏ.

const ds = createDownstream();

const rearOf = (st: SimState, i: number): number => st.store.pos[i]! - CLASS_PARAMS[st.store.cls[i]!]!.lengthM;

/** Trong hai xe chặn (một ở mỗi nửa làn), xe có đuôi gần hơn. */
function nearer(st: SimState, a: number, b: number): number {
  if (a < 0) return b;
  if (b < 0) return a;
  return rearOf(st, a) <= rearOf(st, b) ? a : b;
}

function arrive(st: SimState, i: number): void {
  st.arrived++;
  st.tripTimeSum += st.time + DT - st.store.spawnT[i]!;
  freeSlot(st.store, i);
}

/** Cập nhật một xe; trả true nếu xe rời làn này (đã ra khỏi khu hoặc sang cạnh kế tiếp). */
function moveVehicle(sn: SimNetwork, st: SimState, routes: RouteTable, moveState: Uint8Array, i: number, lead: number): boolean {
  const s = st.store;
  const e = s.edge[i]!;
  const edgeLen = sn.edgeLength[e]!;
  const p = CLASS_PARAMS[s.cls[i]!]!;
  const v = s.speed[i]!;
  const pos = s.pos[i]!;
  const v0 = sn.edgeSpeed[e]! * p.speedFactor * s.v0f[i]!;
  const route = routes.list[s.route[i]!]!;
  const stepIdx = s.step[i]!;
  const last = stepIdx >= route.edges.length - 1;
  let gap = Infinity;
  let dv = 0;
  let limit = Infinity;
  let limitV = Infinity;
  let canEnter = false;
  if (lead >= 0) {
    const rear = rearOf(st, lead);
    gap = rear - pos;
    dv = v - s.speed[lead]!;
    limit = rear - MIN_GAP_M;
    limitV = s.speed[lead]!;
  } else if (!last) {
    downstreamSpace(sn, st, route.edges[stepIdx + 1]!, s.cls[i]!, ds);
    const toLine = edgeLen - pos;
    const light = moveState[route.moves[stepIdx]!]!;
    // Vàng: chỉ đi tiếp khi không kịp dừng thoải mái.
    const allowed = light === LIGHT_GREEN || (light === LIGHT_YELLOW && toLine <= (v * v) / (2 * p.decel));
    const tailGap = toLine + ds.space;
    const tailV = ds.tail >= 0 ? s.speed[ds.tail]! : v;
    if (allowed) {
      gap = tailGap;
      dv = ds.tail >= 0 ? v - tailV : 0;
      limit = edgeLen + ds.space - MIN_GAP_M;
      limitV = ds.tail >= 0 ? tailV : Infinity;
      canEnter = true;
    } else {
      gap = Math.min(toLine, tailGap);
      dv = tailGap < toLine ? v - tailV : v;
      limit = Math.min(edgeLen - STOP_EPS_M, edgeLen + ds.space - MIN_GAP_M);
      limitV = 0;
    }
  }
  const a = idmAccel(p, v, v0, gap, dv);
  let vNew = ballisticSpeed(v, a, DT);
  let newPos = pos + ballisticTravel(v, a, DT);
  if (newPos > limit) {
    newPos = Math.max(pos, limit);
    vNew = Math.min(vNew, limitV);
  }
  s.pos[i] = newPos;
  s.speed[i] = vNew;
  if (newPos < edgeLen) return false;
  if (last && lead < 0) {
    arrive(st, i);
    return true;
  }
  // Chỉ qua nút khi được phép và không vượt chỗ trống phía trước (phòng trường hợp xe đã ở quá vạch từ trước).
  if (!canEnter || newPos > limit) return false;
  const next = route.edges[stepIdx + 1]!;
  s.edge[i] = next;
  s.lane[i] = ds.lane;
  s.sub[i] = ds.sub;
  s.step[i] = stepIdx + 1;
  // Mỗi bước qua tối đa một nút: cạnh sau ngắn hơn quãng vượt thì xe dừng ở cuối cạnh đó (mạng thật có cạnh 1 m).
  s.pos[i] = Math.min(newPos - edgeLen, sn.edgeLength[next]! - STOP_EPS_M);
  insertSorted(st, ds.lane, i);
  return true;
}

export function longitudinalPass(sn: SimNetwork, st: SimState, routes: RouteTable, moveState: Uint8Array): void {
  const s = st.store;
  const mark = st.steps + 1;
  for (let l = 0; l < sn.laneCount; l++) {
    const arr = st.lanes[l]!;
    let blk0 = -1; // xe chặn gần nhất ở nửa làn 0 (đã cập nhật bước này)
    let blk1 = -1;
    for (let k = arr.length - 1; k >= 0; k--) {
      const i = arr[k]!;
      const sub = s.sub[i]!;
      if (s.mark[i] !== mark) {
        const lead = sub < 0 ? nearer(st, blk0, blk1) : sub === 0 ? blk0 : blk1;
        s.mark[i] = mark;
        if (moveVehicle(sn, st, routes, moveState, i, lead)) {
          arr.splice(k, 1);
          continue;
        }
      }
      if (sub < 0) {
        blk0 = i;
        blk1 = i;
      } else if (sub === 0) blk0 = i;
      else blk1 = i;
    }
  }
}
```

`packages/sim/src/engine/lateral-pass.ts`:
```ts
import { chooseSlot, slotGaps, type SlotOption } from '../vehicles/motorbike.ts';
import { insertSorted, removeFromLane } from './lanes.ts';
import type { SimNetwork } from './network.ts';
import { CLASS_PARAMS, CLS_MOTORBIKE, KHE_CHEN_COOLDOWN_S, KHE_CHEN_LOOK_M, KHE_CHEN_MIN_GAIN_M } from './params.ts';
import type { SimState } from './state.ts';

// Xe máy chen ngang (spec mục 4): khi bị chặn phía trước, xét đổi sang nửa làn còn lại
// hoặc nửa làn của làn kề trên cùng cạnh nếu ở đó trống hơn ít nhất KHE_CHEN_MIN_GAIN_M.
const MB = CLASS_PARAMS[CLS_MOTORBIKE]!;

export function lateralPass(sn: SimNetwork, st: SimState): void {
  const s = st.store;
  for (let l = 0; l < sn.laneCount; l++) {
    if (st.lanes[l]!.length === 0) continue;
    const members = st.lanes[l]!.slice();
    for (let k = members.length - 1; k >= 0; k--) {
      const i = members[k]!;
      if (s.cls[i] !== CLS_MOTORBIKE || s.lane[i] !== l || st.time - s.lastLc[i]! < KHE_CHEN_COOLDOWN_S) continue;
      const pos = s.pos[i]!;
      const sub = s.sub[i]!;
      const cur = slotGaps(s, st.lanes[l]!, i, pos, MB.lengthM, sub);
      if (cur.ahead >= KHE_CHEN_LOOK_M) continue;
      const e = s.edge[i]!;
      const first = sn.edgeLaneStart[e]!;
      const lastLane = first + sn.edgeLanes[e]! - 1;
      const options: SlotOption[] = [];
      for (let ol = Math.max(first, l - 1); ol <= Math.min(lastLane, l + 1); ol++) {
        for (let os = 0; os <= 1; os++) {
          if (ol === l && os === sub) continue;
          const g = slotGaps(s, st.lanes[ol]!, i, pos, MB.lengthM, os);
          options.push({ lane: ol, sub: os, gapAhead: g.ahead, gapBehind: g.behind });
        }
      }
      const current: SlotOption = { lane: l, sub, gapAhead: cur.ahead, gapBehind: cur.behind };
      const pick = chooseSlot(current, options, MB.s0, KHE_CHEN_MIN_GAIN_M);
      if (pick === current) continue;
      removeFromLane(st, l, i);
      s.lane[i] = pick.lane;
      s.sub[i] = pick.sub;
      s.lastLc[i] = st.time;
      insertSorted(st, pick.lane, i);
    }
  }
}
```

`packages/sim/src/engine/step.ts`:
```ts
import type { RouteTable } from '../routing/static-route.ts';
import { lateralPass } from './lateral-pass.ts';
import { longitudinalPass } from './lane-pass.ts';
import { sortLane } from './lanes.ts';
import type { SimNetwork } from './network.ts';
import { DT } from './params.ts';
import type { SimState } from './state.ts';

/**
 * Một bước dt: xe máy chen ngang → cập nhật dọc và qua nút → sắp lại làn → tăng thời gian.
 * moveState[m] là trạng thái đèn của chuyển động m trong suốt bước này (LIGHT_*).
 */
export function stepSim(sn: SimNetwork, st: SimState, routes: RouteTable, moveState: Uint8Array): void {
  if (moveState.length !== sn.movementIds.length) {
    throw new Error(`moveState có ${moveState.length} phần tử, cần ${sn.movementIds.length}`);
  }
  lateralPass(sn, st);
  longitudinalPass(sn, st, routes, moveState);
  for (let l = 0; l < sn.laneCount; l++) sortLane(st, l);
  st.steps += 1;
  st.time = st.steps * DT;
}
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: `step.test.ts` 9 test PASS (gồm test thuộc tính 40 lượt × 300 bước); sạch.

- [ ] **Bước 5: Kiểm "test của test" cho lỗi cạnh ngắn**

Tạm đổi trong `lane-pass.ts` dòng `s.pos[i] = Math.min(newPos - edgeLen, sn.edgeLength[next]! - STOP_EPS_M);` thành `s.pos[i] = newPos - edgeLen;` và dòng `if (!canEnter || newPos > limit) return false;` thành `if (!canEnter) return false;`. Chạy lại `step.test.ts`: mong đợi ca "cạnh rất ngắn" FAIL. Hoàn tác cả hai dòng, chạy lại: PASS.

- [ ] **Bước 6: Commit**

```bash
git add packages/sim/src/engine/downstream.ts packages/sim/src/engine/lane-pass.ts packages/sim/src/engine/lateral-pass.ts packages/sim/src/engine/step.ts packages/sim/src/engine/step.test.ts
git commit -m "M2: bước mô phỏng: chen ngang xe máy, bám xe IDM, qua nút theo đèn, ra khỏi khu"
```

---

### Task 9: `createSim`: ghép đèn Webster theo OD, hash trạng thái, hồi quy 3.600 bước, benchmark Node

**Tệp:**
- Tạo: `packages/sim/src/signals/system.ts`, `packages/sim/src/engine/state-hash.ts`, `packages/sim/src/engine/sim.ts`, `packages/sim/src/bench/perf.ts`, `packages/sim/scripts/bench-perf.ts`
- Test: `packages/sim/src/engine/sim.test.ts` (kèm `packages/sim/src/engine/__snapshots__/sim.test.ts.snap` sinh ra), `packages/sim/src/bench/perf.test.ts`

**Giao diện:**
- Dùng: Task 3–8.
- Tạo ra:
  - `interface SignalSystem { controllers; timings; plans; moveCtrl; moveGroup; moveState }`, `buildSignalSystem(sn, flowPcuh)`, `updateMoveState(sys, timeS)`
  - `stateHash(st): string`
  - `interface SimOptions { network; scenario; seed; warmStart? }`, `interface SimCounters`, `interface Sim { net; demand; signals; state; step(n?); hash(); counters() }`, `createSim(o): Sim`
  - `PERF_VEHICLES = 3000`, `PERF_SIM_SECONDS = 600`, `PERF_MIN_FACTOR_NODE = 20`, `PERF_MIN_FACTOR_SPEC = 10`, `loadTestScenario(base): Scenario` (id `thu-tai-3000`), `runPerfBenchmark(o: PerfOptions): PerfResult`
  - script `pnpm --filter @smtf/sim bench` (thoát mã 1 nếu < 10× hoặc < 3.000 xe)

**Thứ tự một bước của `createSim`:** sinh xe đến trong (t, t + dt] → chèn hàng chờ vào cửa → tính trạng thái đèn tại t → `stepSim`.

**Benchmark:** giữ đúng ≥ 3.000 xe trên mạng Hồ Gươm (bù bằng `prefill` sau mỗi bước, tính cả thời gian bù), chạy 600 s sim (1.200 bước). Ngưỡng Node 20× (gấp đôi spec, vì Worker trình duyệt chậm hơn Node); nguyên mẫu đo ≈ 200×. Spec 10× được kiểm trong Worker ở Task 12.

**Hash golden:** test ghi snapshot lần đầu. Giá trị nguyên mẫu (cùng mã, cùng `network.json` của `main` sau M1 task 7): lưới `ac129bfc`; Hồ Gươm seed 42 sau 3.600 bước: sáng cao điểm `4f848f94`, trưa `e4c98b2d`, tối cuối tuần `43a4b90e`. Khác giá trị này không phải lỗi tự thân, nhưng phải ghi vào báo cáo để người review đối chiếu mã với kế hoạch.

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/engine/sim.test.ts`:
```ts
import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import toiJson from '../../../../data/hoan-kiem/scenarios/toi-cuoi-tuan.json' with { type: 'json' };
import truaJson from '../../../../data/hoan-kiem/scenarios/trua.json' with { type: 'json' };
import { GATES, parseScenario } from '../demand/scenario.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { conservation, findOverlaps, laneConsistency } from './invariants.ts';
import { LIGHT_RED } from './params.ts';
import { createSim, type Sim } from './sim.ts';

const grid = makeGridNetwork({ cols: 4, rows: 4, blockM: 120, lanes: 2, speedKmh: 40, signals: true });
const gridScenario = parseScenario({
  id: 'luoi-deu', name: 'Lưới đều', description: 'Mọi cặp cửa 600 xe/giờ', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 600 }))),
  closedStreets: [], warmStartVehicles: 150,
});
const hk = loadNetwork(networkJson as unknown);

/** Chạy n bước, kiểm bất biến mỗi `every` bước và kiểm không xe nào qua nút khi đèn đỏ ở mọi bước. */
function runChecked(sim: Sim, n: number, every: number): void {
  const s = sim.state.store;
  const edgeBefore = new Map<number, number>();
  for (let k = 0; k < n; k++) {
    edgeBefore.clear();
    for (let i = 0; i < s.cap; i++) if (s.alive[i]) edgeBefore.set(s.id[i]!, s.edge[i]!);
    sim.step();
    for (let i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      const old = edgeBefore.get(s.id[i]!);
      if (old === undefined || old === s.edge[i]) continue;
      const mv = sim.demand.routes.list[s.route[i]!]!.moves[s.step[i]! - 1]!;
      expect(sim.signals.moveState[mv], `xe ${s.id[i]} qua nút khi đèn đỏ ở bước ${k + 1}`).not.toBe(LIGHT_RED);
    }
    if ((k + 1) % every === 0) {
      expect(conservation(sim.state).ok).toBe(true);
      expect(findOverlaps(sim.state)).toEqual([]);
      expect(laneConsistency(sim.net, sim.state, sim.demand.routes)).toEqual([]);
    }
  }
}

describe('createSim trên lưới tổng hợp', () => {
  it('3.600 bước: bất biến giữ suốt, không vượt đỏ, xe đến được đích', () => {
    const sim = createSim({ network: grid, scenario: gridScenario, seed: 2026 });
    runChecked(sim, 3600, 50);
    const c = sim.counters();
    expect(c.timeS).toBe(1800);
    expect(c.arrived).toBeGreaterThan(2000);
    expect(c.avgTripS).toBeGreaterThan(30);
  });

  it('hash cố định sau 3.600 bước cùng seed (golden), khác seed thì khác', () => {
    const run = (seed: number): string => {
      const sim = createSim({ network: grid, scenario: gridScenario, seed });
      sim.step(3600);
      return sim.hash();
    };
    const a = run(2026);
    expect(run(2026)).toBe(a);
    expect(run(2027)).not.toBe(a);
    expect(a).toMatchSnapshot();
  });

  it('đèn Webster tính từ OD: chu kỳ trong [30, 120] s, mọi chuyển động ở nút có đèn đều có nhóm pha', () => {
    const sim = createSim({ network: grid, scenario: gridScenario, seed: 1 });
    expect(sim.signals.controllers).toHaveLength(16);
    for (const t of sim.signals.timings) {
      expect(t.cycleS).toBeGreaterThanOrEqual(30);
      expect(t.cycleS).toBeLessThanOrEqual(120);
    }
    expect(Array.from(sim.signals.moveCtrl).every((c) => c >= 0)).toBe(true);
  });

  it('step từ chối số bước không hợp lệ', () => {
    const sim = createSim({ network: grid, scenario: gridScenario, seed: 1 });
    expect(() => sim.step(0)).toThrow('Số bước phải nguyên ≥ 1');
  });
});

describe('createSim trên mạng Hồ Gươm, 3 kịch bản', () => {
  const files: Array<[string, unknown]> = [['sang-cao-diem', sangJson], ['trua', truaJson], ['toi-cuoi-tuan', toiJson]];

  it.each(files)('%s: 3.600 bước giữ bất biến; chạy lại cùng seed ra cùng hash', (_name, json) => {
    const scenario = parseScenario(json);
    const a = createSim({ network: hk, scenario, seed: 42 });
    runChecked(a, 3600, 100);
    expect(a.counters().arrived).toBeGreaterThan(1000);
    const b = createSim({ network: hk, scenario, seed: 42 });
    b.step(3600);
    expect(b.hash()).toBe(a.hash());
    expect(a.hash()).toMatchSnapshot();
  });

  it('khởi động nóng đặt đúng số xe của kịch bản; tắt thì mạng rỗng', () => {
    const scenario = parseScenario(sangJson);
    expect(createSim({ network: hk, scenario, seed: 1 }).counters().active).toBe(scenario.warmStartVehicles);
    expect(createSim({ network: hk, scenario, seed: 1, warmStart: false }).counters().active).toBe(0);
  });
});
```

`packages/sim/src/bench/perf.test.ts`:
```ts
import { loadNetwork } from '@smtf/network';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import { parseScenario } from '../demand/scenario.ts';
import { PERF_MIN_FACTOR_NODE, PERF_SIM_SECONDS, PERF_VEHICLES, loadTestScenario, runPerfBenchmark } from './perf.ts';

describe('benchmark hiệu năng (bản rút gọn trong pnpm check)', () => {
  it(`${PERF_VEHICLES} xe trên mạng Hồ Gươm chạy ≥ ${PERF_MIN_FACTOR_NODE}× thời gian thật trong Node`, () => {
    const r = runPerfBenchmark({
      network: loadNetwork(networkJson as unknown), scenario: loadTestScenario(parseScenario(sangJson)),
      vehicles: PERF_VEHICLES, simSeconds: PERF_SIM_SECONDS, seed: 1, now: () => performance.now(),
    });
    console.log(`Hiệu năng: ${r.realtimeFactor.toFixed(1)}× thời gian thật, ${r.msPerStep.toFixed(2)} ms/bước, xe ít nhất ${r.minActive}`);
    expect(r.steps).toBe(1200);
    expect(r.minActive).toBeGreaterThanOrEqual(PERF_VEHICLES);
    expect(r.realtimeFactor).toBeGreaterThanOrEqual(PERF_MIN_FACTOR_NODE);
  }, 60_000);

  it('kịch bản thử tải: OD × 2 và nạp sẵn 3.600 xe', () => {
    const base = parseScenario(sangJson);
    const t = loadTestScenario(base);
    expect(t.id).toBe('thu-tai-3000');
    expect(t.warmStartVehicles).toBe(3600);
    expect(t.od[0]!.vehPerHour).toBe(base.od[0]!.vehPerHour * 2);
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/engine/sim.test.ts packages/sim/src/bench`
Mong đợi: FAIL, báo không tìm thấy `./sim.ts` và `./perf.ts`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/signals/system.ts`:
```ts
import type { SimNetwork } from '../engine/network.ts';
import { LIGHT_GREEN } from '../engine/params.ts';
import { clusterSignals, type SignalController } from './cluster.ts';
import { criticalRatios, groupStateAt, makeFixedPlan, type FixedPlan } from './fixed-plan.ts';
import { websterTiming, type WebsterTiming } from './webster.ts';

// Hệ đèn của cả mạng ở chế độ cố định Webster: mỗi bộ điều khiển một kế hoạch tính từ lưu lượng OD của kịch bản.
export interface SignalSystem {
  controllers: SignalController[];
  timings: WebsterTiming[];
  plans: FixedPlan[];
  moveCtrl: Int32Array;  // bộ điều khiển của chuyển động, -1 nếu nút không đèn
  moveGroup: Int32Array; // nhóm pha của chuyển động trong bộ điều khiển
  moveState: Uint8Array; // trạng thái đèn hiện tại của từng chuyển động (LIGHT_*)
}

export function buildSignalSystem(sn: SimNetwork, flowPcuh: ReadonlyMap<string, number>): SignalSystem {
  const controllers = clusterSignals(sn.source);
  const M = sn.movementIds.length;
  const moveCtrl = new Int32Array(M).fill(-1);
  const moveGroup = new Int32Array(M).fill(-1);
  const phaseById = new Map(sn.source.phases.map((p) => [p.id, p]));
  const timings: WebsterTiming[] = [];
  const plans: FixedPlan[] = [];
  controllers.forEach((c, ci) => {
    c.groups.forEach((group, gi) => {
      for (const pid of group) {
        for (const mid of phaseById.get(pid)!.movements) {
          const m = sn.movementIndex.get(mid);
          if (m === undefined) throw new Error(`Pha ${pid} nhắc chuyển động không có: ${mid}`);
          moveCtrl[m] = ci;
          moveGroup[m] = gi;
        }
      }
    });
    const t = websterTiming(criticalRatios(c, sn.source, flowPcuh));
    timings.push(t);
    plans.push(makeFixedPlan(c.id, t, 0));
  });
  return { controllers, timings, plans, moveCtrl, moveGroup, moveState: new Uint8Array(M).fill(LIGHT_GREEN) };
}

export function updateMoveState(sys: SignalSystem, timeS: number): void {
  for (let m = 0; m < sys.moveState.length; m++) {
    const c = sys.moveCtrl[m]!;
    sys.moveState[m] = c < 0 ? LIGHT_GREEN : groupStateAt(sys.plans[c]!, sys.moveGroup[m]!, timeS);
  }
}
```

`packages/sim/src/engine/state-hash.ts`:
```ts
import { hashFloat64 } from './hash.ts';
import { pendingCount, type SimState } from './state.ts';

const PER_VEHICLE = 13;
const PER_PENDING = 5;

/** Hash FNV-1a của toàn bộ trạng thái động (xe theo thứ tự slot, hàng chờ, RNG, bộ đếm). */
export function stateHash(st: SimState): string {
  const s = st.store;
  const header = [st.time, st.steps, st.rng.s, st.nextId, st.spawned, st.arrived, st.tripTimeSum, s.count];
  const buf = new Float64Array(header.length + s.count * PER_VEHICLE + pendingCount(st) * PER_PENDING + st.nextArrival.length);
  let k = 0;
  for (const h of header) buf[k++] = h;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    for (const v of [i, s.id[i]!, s.cls[i]!, s.sub[i]!, s.edge[i]!, s.lane[i]!, s.route[i]!, s.step[i]!,
      s.pos[i]!, s.speed[i]!, s.v0f[i]!, s.spawnT[i]!, s.lastLc[i]!]) buf[k++] = v;
  }
  for (const q of st.pending) for (const p of q) for (const v of [p.id, p.cls, p.route, p.v0f, p.spawnT]) buf[k++] = v;
  for (const t of st.nextArrival) buf[k++] = t;
  return hashFloat64(buf);
}
```

`packages/sim/src/engine/sim.ts`:
```ts
import type { NetworkData } from '@smtf/shared';
import { compileDemand, type Demand } from '../demand/demand.ts';
import type { Scenario } from '../demand/scenario.ts';
import { buildSignalSystem, updateMoveState, type SignalSystem } from '../signals/system.ts';
import { compileNetwork, type SimNetwork } from './network.ts';
import { DT } from './params.ts';
import { prefill } from './prefill.ts';
import { generateArrivals, initArrivals, insertPending } from './spawner.ts';
import { stateHash } from './state-hash.ts';
import { createState, pendingCount, type SimState } from './state.ts';
import { stepSim } from './step.ts';

export interface SimOptions { network: NetworkData; scenario: Scenario; seed: number; warmStart?: boolean }

export interface SimCounters {
  timeS: number; steps: number; active: number; pending: number; spawned: number; arrived: number; avgTripS: number | null;
}

export interface Sim {
  readonly net: SimNetwork;
  readonly demand: Demand;
  readonly signals: SignalSystem;
  readonly state: SimState;
  step(n?: number): void;
  hash(): string;
  counters(): SimCounters;
}

export function createSim(o: SimOptions): Sim {
  const net = compileNetwork(o.network);
  const demand = compileDemand(net, o.scenario);
  const signals = buildSignalSystem(net, demand.movementFlowPcuh);
  const state = createState(net, o.seed, demand.streams.length);
  initArrivals(state, demand);
  if (o.warmStart !== false) prefill(net, state, demand, o.scenario.warmStartVehicles);

  const stepOnce = (): void => {
    generateArrivals(state, demand, state.time + DT);
    insertPending(net, state);
    updateMoveState(signals, state.time);
    stepSim(net, state, demand.routes, signals.moveState);
  };

  return {
    net, demand, signals, state,
    step(n = 1) {
      if (!Number.isInteger(n) || n < 1) throw new Error(`Số bước phải nguyên ≥ 1, nhận ${n}`);
      for (let k = 0; k < n; k++) stepOnce();
    },
    hash: () => stateHash(state),
    counters: () => ({
      timeS: state.time, steps: state.steps, active: state.store.count, pending: pendingCount(state),
      spawned: state.spawned, arrived: state.arrived, avgTripS: state.arrived > 0 ? state.tripTimeSum / state.arrived : null,
    }),
  };
}
```

`packages/sim/src/bench/perf.ts`:
```ts
import type { NetworkData } from '@smtf/shared';
import type { Scenario } from '../demand/scenario.ts';
import { DT } from '../engine/params.ts';
import { prefill } from '../engine/prefill.ts';
import { createSim } from '../engine/sim.ts';

// Benchmark hiệu năng (spec mục 9: 3.000 xe, ≥ 10× thời gian thật). Đồng hồ được truyền vào: sim không gọi API thời gian.
export const PERF_VEHICLES = 3000;
export const PERF_SIM_SECONDS = 600;
export const PERF_MIN_FACTOR_NODE = 20; // Node phải nhanh gấp đôi ngưỡng spec vì Worker trình duyệt chậm hơn
export const PERF_MIN_FACTOR_SPEC = 10;

/** Kịch bản thử tải: lấy OD của kịch bản gốc nhân đôi, nạp sẵn 3.600 xe (dư 20% so với 3.000). */
export function loadTestScenario(base: Scenario): Scenario {
  return {
    ...base, id: 'thu-tai-3000', name: 'Thử tải 3.000 xe',
    description: `Thử hiệu năng: OD của "${base.name}" × 2, nạp sẵn 3.600 xe.`,
    od: base.od.map((r) => ({ ...r, vehPerHour: r.vehPerHour * 2 })), warmStartVehicles: 3600,
  };
}

export interface PerfOptions { network: NetworkData; scenario: Scenario; vehicles: number; simSeconds: number; seed: number; now: () => number }
export interface PerfResult { steps: number; simSeconds: number; wallMs: number; realtimeFactor: number; msPerStep: number; minActive: number; meanActive: number }

/** Chạy giữ số xe trên mạng ≥ `vehicles` (bù bằng nạp sẵn mỗi bước, tính cả thời gian bù vào phép đo). */
export function runPerfBenchmark(o: PerfOptions): PerfResult {
  const sim = createSim({ network: o.network, scenario: o.scenario, seed: o.seed, warmStart: false });
  const topUp = (): void => {
    const missing = o.vehicles - sim.state.store.count;
    if (missing > 0) prefill(sim.net, sim.state, sim.demand, missing);
  };
  topUp();
  const steps = Math.round(o.simSeconds / DT);
  let minActive = Infinity;
  let sumActive = 0;
  const t0 = o.now();
  for (let k = 0; k < steps; k++) {
    sim.step();
    topUp();
    const a = sim.state.store.count;
    minActive = Math.min(minActive, a);
    sumActive += a;
  }
  const wallMs = Math.max(o.now() - t0, 1e-6);
  return {
    steps, simSeconds: steps * DT, wallMs, realtimeFactor: (steps * DT * 1000) / wallMs,
    msPerStep: wallMs / steps, minActive, meanActive: sumActive / steps,
  };
}
```

`packages/sim/scripts/bench-perf.ts`:
```ts
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { loadNetwork } from '@smtf/network';
import { parseScenario } from '../src/demand/scenario.ts';
import { PERF_MIN_FACTOR_SPEC, loadTestScenario, runPerfBenchmark } from '../src/bench/perf.ts';

// Dùng: pnpm --filter @smtf/sim bench [--xe 3000] [--giay 600] [--seed 1] [--kich-ban sang-cao-diem]
const args = process.argv.slice(2);
const arg = (name: string, def: string): string => {
  const k = args.indexOf(`--${name}`);
  return k >= 0 && args[k + 1] !== undefined ? args[k + 1]! : def;
};
const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const vehicles = Number(arg('xe', '3000'));
const simSeconds = Number(arg('giay', '600'));
const seed = Number(arg('seed', '1'));
const base = parseScenario(read(`scenarios/${arg('kich-ban', 'sang-cao-diem')}.json`));
const r = runPerfBenchmark({
  network: loadNetwork(read('network.json')), scenario: loadTestScenario(base), vehicles, simSeconds, seed, now: () => performance.now(),
});
const vi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
console.log(`Kịch bản: ${base.name} × 2 · seed ${seed}`);
console.log(`Số xe giữ trên mạng: ${vi.format(vehicles)} (ít nhất ${vi.format(r.minActive)}, trung bình ${vi.format(r.meanActive)})`);
console.log(`Mô phỏng ${vi.format(r.simSeconds)} s trong ${vi.format(r.wallMs / 1000)} s → ${vi.format(r.realtimeFactor)}× thời gian thật (${vi.format(r.msPerStep)} ms/bước)`);
if (r.realtimeFactor < PERF_MIN_FACTOR_SPEC || r.minActive < vehicles) {
  console.error(`KHÔNG ĐẠT: cần ≥ ${PERF_MIN_FACTOR_SPEC}× với ≥ ${vehicles} xe`);
  process.exit(1);
}
console.log('ĐẠT ngưỡng spec mục 9');
```

- [ ] **Bước 4: Chạy test, typecheck, lint, benchmark CLI**

Chạy:
```bash
pnpm vitest run packages/sim
pnpm typecheck
pnpm lint
pnpm --filter @smtf/sim bench
```
Mong đợi:
- `sim.test.ts` 8 test PASS (Vitest báo "4 written" snapshot lần đầu), `perf.test.ts` 2 test PASS; toàn gói sim chạy dưới ~15 s;
- CLI in 3 dòng số liệu và "ĐẠT ngưỡng spec mục 9", mã thoát 0.

Mở `packages/sim/src/engine/__snapshots__/sim.test.ts.snap`, so 4 hash với giá trị nguyên mẫu ở trên; ghi kết quả so vào báo cáo.

- [ ] **Bước 5: Commit**

```bash
git add packages/sim/src/signals/system.ts packages/sim/src/engine/state-hash.ts packages/sim/src/engine/sim.ts packages/sim/src/engine/sim.test.ts packages/sim/src/engine/__snapshots__ packages/sim/src/bench packages/sim/scripts
git commit -m "M2: createSim ghép đèn Webster theo OD, hash hồi quy 3.600 bước, benchmark 3.000 xe"
```

---

### Task 10: Ảnh chụp Float32Array và sim host (lệnh → ack/error có mã)

**Tệp:**
- Tạo: `packages/sim/src/engine/snapshot.ts`, `packages/sim/src/host/sim-host.ts`
- Sửa: `packages/sim/src/index.ts` (viết lại đầy đủ)
- Test: `packages/sim/src/host/sim-host.test.ts`

**Giao diện:**
- Dùng: `parseEnvelope`, `SimEvent`, `SimCommand`, `SNAPSHOT_STRIDE` (Task 1); `createSim`, `Sim` (Task 9); `totalVehPerHour`, `Scenario` (Task 6).
- Tạo ra:
  - `pointAlong(g, s, out)`, `writeSnapshot(sn, st): Float32Array` — mỗi xe `[id, x, y, hướng, mã loại xe, tốc độ]`, toạ độ mét cục bộ quanh `sn.origin` (góc Tây Nam bbox), xe lệch sang phải tim đường theo làn
  - `interface ScenarioEntry { id; name; network; scenario }`, `interface HostClock { now(); every(ms, fn): () => void }`, `interface HostDeps { scenarios; post(ev, transfer: ArrayBuffer[]); clock }`, `interface SimHost { handle(raw); dispose() }`, `createSimHost(deps)`, `TICK_MS = 100`, `STATS_EVERY_TICKS = 10`
  - `packages/sim/src/index.ts` export mọi API công khai (web dùng `createSimHost`, `parseScenario`, `loadTestScenario`, `ScenarioEntry`)

**Hành vi host:**
- Tạo xong gửi `ready` kèm danh sách kịch bản.
- `setScenario` (dừng vòng chạy, tạo sim mới, gửi `scenarioLoaded` + ảnh chụp + thống kê); `play`; `pause`; `step` (đang chạy thì tự tạm dừng trước); `setSpeed`.
- 8 lệnh còn lại trả `error` mã `NOT_IMPLEMENTED`, ghi mốc sẽ làm (M3: closeEdge, openEdge, setGuidanceShare, setAntiHerding; M4: setSignalMode, setPhase; M5: spawnEmergency, setGating).
- Vòng chạy 10 Hz: nợ thời gian sim += tốc độ × thời gian đồng hồ; chạy số bước nguyên, tối đa 3 lần danh định mỗi nhịp. Mỗi nhịp gửi ảnh chụp (chuyển quyền buffer); mỗi 10 nhịp gửi thống kê. `capacityX` = giây sim / giây tính; `achievedX` = giây sim / giây đồng hồ.
- Lỗi trong vòng chạy: dừng và gửi `error` mã `INTERNAL`, `reqId: null`. Không nuốt lỗi.

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/host/sim-host.test.ts`:
```ts
import { SIM_COMMAND_TYPES, SNAPSHOT_STRIDE, type SimCommand, type SimCommandType, type SimEvent } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { pointAlong, writeSnapshot } from '../engine/snapshot.ts';
import { createSim } from '../engine/sim.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { createSimHost, type HostClock } from './sim-host.ts';

const network = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const scenario = parseScenario({
  id: 'luoi', name: 'Lưới', description: 'Lưới thử', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 300 }))),
  closedStreets: [], warmStartVehicles: 50,
});

// Đồng hồ giả: advance(ms) chạy các hàm hẹn giờ đúng số lần.
function fakeClock(): HostClock & { advance(ms: number): void } {
  let t = 0;
  const timers: Array<{ ms: number; next: number; fn: () => void; on: boolean }> = [];
  return {
    now: () => t,
    every(ms, fn) {
      const timer = { ms, next: t + ms, fn, on: true };
      timers.push(timer);
      return () => { timer.on = false; };
    },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = timers.filter((x) => x.on && x.next <= end).sort((a, b) => a.next - b.next)[0];
        if (!due) break;
        t = due.next;
        due.next += due.ms;
        due.fn();
      }
      t = end;
    },
  };
}

function setup() {
  const events: Array<{ ev: SimEvent; transfer: ArrayBuffer[] }> = [];
  const clock = fakeClock();
  const host = createSimHost({ scenarios: [{ id: 'luoi', name: 'Lưới', network, scenario }], post: (ev, transfer) => events.push({ ev, transfer }), clock });
  let reqId = 0;
  const send = (cmd: SimCommand | Record<string, unknown>): SimEvent => {
    const id = ++reqId;
    host.handle({ reqId: id, cmd });
    const reply = events.map((e) => e.ev).filter((e) => (e.type === 'ack' || e.type === 'error') && e.reqId === id);
    expect(reply).toHaveLength(1);
    return reply[0]!;
  };
  const of = <T extends SimEvent['type']>(type: T) => events.map((e) => e.ev).filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
  return { host, events, clock, send, of };
}

const SAMPLE: Record<SimCommandType, SimCommand> = {
  setScenario: { type: 'setScenario', scenarioId: 'luoi', seed: 3 },
  setSignalMode: { type: 'setSignalMode', mode: 'max-pressure' },
  setPhase: { type: 'setPhase', node: 'g1_1', phaseId: 'g1_1:A', durationS: 20 },
  closeEdge: { type: 'closeEdge', edgeId: 'g0_0~g1_0' },
  openEdge: { type: 'openEdge', edgeId: 'g0_0~g1_0' },
  spawnEmergency: { type: 'spawnEmergency', fromNode: 'g0_0', toNode: 'g2_2' },
  setGuidanceShare: { type: 'setGuidanceShare', share: 0.3 },
  setAntiHerding: { type: 'setAntiHerding', enabled: true },
  setGating: { type: 'setGating', enabled: true },
  play: { type: 'play' },
  pause: { type: 'pause' },
  step: { type: 'step', count: 2 },
  setSpeed: { type: 'setSpeed', speed: 5 },
};
const IMPLEMENTED: SimCommandType[] = ['setScenario', 'play', 'pause', 'step', 'setSpeed'];

describe('ảnh chụp', () => {
  it('pointAlong nội suy trên đường gấp khúc và cho hướng', () => {
    const g = { xs: Float64Array.of(0, 10, 10), ys: Float64Array.of(0, 0, 10), cum: Float64Array.of(0, 10, 20) };
    const out = new Float64Array(3);
    pointAlong(g, 5, out);
    expect(Array.from(out)).toEqual([5, 0, 0]);
    pointAlong(g, 15, out);
    expect(out[0]).toBeCloseTo(10, 12);
    expect(out[1]).toBeCloseTo(5, 12);
    expect(out[2]).toBeCloseTo(Math.PI / 2, 12);
    pointAlong(g, 99, out);
    expect(out[1]).toBeCloseTo(10, 12);
  });

  it('mỗi xe 6 số; xe đi về phía Đông lệch sang phải (về phía Nam) so với tim đường', () => {
    const sim = createSim({ network, scenario, seed: 1 });
    const buf = writeSnapshot(sim.net, sim.state);
    expect(buf.length).toBe(sim.state.store.count * SNAPSHOT_STRIDE);
    const s = sim.state.store;
    for (let k = 0, i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      expect(buf[k]).toBe(s.id[i]);
      expect(buf[k + 4]).toBe(s.cls[i]);
      const g = sim.net.geom[s.edge[i]!]!;
      const heading = buf[k + 3]!;
      if (Math.abs(heading) < 0.01) expect(buf[k + 2]!).toBeLessThan(g.ys[0]!); // hướng Đông
      k += SNAPSHOT_STRIDE;
    }
  });
});

describe('sim host', () => {
  it('khởi tạo báo ready kèm danh sách kịch bản', () => {
    const { of } = setup();
    expect(of('ready')[0]!.scenarios).toEqual([{ id: 'luoi', name: 'Lưới' }]);
  });

  it('mọi lệnh của hợp đồng đều có đúng một ack hoặc error; lệnh của mốc sau trả NOT_IMPLEMENTED', () => {
    const { send } = setup();
    send(SAMPLE.setScenario);
    for (const type of SIM_COMMAND_TYPES) {
      const r = send(SAMPLE[type]);
      if (IMPLEMENTED.includes(type)) expect(r).toEqual({ type: 'ack', reqId: expect.any(Number), cmd: type });
      else expect(r).toMatchObject({ type: 'error', cmd: type, code: 'NOT_IMPLEMENTED' });
    }
  });

  it('lỗi có mã: thông điệp sai, tham số sai, kịch bản lạ, chưa nạp kịch bản', () => {
    const { host, send, of } = setup();
    host.handle('rác');
    expect(of('error')[0]).toMatchObject({ reqId: null, code: 'BAD_MESSAGE' });
    expect(send({ type: 'setSpeed', speed: 7 })).toMatchObject({ code: 'BAD_ARGUMENT', cmd: 'setSpeed' });
    expect(send({ type: 'setScenario', scenarioId: 'khong-co', seed: 1 })).toMatchObject({ code: 'UNKNOWN_SCENARIO' });
    expect(send({ type: 'play' })).toMatchObject({ code: 'NO_SCENARIO' });
    expect(send({ type: 'step', count: 1 })).toMatchObject({ code: 'NO_SCENARIO' });
  });

  it('setScenario gửi scenarioLoaded, ảnh chụp và thống kê ban đầu', () => {
    const { send, of } = setup();
    send(SAMPLE.setScenario);
    expect(of('scenarioLoaded')[0]!.info).toMatchObject({ id: 'luoi', seed: 3, vehiclesPerHour: 3600, signalControllers: 9 });
    expect(of('snapshot')[0]!.count).toBe(50);
    expect(of('stats')[0]!.stats).toMatchObject({ simTimeS: 0, active: 50, running: false, speed: 1 });
  });

  it('play ở 10×: 1 giây đồng hồ → 10 giây sim, 10 ảnh chụp có chuyển quyền buffer, 1 thống kê', () => {
    const { send, of, events, clock } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'setSpeed', speed: 10 });
    send({ type: 'play' });
    const before = of('snapshot').length;
    clock.advance(1000);
    const snaps = events.filter((e) => e.ev.type === 'snapshot').slice(before);
    expect(snaps).toHaveLength(10);
    expect(snaps.every((e) => e.transfer.length === 1 && e.transfer[0] === (e.ev as { buf: Float32Array }).buf.buffer)).toBe(true);
    const stats = of('stats').at(-1)!.stats;
    expect(stats.simTimeS).toBe(10);
    expect(stats.running).toBe(true);
    expect(stats.achievedX).toBeCloseTo(10, 6);
    send({ type: 'pause' });
    clock.advance(1000);
    expect(of('stats').at(-1)!.stats.simTimeS).toBe(10);
  });

  it('step khi đang chạy thì tạm dừng rồi chạy đúng số bước', () => {
    const { send, of, clock } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'play' });
    clock.advance(500);
    const t = of('stats').at(-1)!.stats.simTimeS;
    send({ type: 'step', count: 4 });
    const s = of('stats').at(-1)!.stats;
    expect(s.running).toBe(false);
    expect(s.simTimeS).toBe(t + 2);
  });

  it('cùng seed thì cùng hash qua host như chạy createSim trực tiếp', () => {
    const { send, of } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'step', count: 40 });
    const direct = createSim({ network, scenario, seed: 3 });
    direct.step(40);
    expect(of('stats').at(-1)!.stats.hash).toBe(direct.hash());
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/host`
Mong đợi: FAIL, báo không tìm thấy `../engine/snapshot.ts`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/engine/snapshot.ts`:
```ts
import { SNAPSHOT_STRIDE } from '@smtf/shared';
import type { EdgeGeometry, SimNetwork } from './network.ts';
import { CLS_MOTORBIKE, LANE_WIDTH_M } from './params.ts';
import type { SimState } from './state.ts';

const pt = new Float64Array(3);

/** Điểm cách đầu hình học s mét (kẹp vào [0, dài]); out = [x, y, hướng rad]. */
export function pointAlong(g: EdgeGeometry, s: number, out: Float64Array): void {
  const n = g.cum.length;
  const total = g.cum[n - 1]!;
  const d = Math.min(Math.max(s, 0), total);
  let k = 1;
  while (k < n - 1 && g.cum[k]! < d) k++;
  const x0 = g.xs[k - 1]!;
  const y0 = g.ys[k - 1]!;
  const seg = g.cum[k]! - g.cum[k - 1]!;
  const t = seg > 0 ? (d - g.cum[k - 1]!) / seg : 0;
  const dx = g.xs[k]! - x0;
  const dy = g.ys[k]! - y0;
  out[0] = x0 + t * dx;
  out[1] = y0 + t * dy;
  out[2] = Math.atan2(dy, dx);
}

/**
 * Ảnh chụp cho lớp vẽ: mỗi xe SNAPSHOT_STRIDE số [id, x, y, hướng, mã loại xe, tốc độ] theo thứ tự slot.
 * Xe lệch sang phải tim đường theo số làn (đi bên phải); xe máy lệch thêm theo nửa làn.
 */
export function writeSnapshot(sn: SimNetwork, st: SimState): Float32Array {
  const s = st.store;
  const buf = new Float32Array(s.count * SNAPSHOT_STRIDE);
  let k = 0;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    const e = s.edge[i]!;
    const g = sn.geom[e]!;
    const total = g.cum[g.cum.length - 1]!;
    pointAlong(g, (s.pos[i]! / sn.edgeLength[e]!) * total, pt);
    const laneInEdge = s.lane[i]! - sn.edgeLaneStart[e]!;
    const center = sn.edgeTwoWay[e] ? 0 : sn.edgeLanes[e]! / 2;
    const half = s.cls[i] === CLS_MOTORBIKE ? (s.sub[i] === 0 ? -0.25 : 0.25) : 0;
    const offset = (laneInEdge + 0.5 - center + half) * LANE_WIDTH_M;
    const h = pt[2]!;
    buf[k++] = s.id[i]!;
    buf[k++] = pt[0]! + Math.sin(h) * offset; // pháp tuyến bên phải của hướng (cos h, sin h) là (sin h, −cos h)
    buf[k++] = pt[1]! - Math.cos(h) * offset;
    buf[k++] = h;
    buf[k++] = s.cls[i]!;
    buf[k++] = s.speed[i]!;
  }
  return buf;
}
```

`packages/sim/src/host/sim-host.ts`:
```ts
import {
  parseEnvelope, type NetworkData, type SimCommand, type SimCommandType, type SimErrorCode, type SimEvent, type SimSpeed,
} from '@smtf/shared';
import type { Scenario } from '../demand/scenario.ts';
import { totalVehPerHour } from '../demand/scenario.ts';
import { DT } from '../engine/params.ts';
import { createSim, type Sim } from '../engine/sim.ts';
import { writeSnapshot } from '../engine/snapshot.ts';

// Lõi của sim.worker, không phụ thuộc Worker hay DOM: nhận thông điệp thô, trả sự kiện qua `post`.
// Mọi lệnh đều có đúng một phản hồi `ack` hoặc `error` có mã (spec mục 3.3, 11).
export interface ScenarioEntry { id: string; name: string; network: NetworkData; scenario: Scenario }
export interface HostClock { now(): number; every(ms: number, fn: () => void): () => void }
export interface HostDeps { scenarios: readonly ScenarioEntry[]; post: (ev: SimEvent, transfer: ArrayBuffer[]) => void; clock: HostClock }
export interface SimHost { handle(raw: unknown): void; dispose(): void }

export const TICK_MS = 100;            // 10 Hz ảnh chụp
export const STATS_EVERY_TICKS = 10;   // thống kê mỗi giây
const MAX_CATCH_UP = 3;                // bù tối đa 3 lần số bước danh định mỗi nhịp

const LATER: Partial<Record<SimCommandType, string>> = {
  setSignalMode: 'M4', setPhase: 'M4', closeEdge: 'M3', openEdge: 'M3', setGuidanceShare: 'M3',
  setAntiHerding: 'M3', spawnEmergency: 'M5', setGating: 'M5',
};

class HostError extends Error {
  readonly code: SimErrorCode;
  constructor(code: SimErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function createSimHost(deps: HostDeps): SimHost {
  let sim: Sim | null = null;
  let seed = 0;
  let speed: SimSpeed = 1;
  let stopTimer: (() => void) | null = null;
  let debt = 0;
  let lastTick = 0;
  let tick = 0;
  let win = { wallMs: 0, computeMs: 0, simS: 0 };
  let last = { capacityX: null as number | null, achievedX: null as number | null };

  const need = (): Sim => {
    if (!sim) throw new HostError('NO_SCENARIO', 'Chưa nạp kịch bản: gửi setScenario trước');
    return sim;
  };
  const postSnapshot = (s: Sim): void => {
    const buf = writeSnapshot(s.net, s.state);
    deps.post({ type: 'snapshot', simTimeS: s.state.time, count: s.state.store.count, buf }, [buf.buffer as ArrayBuffer]);
  };
  const postStats = (s: Sim): void => {
    const c = s.counters();
    deps.post({ type: 'stats', stats: {
      simTimeS: c.timeS, steps: c.steps, active: c.active, pending: c.pending, spawned: c.spawned, arrived: c.arrived,
      avgTripS: c.avgTripS, capacityX: last.capacityX, achievedX: last.achievedX, speed, running: stopTimer !== null, hash: s.hash(),
    } }, []);
  };
  const pause = (): void => {
    stopTimer?.();
    stopTimer = null;
  };
  const onTick = (): void => {
    const s = sim;
    if (!s) return;
    try {
      const now = deps.clock.now();
      const wall = now - lastTick;
      lastTick = now;
      debt += (speed * wall) / 1000;
      const nominal = (speed * TICK_MS) / 1000 / DT;
      const steps = Math.min(Math.floor(debt / DT + 1e-9), Math.ceil(nominal * MAX_CATCH_UP));
      debt = Math.min(debt - steps * DT, DT * nominal);
      const t0 = deps.clock.now();
      if (steps > 0) s.step(steps);
      win.computeMs += deps.clock.now() - t0;
      win.wallMs += wall;
      win.simS += steps * DT;
      postSnapshot(s);
      if (++tick % STATS_EVERY_TICKS === 0) {
        last = {
          capacityX: win.computeMs > 0 ? (win.simS * 1000) / win.computeMs : null,
          achievedX: win.wallMs > 0 ? (win.simS * 1000) / win.wallMs : null,
        };
        win = { wallMs: 0, computeMs: 0, simS: 0 };
        postStats(s);
      }
    } catch (err) {
      pause();
      deps.post({ type: 'error', reqId: null, cmd: null, code: 'INTERNAL', message: `Sim dừng vì lỗi: ${(err as Error).message}` }, []);
    }
  };

  const run = (cmd: SimCommand): void => {
    switch (cmd.type) {
      case 'setScenario': {
        const found = deps.scenarios.find((e) => e.id === cmd.scenarioId);
        if (!found) throw new HostError('UNKNOWN_SCENARIO', `Không có kịch bản "${cmd.scenarioId}"`);
        pause();
        sim = createSim({ network: found.network, scenario: found.scenario, seed: cmd.seed });
        seed = cmd.seed;
        last = { capacityX: null, achievedX: null };
        deps.post({ type: 'scenarioLoaded', info: {
          id: found.id, name: found.name, seed, vehiclesPerHour: totalVehPerHour(found.scenario),
          signalControllers: sim.signals.controllers.length, origin: [sim.net.origin[0], sim.net.origin[1]],
        } }, []);
        postSnapshot(sim);
        postStats(sim);
        return;
      }
      case 'play': {
        const s = need();
        if (stopTimer) return;
        lastTick = deps.clock.now();
        debt = 0;
        tick = 0;
        win = { wallMs: 0, computeMs: 0, simS: 0 };
        stopTimer = deps.clock.every(TICK_MS, onTick);
        postStats(s);
        return;
      }
      case 'pause':
        pause();
        if (sim) postStats(sim);
        return;
      case 'step': {
        const s = need();
        pause();
        s.step(cmd.count);
        postSnapshot(s);
        postStats(s);
        return;
      }
      case 'setSpeed':
        speed = cmd.speed;
        if (sim) postStats(sim);
        return;
      default:
        throw new HostError('NOT_IMPLEMENTED', `Lệnh ${cmd.type} thuộc mốc ${LATER[cmd.type] ?? 'sau'}, M2 chưa hỗ trợ`);
    }
  };

  deps.post({ type: 'ready', scenarios: deps.scenarios.map((e) => ({ id: e.id, name: e.name })) }, []);

  return {
    handle(raw) {
      const parsed = parseEnvelope(raw);
      if (!parsed.ok) {
        deps.post({ type: 'error', reqId: parsed.reqId, cmd: parsed.cmd, code: parsed.code, message: parsed.message }, []);
        return;
      }
      const { reqId, cmd } = parsed.env;
      try {
        run(cmd);
        deps.post({ type: 'ack', reqId, cmd: cmd.type }, []);
      } catch (err) {
        const code = err instanceof HostError ? err.code : 'INTERNAL';
        deps.post({ type: 'error', reqId, cmd: cmd.type, code, message: (err as Error).message }, []);
      }
    },
    dispose() {
      pause();
      sim = null;
    },
  };
}
```

`packages/sim/src/index.ts` (thay toàn bộ):
```ts
export * from './engine/params.ts';
export * from './engine/rng.ts';
export * from './engine/hash.ts';
export * from './engine/network.ts';
export * from './engine/state.ts';
export * from './engine/sim.ts';
export * from './engine/invariants.ts';
export * from './engine/snapshot.ts';
export * from './demand/scenario.ts';
export * from './demand/demand.ts';
export * from './signals/webster.ts';
export * from './signals/cluster.ts';
export * from './signals/fixed-plan.ts';
export * from './signals/system.ts';
export * from './bench/perf.ts';
export * from './host/sim-host.ts';
export { makeGridNetwork, type GridOptions } from './testing/grid-network.ts';
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: `sim-host.test.ts` 9 test PASS; toàn gói sim 115 test PASS; sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/sim/src/engine/snapshot.ts packages/sim/src/host packages/sim/src/index.ts
git commit -m "M2: ảnh chụp Float32Array và sim host trả ack/error có mã cho mọi lệnh"
```

---

### Task 11: Web: client lệnh, reducer + store Zustand, nội suy khung hình, phép chiếu

**Tệp:**
- Tạo: `apps/web/src/sim/sim-client.ts`, `apps/web/src/sim/sim-state.ts`, `apps/web/src/sim/store.ts`, `apps/web/src/sim/frames.ts`, `apps/web/src/sim/projector.ts`
- Sửa: `apps/web/package.json` (thêm `zustand`), `pnpm-lock.yaml`
- Test: `apps/web/src/sim/sim-web.test.ts`, `apps/web/src/sim/store.test.ts`

**Giao diện:**
- Dùng: kiểu hợp đồng, `SNAPSHOT_STRIDE`, `localToLonLat`, `Origin` (Task 1). Không phụ thuộc `@smtf/sim`.
- Tạo ra:
  - `interface WorkerPort { post; listen(onMessage, onCrash); terminate }`, `workerPort(w: Worker)`, `class SimCommandError { code: ClientErrorCode }`, `ClientErrorCode = SimErrorCode | 'TIMEOUT' | 'WORKER_DEAD'`, `createSimClient(port, handlers, timeoutMs?): SimClient { send(cmd): Promise<void>; dispose() }`, `COMMAND_TIMEOUT_MS = 5000`
  - `type SimStatus`, `interface SimUiState`, `INITIAL_SIM_STATE`, `reduceSimEvent(s, ev)`, `reduceCrash(s, message)`
  - `simStore` (Zustand vanilla) với `apply(ev)`, `crash(message)`, `fail(err)`, `reset()`; hook `useSimStore(selector)`
  - `interface Frame`, `interface FramePair { prev; curr }`, `makeFrame`, `pushFrame`, `clearFrames`, `interpolate(p, now, periodMs, out): number`
  - `interface Projector`, `makeProjector(origin, project)`, `toScreen(p, x, y)`, `screenAngle(p, heading)`

Chạy được song song với Task 3–10 (không chung tệp), nhưng bắt đầu sau khi Task 2 đã gộp để `pnpm-lock.yaml` không xung đột.

- [ ] **Bước 1: Cài Zustand**

Chạy: `pnpm --filter @smtf/web add zustand@^5`
Zustand 5: `createStore<T>()((set) => …)` từ `zustand/vanilla`, `useStore(store, selector)` từ `zustand` (đã tra tài liệu Zustand qua Context7).

- [ ] **Bước 2: Viết test hỏng**

`apps/web/src/sim/sim-web.test.ts`:
```ts
import { SNAPSHOT_STRIDE, type SimEvent, type SimStats } from '@smtf/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearFrames, interpolate, makeFrame, pushFrame, type FramePair } from './frames.ts';
import { makeProjector, screenAngle, toScreen } from './projector.ts';
import { createSimClient, SimCommandError, type WorkerPort } from './sim-client.ts';
import { INITIAL_SIM_STATE, reduceCrash, reduceSimEvent } from './sim-state.ts';

function fakePort() {
  const sent: unknown[] = [];
  let onMessage: (d: unknown) => void = () => {};
  let onCrash: (m: string) => void = () => {};
  const port: WorkerPort = {
    post: (m) => sent.push(m),
    listen: (a, b) => { onMessage = a; onCrash = b; },
    terminate: vi.fn(),
  };
  return { port, sent, reply: (d: unknown) => onMessage(d), crash: (m: string) => onCrash(m) };
}

afterEach(() => { vi.useRealTimers(); });

describe('sim-client', () => {
  it('gửi { reqId, cmd }, xong khi có ack đúng reqId', async () => {
    const f = fakePort();
    const events: SimEvent[] = [];
    const c = createSimClient(f.port, { onEvent: (e) => events.push(e), onCrash: () => {} });
    const p = c.send({ type: 'play' });
    expect(f.sent).toEqual([{ reqId: 1, cmd: { type: 'play' } }]);
    f.reply({ type: 'ack', reqId: 1, cmd: 'play' });
    await expect(p).resolves.toBeUndefined();
    expect(events).toEqual([{ type: 'ack', reqId: 1, cmd: 'play' }]);
  });

  it('error có mã thì Promise hỏng với đúng mã và thông báo', async () => {
    const f = fakePort();
    const c = createSimClient(f.port, { onEvent: () => {}, onCrash: () => {} });
    const p = c.send({ type: 'setSignalMode', mode: 'actuated' });
    f.reply({ type: 'error', reqId: 1, cmd: 'setSignalMode', code: 'NOT_IMPLEMENTED', message: 'thuộc M4' });
    await expect(p).rejects.toMatchObject({ code: 'NOT_IMPLEMENTED', message: 'thuộc M4' });
    await expect(p).rejects.toBeInstanceOf(SimCommandError);
  });

  it('không có phản hồi trong 5 giây thì hỏng TIMEOUT', async () => {
    vi.useFakeTimers();
    const f = fakePort();
    const c = createSimClient(f.port, { onEvent: () => {}, onCrash: () => {} });
    const p = c.send({ type: 'pause' });
    vi.advanceTimersByTime(5000);
    await expect(p).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('Worker chết: lệnh đang chờ và lệnh sau đều hỏng WORKER_DEAD, báo onCrash', async () => {
    const f = fakePort();
    const crashes: string[] = [];
    const c = createSimClient(f.port, { onEvent: () => {}, onCrash: (m) => crashes.push(m) });
    const p = c.send({ type: 'play' });
    f.crash('hết bộ nhớ');
    await expect(p).rejects.toMatchObject({ code: 'WORKER_DEAD' });
    await expect(c.send({ type: 'pause' })).rejects.toMatchObject({ code: 'WORKER_DEAD' });
    expect(crashes).toEqual(['hết bộ nhớ']);
  });
});

describe('nội suy khung hình', () => {
  const frame = (t: number, rows: number[][], at: number) => makeFrame(t, rows.length, Float32Array.from(rows.flat()), at);

  it('vị trí nội suy tuyến tính theo thời gian kể từ khi nhận ảnh mới', () => {
    const p: FramePair = { prev: null, curr: null };
    pushFrame(p, frame(0, [[7, 0, 0, 0, 1, 5]], 1000));
    pushFrame(p, frame(0.5, [[7, 10, 4, 0, 1, 5], [9, 3, 3, 0, 0, 2]], 1100));
    const out = new Float32Array(2 * SNAPSHOT_STRIDE);
    expect(interpolate(p, 1150, 100, out)).toBe(2);
    expect(Array.from(out.slice(0, 3))).toEqual([7, 5, 2]);
    expect(Array.from(out.slice(6, 9))).toEqual([9, 3, 3]); // xe mới: vẽ ở vị trí mới
    interpolate(p, 5000, 100, out);
    expect(out[1]).toBe(10); // quá một nhịp thì đứng ở ảnh mới nhất
  });

  it('hướng nội suy theo cung ngắn qua ±π', () => {
    const p: FramePair = { prev: null, curr: null };
    pushFrame(p, frame(0, [[1, 0, 0, 3, 1, 0]], 0));
    pushFrame(p, frame(0.5, [[1, 0, 0, -3, 1, 0]], 100));
    const out = new Float32Array(SNAPSHOT_STRIDE);
    interpolate(p, 150, 100, out);
    expect(Math.abs(out[3]!)).toBeGreaterThan(3.1);
  });

  it('không có ảnh thì không vẽ gì; clearFrames xoá cả hai', () => {
    const p: FramePair = { prev: null, curr: null };
    expect(interpolate(p, 0, 100, new Float32Array(6))).toBe(0);
    pushFrame(p, frame(0, [[1, 0, 0, 0, 1, 0]], 0));
    clearFrames(p);
    expect(p).toEqual({ prev: null, curr: null });
  });
});

describe('projector', () => {
  // Bản đồ giả: 1 m = 2 px, trục y màn hình hướng xuống.
  const origin = [105.85, 21.03] as const;
  const project = ([lon, lat]: [number, number]) => ({ x: (lon - origin[0]) * 111_320 * Math.cos((21.03 * Math.PI) / 180) * 2 + 50, y: 400 - (lat - origin[1]) * 111_320 * 2 });

  it('đổi mét sang pixel đúng tỉ lệ và hướng', () => {
    const p = makeProjector(origin, project);
    const [x, y] = toScreen(p, 10, 20);
    expect(x).toBeCloseTo(70, 6);
    expect(y).toBeCloseTo(360, 6);
    expect(p.pxPerM).toBeCloseTo(2, 6);
  });

  it('hướng Bắc (π/2 cục bộ) thành góc −π/2 trên màn hình', () => {
    expect(screenAngle(makeProjector(origin, project), Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 9);
  });
});

describe('sim-state (reducer của store)', () => {
  const stats = (running: boolean): SimStats => ({
    simTimeS: 5, steps: 10, active: 3, pending: 0, spawned: 3, arrived: 0, avgTripS: null,
    capacityX: null, achievedX: null, speed: 1, running, hash: 'abcd1234',
  });

  it('ready → paused khi nạp kịch bản → running theo thống kê', () => {
    let s = reduceSimEvent(INITIAL_SIM_STATE, { type: 'ready', scenarios: [{ id: 'a', name: 'A' }] });
    expect(s).toMatchObject({ status: 'ready', scenarios: [{ id: 'a', name: 'A' }] });
    s = reduceSimEvent(s, { type: 'scenarioLoaded', info: { id: 'a', name: 'A', seed: 1, vehiclesPerHour: 10, signalControllers: 2, origin: [105.8, 21] } });
    expect(s.status).toBe('paused');
    s = reduceSimEvent(s, { type: 'stats', stats: stats(true) });
    expect(s.status).toBe('running');
    expect(s.stats?.hash).toBe('abcd1234');
  });

  it('error giữ mã và thông báo; ảnh chụp không đổi trạng thái; crash thì báo', () => {
    const s = reduceSimEvent(INITIAL_SIM_STATE, { type: 'error', reqId: 1, cmd: 'play', code: 'NO_SCENARIO', message: 'Chưa nạp kịch bản' });
    expect(s.lastError).toEqual({ code: 'NO_SCENARIO', message: 'Chưa nạp kịch bản' });
    expect(reduceSimEvent(s, { type: 'snapshot', simTimeS: 0, count: 0, buf: new Float32Array(0) })).toBe(s);
    expect(reduceCrash(s, 'chết')).toMatchObject({ status: 'crashed', crashMessage: 'chết' });
  });
});
```

`apps/web/src/sim/store.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { SimCommandError } from './sim-client.ts';
import { simStore } from './store.ts';

beforeEach(() => simStore.getState().reset());

describe('store Zustand của mô phỏng', () => {
  it('nhận sự kiện qua apply và đổi trạng thái', () => {
    simStore.getState().apply({ type: 'ready', scenarios: [{ id: 'trua', name: 'Buổi trưa' }] });
    expect(simStore.getState()).toMatchObject({ status: 'ready', scenarios: [{ id: 'trua', name: 'Buổi trưa' }] });
  });

  it('fail ghi lỗi phía client kèm mã; crash chuyển sang crashed; reset về ban đầu', () => {
    simStore.getState().fail(new SimCommandError('TIMEOUT', 'Lệnh play quá 5000 ms không có phản hồi'));
    expect(simStore.getState().lastError).toEqual({ code: 'TIMEOUT', message: 'Lệnh play quá 5000 ms không có phản hồi' });
    simStore.getState().crash('Worker chết');
    expect(simStore.getState().status).toBe('crashed');
    simStore.getState().reset();
    expect(simStore.getState()).toMatchObject({ status: 'starting', lastError: null, crashMessage: null });
  });
});
```

- [ ] **Bước 3: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run apps/web/src/sim`
Mong đợi: FAIL, báo không tìm thấy `./frames.ts` và `./sim-client.ts`.

- [ ] **Bước 4: Viết mã**

`apps/web/src/sim/sim-client.ts`:
```ts
import type { SimCommand, SimErrorCode, SimEvent } from '@smtf/shared';

// Phía UI của hợp đồng lệnh: mỗi lệnh là một Promise, xong khi Worker trả `ack`, hỏng khi trả `error` có mã,
// quá thời gian chờ, hoặc Worker chết. Không lệnh nào bị bỏ qua im lặng.
export interface WorkerPort {
  post(msg: unknown): void;
  listen(onMessage: (data: unknown) => void, onCrash: (message: string) => void): void;
  terminate(): void;
}

export type ClientErrorCode = SimErrorCode | 'TIMEOUT' | 'WORKER_DEAD';

export class SimCommandError extends Error {
  readonly code: ClientErrorCode;
  constructor(code: ClientErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface ClientHandlers { onEvent(ev: SimEvent): void; onCrash(message: string): void }
export interface SimClient { send(cmd: SimCommand): Promise<void>; dispose(): void }

export const COMMAND_TIMEOUT_MS = 5000;

const isEvent = (v: unknown): v is SimEvent =>
  typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';

export function createSimClient(port: WorkerPort, h: ClientHandlers, timeoutMs = COMMAND_TIMEOUT_MS): SimClient {
  let nextId = 1;
  let dead = false;
  const waiting = new Map<number, { resolve: () => void; reject: (e: SimCommandError) => void; timer: ReturnType<typeof setTimeout> }>();
  const settle = (reqId: number, err: SimCommandError | null): void => {
    const w = waiting.get(reqId);
    if (!w) return;
    waiting.delete(reqId);
    clearTimeout(w.timer);
    if (err) w.reject(err);
    else w.resolve();
  };
  const failAll = (code: ClientErrorCode, message: string): void => {
    for (const id of [...waiting.keys()]) settle(id, new SimCommandError(code, message));
  };

  port.listen(
    (data) => {
      if (!isEvent(data)) return;
      if (data.type === 'ack') settle(data.reqId, null);
      if (data.type === 'error' && data.reqId !== null) settle(data.reqId, new SimCommandError(data.code, data.message));
      h.onEvent(data);
    },
    (message) => {
      dead = true;
      failAll('WORKER_DEAD', message);
      h.onCrash(message);
    },
  );

  return {
    send(cmd) {
      if (dead) return Promise.reject(new SimCommandError('WORKER_DEAD', 'Worker mô phỏng đã dừng'));
      const reqId = nextId++;
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => settle(reqId, new SimCommandError('TIMEOUT', `Lệnh ${cmd.type} quá ${timeoutMs} ms không có phản hồi`)), timeoutMs);
        waiting.set(reqId, { resolve, reject, timer });
        port.post({ reqId, cmd });
      });
    },
    dispose() {
      dead = true;
      failAll('WORKER_DEAD', 'Đã đóng kết nối tới Worker');
      port.terminate();
    },
  };
}

/** Bọc Worker thật thành WorkerPort. */
export function workerPort(w: Worker): WorkerPort {
  return {
    post: (msg) => w.postMessage(msg),
    listen(onMessage, onCrash) {
      w.addEventListener('message', (ev: MessageEvent<unknown>) => onMessage(ev.data));
      w.addEventListener('error', (ev: ErrorEvent) => onCrash(ev.message || 'Worker mô phỏng gặp lỗi'));
      w.addEventListener('messageerror', () => onCrash('Worker gửi dữ liệu không đọc được'));
    },
    terminate: () => w.terminate(),
  };
}
```

`apps/web/src/sim/sim-state.ts`:
```ts
import type { ScenarioInfo, ScenarioSummary, SimEvent, SimStats } from '@smtf/shared';

// Trạng thái UI của mô phỏng và hàm chuyển trạng thái thuần (store Zustand chỉ bọc hàm này).
// Ảnh chụp 10 Hz KHÔNG đi qua store để tránh render lại React; chúng vào FramePair riêng.
export type SimStatus = 'starting' | 'ready' | 'running' | 'paused' | 'crashed';

export interface SimUiState {
  status: SimStatus;
  scenarios: ScenarioSummary[];
  scenario: ScenarioInfo | null;
  stats: SimStats | null;
  lastError: { code: string; message: string } | null;
  crashMessage: string | null;
}

export const INITIAL_SIM_STATE: SimUiState = {
  status: 'starting', scenarios: [], scenario: null, stats: null, lastError: null, crashMessage: null,
};

export function reduceSimEvent(s: SimUiState, ev: SimEvent): SimUiState {
  switch (ev.type) {
    case 'ready':
      return { ...s, status: s.status === 'starting' ? 'ready' : s.status, scenarios: ev.scenarios };
    case 'scenarioLoaded':
      return { ...s, status: 'paused', scenario: ev.info, stats: null, lastError: null };
    case 'stats':
      return { ...s, stats: ev.stats, status: ev.stats.running ? 'running' : 'paused' };
    case 'error':
      return { ...s, lastError: { code: ev.code, message: ev.message } };
    case 'ack':
    case 'snapshot':
      return s;
  }
}

export function reduceCrash(s: SimUiState, message: string): SimUiState {
  return { ...s, status: 'crashed', crashMessage: message };
}
```

`apps/web/src/sim/store.ts`:
```ts
import type { SimEvent } from '@smtf/shared';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { SimCommandError } from './sim-client.ts';
import { INITIAL_SIM_STATE, reduceCrash, reduceSimEvent, type SimUiState } from './sim-state.ts';

export interface SimStore extends SimUiState {
  apply(ev: SimEvent): void;
  crash(message: string): void;
  fail(err: unknown): void;   // lỗi phía client (quá thời gian, Worker chết) — không nuốt lỗi
  reset(): void;
}

export const simStore = createStore<SimStore>()((set) => ({
  ...INITIAL_SIM_STATE,
  apply: (ev) => set((s) => reduceSimEvent(s, ev)),
  crash: (message) => set((s) => reduceCrash(s, message)),
  fail: (err) => set({
    lastError: err instanceof SimCommandError
      ? { code: err.code, message: err.message }
      : { code: 'CLIENT', message: err instanceof Error ? err.message : String(err) },
  }),
  reset: () => set({ ...INITIAL_SIM_STATE }),
}));

export function useSimStore<T>(selector: (s: SimStore) => T): T {
  return useStore(simStore, selector);
}
```

`apps/web/src/sim/frames.ts`:
```ts
import { SNAPSHOT_STRIDE } from '@smtf/shared';

// Ảnh chụp đến 10 Hz; lớp vẽ chạy 60 FPS nội suy giữa ảnh trước và ảnh mới nhất (trễ một nhịp 100 ms).
export interface Frame { simTimeS: number; count: number; buf: Float32Array; receivedAt: number; index: Map<number, number> }
export interface FramePair { prev: Frame | null; curr: Frame | null }

export function makeFrame(simTimeS: number, count: number, buf: Float32Array, receivedAt: number): Frame {
  const index = new Map<number, number>();
  for (let k = 0; k < count; k++) index.set(buf[k * SNAPSHOT_STRIDE]!, k);
  return { simTimeS, count, buf, receivedAt, index };
}

export function pushFrame(p: FramePair, f: Frame): void {
  p.prev = p.curr;
  p.curr = f;
}

export function clearFrames(p: FramePair): void {
  p.prev = null;
  p.curr = null;
}

const lerpAngle = (a: number, b: number, t: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

/**
 * Ghi vào `out` vị trí nội suy của mọi xe trong ảnh mới nhất; trả số xe đã ghi.
 * Xe mới (không có trong ảnh trước) vẽ ở vị trí mới; xe đã ra khỏi mạng thì không vẽ.
 */
export function interpolate(p: FramePair, now: number, periodMs: number, out: Float32Array): number {
  const c = p.curr;
  if (!c) return 0;
  const t = Math.min(1, Math.max(0, (now - c.receivedAt) / periodMs));
  const prev = p.prev;
  for (let k = 0; k < c.count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    const j = prev ? prev.index.get(c.buf[o]!) : undefined;
    for (let f = 0; f < SNAPSHOT_STRIDE; f++) out[o + f] = c.buf[o + f]!;
    if (prev && j !== undefined) {
      const q = j * SNAPSHOT_STRIDE;
      out[o + 1] = prev.buf[q + 1]! + (c.buf[o + 1]! - prev.buf[q + 1]!) * t;
      out[o + 2] = prev.buf[q + 2]! + (c.buf[o + 2]! - prev.buf[q + 2]!) * t;
      out[o + 3] = lerpAngle(prev.buf[q + 3]!, c.buf[o + 3]!, t);
    }
  }
  return c.count;
}
```

`apps/web/src/sim/projector.ts`:
```ts
import { localToLonLat, type Origin } from '@smtf/shared';

// Đổi toạ độ cục bộ (mét) của ảnh chụp sang pixel màn hình. Vùng nhỏ (~1,5 km) nên phép chiếu
// Web Mercator gần như affine: lấy 3 điểm mốc qua `project` của bản đồ rồi dựng ma trận.
export interface Projector { x0: number; y0: number; ax: number; ay: number; bx: number; by: number; pxPerM: number }

const REF_M = 100;

export function makeProjector(origin: Origin, project: (lonLat: [number, number]) => { x: number; y: number }): Projector {
  const p0 = project(localToLonLat(origin, 0, 0));
  const px = project(localToLonLat(origin, REF_M, 0));
  const py = project(localToLonLat(origin, 0, REF_M));
  const ax = (px.x - p0.x) / REF_M;
  const ay = (px.y - p0.y) / REF_M;
  const bx = (py.x - p0.x) / REF_M;
  const by = (py.y - p0.y) / REF_M;
  return { x0: p0.x, y0: p0.y, ax, ay, bx, by, pxPerM: Math.hypot(ax, ay) };
}

export function toScreen(p: Projector, x: number, y: number): [number, number] {
  return [p.x0 + p.ax * x + p.bx * y, p.y0 + p.ay * x + p.by * y];
}

/** Góc vẽ trên màn hình (rad, chiều kim đồng hồ vì trục y màn hình hướng xuống) từ hướng cục bộ. */
export function screenAngle(p: Projector, heading: number): number {
  const dx = Math.cos(heading);
  const dy = Math.sin(heading);
  return Math.atan2(p.ay * dx + p.by * dy, p.ax * dx + p.bx * dy);
}
```

- [ ] **Bước 5: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run apps/web && pnpm typecheck && pnpm lint`
Mong đợi: `sim-web.test.ts` 11 test PASS, `store.test.ts` 2 test PASS (cùng 3 test cũ của web); sạch.

- [ ] **Bước 6: Commit**

```bash
git add apps/web/src/sim apps/web/package.json pnpm-lock.yaml
git commit -m "M2: client lệnh có ack/error/timeout, store Zustand, nội suy khung hình, phép chiếu"
```

---

### Task 12: Web: `sim.worker`, lớp vẽ xe 60 FPS, bảng điều khiển, e2e và ảnh chụp

**Tệp:**
- Tạo: `apps/web/src/sim/sim.worker.ts`, `apps/web/src/sim/useSim.ts`, `apps/web/src/sim/debug-hook.ts`, `apps/web/src/sim/VehicleLayer.tsx`, `apps/web/src/sim/SimControls.tsx`, `apps/web/e2e/sim-run.spec.ts`, `apps/web/e2e/sim-contract.spec.ts`, `apps/web/e2e/sim-perf.spec.ts`
- Sửa: `apps/web/src/App.tsx`, `apps/web/src/map/NetworkMap.tsx`, `apps/web/src/styles.css`, `apps/web/vite.config.ts`, `apps/web/package.json` (thêm `@smtf/sim`), `pnpm-lock.yaml`, `PLAN.md`
- Tạo (sinh ra rồi commit): `docs/screens/m2-mo-phong.png`, `docs/screens/m2-thu-tai-3000.png`

**Giao diện:**
- Dùng: `createSimHost`, `parseScenario`, `loadTestScenario`, `ScenarioEntry` (`@smtf/sim`, Task 10); `loadNetwork` (`@smtf/network`); toàn bộ Task 11.
- Tạo ra:
  - `useSim(): { send(cmd); frames: FramePair; restart() }` — `restart` là nút "Chạy lại từ seed" khi Worker chết (spec mục 11)
  - `installDebugHook(send)`: chỉ khi URL có `?debug`, đặt `window.__smtfSim = { send, state }` cho e2e
  - `<VehicleLayer map frames origin />`: canvas `data-testid="vehicle-layer"`, thuộc tính `data-vehicles-drawn` cập nhật mỗi 0,5 s
  - `<SimControls send restart />` với `data-testid`: `sim-scenario`, `sim-seed`, `sim-load`, `sim-play`, `sim-step`, `sim-speed-1|5|10`, `sim-error`, `sim-crash`, `stat-sim-time`, `stat-active`, `stat-pending`, `stat-arrived`, `stat-capacity`, `stat-hash` (số ở `data-value`)
  - `NetworkMap` thêm prop tuỳ chọn `onMapReady?: (map: maplibregl.Map | null) => void`
  - Worker có 4 kịch bản: 3 kịch bản Hồ Gươm + `thu-tai-3000`

- [ ] **Bước 1: Cài phụ thuộc, cấu hình Worker**

Chạy: `pnpm --filter @smtf/web add "@smtf/sim@workspace:*"`

`apps/web/vite.config.ts`:
```ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Cho phép đọc data/ ở gốc repo (M1 import network.json).
  server: { fs: { allow: ['../..'] } },
  // sim.worker import nhiều module: đóng gói dạng ES module.
  worker: { format: 'es' },
});
```

- [ ] **Bước 2: Viết e2e hỏng**

`apps/web/e2e/sim-run.spec.ts`:
```ts
import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';

function watch(page: Page): { errors: string[]; requests: string[] } {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requests.push(req.url()));
  return { errors, requests };
}

const num = async (page: Page, testId: string): Promise<number> => Number(await page.getByTestId(testId).getAttribute('data-value'));

test('nạp kịch bản sáng cao điểm, chạy 10×: xe được vẽ trên bản đồ, thời gian sim tăng', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByTestId('sim-scenario').locator('option')).toHaveCount(4);
  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-seed').fill('7');
  await page.getByTestId('sim-load').click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400'); // khởi động nóng
  await page.getByTestId('sim-speed-10').click();
  await page.getByTestId('sim-play').click();
  await expect(page.getByTestId('sim-play')).toHaveText('Tạm dừng');
  await expect.poll(() => num(page, 'stat-sim-time'), { timeout: 15_000 }).toBeGreaterThanOrEqual(20);
  await expect.poll(async () => Number(await page.getByTestId('vehicle-layer').getAttribute('data-vehicles-drawn')), { timeout: 10_000 })
    .toBeGreaterThan(100);
  expect(await num(page, 'stat-capacity')).toBeGreaterThanOrEqual(10);
  if (process.env.M2_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m2-mo-phong.png' });
  await page.getByTestId('sim-play').click();
  await expect(page.getByTestId('sim-play')).toHaveText('Chạy');
  const t = await num(page, 'stat-sim-time');
  await page.getByTestId('sim-step').click();
  await expect.poll(() => num(page, 'stat-sim-time')).toBe(t + 0.5);
  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});
```

`apps/web/e2e/sim-contract.spec.ts`:
```ts
import { expect, test, type Page } from '@playwright/test';
import type { SimCommand } from '@smtf/shared';

// Kiểm xuyên lớp UI → Worker → sim host qua cửa kiểm thử ?debug (spec mục 2: lỗi COMMAND_UNSUPPORTED của bản cũ).
async function open(page: Page): Promise<void> {
  await page.goto('/?debug=1');
  await page.waitForFunction(() => window.__smtfSim !== undefined && window.__smtfSim.state().status === 'ready', null, { timeout: 15_000 });
}

async function sendAll(page: Page, cmds: SimCommand[]): Promise<string[]> {
  return page.evaluate(async (list) => {
    const out: string[] = [];
    for (const c of list) {
      try {
        await window.__smtfSim!.send(c);
        out.push('ack');
      } catch (e) {
        out.push((e as { code?: string }).code ?? 'không mã');
      }
    }
    return out;
  }, cmds);
}

test('mọi lệnh của hợp đồng có ack hoặc error có mã qua Worker thật', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await open(page);
  const result = await sendAll(page, [
    { type: 'play' },
    { type: 'setScenario', scenarioId: 'khong-co', seed: 1 },
    { type: 'setScenario', scenarioId: 'trua', seed: 3 },
    { type: 'setSignalMode', mode: 'actuated' },
    { type: 'setPhase', node: 'x', phaseId: 'x:A', durationS: 10 },
    { type: 'closeEdge', edgeId: 'x' },
    { type: 'openEdge', edgeId: 'x' },
    { type: 'spawnEmergency', fromNode: 'a', toNode: 'b' },
    { type: 'setGuidanceShare', share: 0.3 },
    { type: 'setAntiHerding', enabled: false },
    { type: 'setGating', enabled: true },
    { type: 'setSpeed', speed: 5 },
    { type: 'play' },
    { type: 'pause' },
    { type: 'step', count: 3 },
  ]);
  expect(result).toEqual([
    'NO_SCENARIO', 'UNKNOWN_SCENARIO', 'ack',
    'NOT_IMPLEMENTED', 'NOT_IMPLEMENTED', 'NOT_IMPLEMENTED', 'NOT_IMPLEMENTED', 'NOT_IMPLEMENTED',
    'NOT_IMPLEMENTED', 'NOT_IMPLEMENTED', 'NOT_IMPLEMENTED',
    'ack', 'ack', 'ack', 'ack',
  ]);
  expect(errors).toEqual([]);
});

test('cùng kịch bản, cùng seed, cùng số bước → cùng hash sau khi tải lại trang', async ({ page }) => {
  const hashAfter = async (): Promise<string> => {
    await open(page);
    await sendAll(page, [{ type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 42 }, { type: 'step', count: 200 }]);
    await page.waitForFunction(() => window.__smtfSim!.state().stats?.steps === 200);
    return page.evaluate(() => window.__smtfSim!.state().stats!.hash);
  };
  const a = await hashAfter();
  const b = await hashAfter();
  expect(a).toMatch(/^[0-9a-f]{8}$/);
  expect(b).toBe(a);
});
```

`apps/web/e2e/sim-perf.spec.ts`:
```ts
import { expect, test } from '@playwright/test';

// Tiêu chí M2 (spec mục 9): 3.000 xe chạy ≥ 10× thời gian thật trong Worker.
test('thử tải: ≥ 3.000 xe trong Worker, khả năng ≥ 10× và thực chạy ≈ 10× thời gian thật', async ({ page }) => {
  await page.goto('/?debug=1');
  await page.waitForFunction(() => window.__smtfSim?.state().status === 'ready', null, { timeout: 15_000 });
  await page.evaluate(async () => {
    const sim = window.__smtfSim!;
    await sim.send({ type: 'setScenario', scenarioId: 'thu-tai-3000', seed: 1 });
    await sim.send({ type: 'setSpeed', speed: 10 });
    await sim.send({ type: 'play' });
  });
  // Đợi 3 lần thống kê (3 giây đồng hồ) để có số đo ổn định.
  await page.waitForFunction(() => (window.__smtfSim!.state().stats?.simTimeS ?? 0) >= 30, null, { timeout: 20_000 });
  const s = await page.evaluate(() => window.__smtfSim!.state().stats!);
  console.log(`Worker: ${s.active} xe, khả năng ${s.capacityX?.toFixed(1)}×, thực chạy ${s.achievedX?.toFixed(2)}×`);
  expect(s.active).toBeGreaterThanOrEqual(3000);
  expect(s.capacityX).not.toBeNull();
  expect(s.capacityX!).toBeGreaterThanOrEqual(10);
  expect(s.achievedX!).toBeGreaterThanOrEqual(9.5);
  await expect.poll(async () => Number(await page.getByTestId('vehicle-layer').getAttribute('data-vehicles-drawn'))).toBeGreaterThan(1000);
  if (process.env.M2_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m2-thu-tai-3000.png' });
});
```

Chạy: `pnpm --filter @smtf/web build && pnpm test:e2e`
Mong đợi: typecheck/build hỏng vì chưa có `window.__smtfSim` (hoặc 3 test mới FAIL); 3 test cũ vẫn PASS.

- [ ] **Bước 3: Viết Worker, hook, cửa kiểm thử**

`apps/web/src/sim/sim.worker.ts`:
```ts
import { loadNetwork } from '@smtf/network';
import type { SimEvent } from '@smtf/shared';
import { createSimHost, loadTestScenario, parseScenario, type ScenarioEntry } from '@smtf/sim';
import networkJson from '../../../../data/hoan-kiem/network.json';
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json';
import toiJson from '../../../../data/hoan-kiem/scenarios/toi-cuoi-tuan.json';
import truaJson from '../../../../data/hoan-kiem/scenarios/trua.json';

// Worker mô phỏng: chỉ là vỏ nối thông điệp với sim host (logic và test nằm ở @smtf/sim).
interface WorkerScope {
  postMessage(msg: unknown, transfer: Transferable[]): void;
  onmessage: ((ev: MessageEvent<unknown>) => void) | null;
}
const scope = self as unknown as WorkerScope;

const network = loadNetwork(networkJson as unknown);
const base = [sangJson, truaJson, toiJson].map((j) => parseScenario(j as unknown));
const scenarios: ScenarioEntry[] = [...base, loadTestScenario(base[0]!)]
  .map((scenario) => ({ id: scenario.id, name: scenario.name, network, scenario }));

const host = createSimHost({
  scenarios,
  post: (ev: SimEvent, transfer: ArrayBuffer[]) => scope.postMessage(ev, transfer),
  clock: {
    now: () => performance.now(),
    every: (ms, fn) => {
      const h = setInterval(fn, ms);
      return () => clearInterval(h);
    },
  },
});
scope.onmessage = (ev) => host.handle(ev.data);
```

`apps/web/src/sim/useSim.ts`:
```ts
import type { SimCommand } from '@smtf/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { clearFrames, makeFrame, pushFrame, type FramePair } from './frames.ts';
import { createSimClient, workerPort, type SimClient } from './sim-client.ts';
import { simStore } from './store.ts';

export interface SimHandle { send(cmd: SimCommand): Promise<void>; frames: FramePair; restart(): void }

/** Tạo sim.worker, nối sự kiện vào store (thống kê, lỗi) và FramePair (ảnh chụp 10 Hz, không qua React). */
export function useSim(): SimHandle {
  const frames = useRef<FramePair>({ prev: null, curr: null });
  const client = useRef<SimClient | null>(null);
  const lastLoad = useRef<{ scenarioId: string; seed: number } | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    const c = createSimClient(workerPort(worker), {
      onEvent: (ev) => {
        if (ev.type === 'snapshot') {
          pushFrame(frames.current, makeFrame(ev.simTimeS, ev.count, ev.buf, performance.now()));
          return;
        }
        if (ev.type === 'scenarioLoaded') clearFrames(frames.current);
        simStore.getState().apply(ev);
      },
      onCrash: (message) => simStore.getState().crash(message),
    });
    client.current = c;
    const reload = lastLoad.current;
    if (generation > 0 && reload) {
      c.send({ type: 'setScenario', ...reload }).catch((e: unknown) => simStore.getState().fail(e));
    }
    return () => {
      c.dispose();
      client.current = null;
    };
  }, [generation]);

  const send = useCallback((cmd: SimCommand): Promise<void> => {
    if (cmd.type === 'setScenario') lastLoad.current = { scenarioId: cmd.scenarioId, seed: cmd.seed };
    if (!client.current) return Promise.reject(new Error('Worker mô phỏng chưa sẵn sàng'));
    return client.current.send(cmd);
  }, []);

  // "Chạy lại từ seed" (spec mục 11): tạo Worker mới và nạp lại đúng kịch bản, seed cuối cùng.
  const restart = useCallback(() => {
    simStore.getState().reset();
    clearFrames(frames.current);
    setGeneration((g) => g + 1);
  }, []);

  return { send, frames: frames.current, restart };
}
```

`apps/web/src/sim/debug-hook.ts`:
```ts
import type { SimCommand } from '@smtf/shared';
import type { SimUiState } from './sim-state.ts';
import { simStore } from './store.ts';

// Cửa kiểm thử cho e2e: chỉ bật khi URL có ?debug, để gửi lệnh thô và đọc trạng thái store.
export interface SmtfDebug { send(cmd: SimCommand): Promise<void>; state(): SimUiState }

declare global {
  interface Window { __smtfSim?: SmtfDebug }
}

export function installDebugHook(send: (cmd: SimCommand) => Promise<void>): () => void {
  if (!new URLSearchParams(window.location.search).has('debug')) return () => {};
  window.__smtfSim = { send, state: () => simStore.getState() };
  return () => {
    delete window.__smtfSim;
  };
}
```

- [ ] **Bước 4: Viết lớp vẽ và bảng điều khiển**

`apps/web/src/sim/VehicleLayer.tsx`:
```tsx
import { SNAPSHOT_STRIDE, type Origin } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { interpolate, type FramePair } from './frames.ts';
import { makeProjector, screenAngle, toScreen } from './projector.ts';

// Lớp canvas vẽ xe trên bản đồ, 60 FPS, nội suy giữa hai ảnh chụp 10 Hz.
const COLORS = ['#2563eb', '#dc2626', '#d97706']; // xe máy, ô tô, buýt
const SIZE_M: ReadonlyArray<readonly [number, number]> = [[1.9, 0.8], [4.5, 1.8], [12, 2.5]]; // dài, rộng
const SNAPSHOT_PERIOD_MS = 100;

type Props = { map: MapLibreMap | null; frames: FramePair; origin: Origin | null };

export function VehicleLayer({ map, frames, origin }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !map || !origin) return;
    const ctx = el.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas 2D');
    let raf = 0;
    let scratch = new Float32Array(0);
    let lastMark = -Infinity;
    const draw = (now: number): void => {
      raf = requestAnimationFrame(draw);
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const need = (frames.curr?.count ?? 0) * SNAPSHOT_STRIDE;
      if (scratch.length < need) scratch = new Float32Array(need * 2);
      const n = interpolate(frames, now, SNAPSHOT_PERIOD_MS, scratch);
      const proj = makeProjector(origin, (ll) => map.project(ll));
      let drawn = 0;
      for (let k = 0; k < n; k++) {
        const o = k * SNAPSHOT_STRIDE;
        const [x, y] = toScreen(proj, scratch[o + 1]!, scratch[o + 2]!);
        if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
        const cls = scratch[o + 4]!;
        const size = SIZE_M[cls] ?? SIZE_M[1]!;
        const len = Math.max(3, size[0] * proj.pxPerM);
        const wid = Math.max(2, size[1] * proj.pxPerM);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(screenAngle(proj, scratch[o + 3]!));
        ctx.fillStyle = COLORS[cls] ?? COLORS[1]!;
        ctx.fillRect(-len, -wid / 2, len, wid); // đầu xe ở (x, y), thân kéo về phía sau
        ctx.restore();
        drawn++;
      }
      if (now - lastMark > 500) {
        el.dataset.vehiclesDrawn = String(drawn);
        lastMark = now;
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [map, frames, origin]);

  return <canvas ref={canvas} className="vehicle-layer" data-testid="vehicle-layer" data-vehicles-drawn="0" aria-hidden="true" />;
}
```

`apps/web/src/sim/SimControls.tsx`:
```tsx
import type { SimCommand } from '@smtf/shared';
import { useState } from 'react';
import { simStore, useSimStore } from './store.ts';

const vi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const mmss = (s: number): string => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const SPEEDS = [1, 5, 10] as const;

type Props = { send: (cmd: SimCommand) => Promise<void>; restart: () => void };

export function SimControls({ send, restart }: Props) {
  const status = useSimStore((s) => s.status);
  const scenarios = useSimStore((s) => s.scenarios);
  const scenario = useSimStore((s) => s.scenario);
  const stats = useSimStore((s) => s.stats);
  const lastError = useSimStore((s) => s.lastError);
  const crashMessage = useSimStore((s) => s.crashMessage);
  const [pick, setPick] = useState('sang-cao-diem');
  const [seed, setSeed] = useState(1);
  // Lỗi từ Worker đã vào store qua sự kiện `error`; lỗi phía client (quá giờ, Worker chết) ghi qua fail.
  const fire = (cmd: SimCommand): void => {
    send(cmd).catch((e: unknown) => simStore.getState().fail(e));
  };
  const running = status === 'running';
  const speed = stats?.speed ?? 1;

  return (
    <section className="sim-controls" aria-label="Điều khiển mô phỏng">
      {status === 'crashed' && (
        <div role="alert" data-testid="sim-crash">
          Mô phỏng đã dừng vì lỗi: {crashMessage} <button type="button" onClick={restart}>Chạy lại từ seed</button>
        </div>
      )}
      <div className="row">
        <label>Kịch bản{' '}
          <select data-testid="sim-scenario" value={pick} disabled={scenarios.length === 0} onChange={(e) => setPick(e.target.value)}>
            {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Seed{' '}
          <input data-testid="sim-seed" type="number" min={0} value={seed} onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        </label>
        <button type="button" data-testid="sim-load" disabled={scenarios.length === 0} onClick={() => fire({ type: 'setScenario', scenarioId: pick, seed })}>Nạp</button>
      </div>
      <div className="row">
        <button type="button" data-testid="sim-play" disabled={!scenario} onClick={() => fire(running ? { type: 'pause' } : { type: 'play' })}>
          {running ? 'Tạm dừng' : 'Chạy'}
        </button>
        <button type="button" data-testid="sim-step" disabled={!scenario} onClick={() => fire({ type: 'step', count: 1 })}>Bước</button>
        {SPEEDS.map((v) => (
          <button key={v} type="button" data-testid={`sim-speed-${v}`} aria-pressed={speed === v} onClick={() => fire({ type: 'setSpeed', speed: v })}>{v}×</button>
        ))}
      </div>
      {lastError && <p role="alert" data-testid="sim-error">{lastError.message} ({lastError.code})</p>}
      {stats && (
        <dl>
          <dt>Thời gian mô phỏng</dt><dd data-testid="stat-sim-time" data-value={stats.simTimeS}>{mmss(stats.simTimeS)}</dd>
          <dt>Xe đang chạy</dt><dd data-testid="stat-active" data-value={stats.active}>{vi.format(stats.active)}</dd>
          <dt>Xe chờ vào</dt><dd data-testid="stat-pending" data-value={stats.pending}>{vi.format(stats.pending)}</dd>
          <dt>Đã sinh / đã đến</dt><dd data-testid="stat-arrived" data-value={stats.arrived}>{vi.format(stats.spawned)} / {vi.format(stats.arrived)}</dd>
          <dt>Chuyến trung bình</dt><dd>{stats.avgTripS === null ? '—' : `${vi.format(stats.avgTripS)} giây`}</dd>
          <dt>Khả năng</dt><dd data-testid="stat-capacity" data-value={stats.capacityX ?? ''}>{stats.capacityX === null ? '—' : `${vi.format(stats.capacityX)}× thời gian thật`}</dd>
          <dt>Hash trạng thái</dt><dd data-testid="stat-hash"><code>{stats.hash}</code></dd>
        </dl>
      )}
    </section>
  );
}
```

- [ ] **Bước 5: Nối vào bản đồ và App**

`apps/web/src/map/NetworkMap.tsx` (thay toàn bộ; chỉ thêm prop `onMapReady` so với M1):
```tsx
import type { Basemap, NetworkData } from '@smtf/shared';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { edgesToGeoJson, signalsToGeoJson, type EdgeProps } from './network-geojson.ts';

type Props = {
  network: NetworkData;
  basemap: Basemap;
  onSelectEdge: (edge: EdgeProps) => void;
  onMapReady?: (map: maplibregl.Map | null) => void; // lớp vẽ xe (M2) cần bản đồ để chiếu toạ độ
};

export function NetworkMap({ network, basemap, onSelectEdge, onMapReady }: Props) {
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
      attributionControl: { compact: false, customAttribution: '© OpenStreetMap contributors (ODbL)' },
    });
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
      map.on('idle', () => {
        const el = container.current;
        if (!el) return;
        el.dataset.renderedDuong = String(map.queryRenderedFeatures({ layers: ['duong'] }).length);
        el.dataset.renderedDen = String(map.queryRenderedFeatures({ layers: ['den'] }).length);
        el.dataset.renderedNuoc = String(map.queryRenderedFeatures({ layers: ['nuoc'] }).length);
      });
      setReady(true);
      onMapReady?.(map);
    });
    return () => {
      onMapReady?.(null);
      map.remove();
    };
  }, [network, basemap, onSelectEdge, onMapReady]);

  return <div ref={container} className="map" data-map-ready={ready ? 'true' : 'false'} />;
}
```

`apps/web/src/App.tsx` (thay toàn bộ):
```tsx
import { PCU } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useState } from 'react';
import { basemap, network } from './data/hoan-kiem.ts';
import { NetworkMap } from './map/NetworkMap.tsx';
import { networkStats, type EdgeProps } from './map/network-geojson.ts';
import { installDebugHook } from './sim/debug-hook.ts';
import { SimControls } from './sim/SimControls.tsx';
import { useSimStore } from './sim/store.ts';
import { useSim } from './sim/useSim.ts';
import { VehicleLayer } from './sim/VehicleLayer.tsx';

const vi = new Intl.NumberFormat('vi-VN');
const stats = networkStats(network);

export function App() {
  const [edge, setEdge] = useState<EdgeProps | null>(null);
  const onSelectEdge = useCallback((e: EdgeProps) => setEdge(e), []);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const sim = useSim();
  const origin = useSimStore((s) => s.scenario?.origin ?? null);
  useEffect(() => installDebugHook(sim.send), [sim.send]);
  return (
    <div className="app">
      <header><h1>SMTF Hà Nội — Trung tâm mô phỏng</h1></header>
      <div className="body">
        <div className="map-wrap">
          <NetworkMap network={network} basemap={basemap} onSelectEdge={onSelectEdge} onMapReady={setMap} />
          <VehicleLayer map={map} frames={sim.frames} origin={origin} />
        </div>
        <aside>
          <h2>Mô phỏng</h2>
          <SimControls send={sim.send} restart={sim.restart} />
          <h2>Mạng đường khu Hồ Gươm</h2>
          <dl>
            <dt>Nút giao</dt><dd data-testid="stat-nodes">{vi.format(stats.interiorNodes)}</dd>
            <dt>Nút có đèn</dt><dd data-testid="stat-signals">{stats.signals}</dd>
            <dt>Cạnh có hướng</dt><dd data-testid="stat-edges">{vi.format(stats.edges)}</dd>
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

Thêm vào cuối `apps/web/src/styles.css`:
```css
.map-wrap { position: relative; min-height: 0; }
.vehicle-layer { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.sim-controls .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 8px; }
.sim-controls input[type=number] { width: 6em; }
.sim-controls button[aria-pressed=true] { font-weight: 700; }
[role=alert] { color: #b91c1c; }
```

- [ ] **Bước 6: Build, chạy e2e, chụp ảnh**

Chạy (PowerShell):
```powershell
pnpm typecheck; if ($?) { pnpm --filter @smtf/web build }; if ($?) { $env:M2_SCREENSHOT = '1'; pnpm test:e2e; Remove-Item Env:M2_SCREENSHOT }
```
Mong đợi:
- 6 test e2e PASS (smoke, network-map, sim-run, sim-contract × 2, sim-perf);
- sim-perf in dòng kiểu `Worker: 3304 xe, khả năng 240.4×, thực chạy 10.00×`;
- có `docs/screens/m2-mo-phong.png` và `docs/screens/m2-thu-tai-3000.png`. Mở ảnh: xe nằm trên tim đường, không lệch khỏi phố, hồ ở giữa.

Nếu sim-perf hỏng ở `achievedX ≥ 9,5` nhưng `capacityX ≥ 10`: ghi số đo vào báo cáo và dừng, không hạ ngưỡng.

- [ ] **Bước 7: Xem tận mắt**

Chạy `pnpm --filter @smtf/web dev`, mở URL Vite, nạp "Sáng cao điểm", bấm Chạy, 10×:
- xe máy (xanh dương), ô tô (đỏ), buýt (cam) chạy theo làn, dừng ở đèn đỏ, xe máy dồn lên đầu vạch;
- chuyển động mượt (không giật 10 Hz);
- bấm Tạm dừng rồi Bước: thời gian tăng đúng 0,5 s.
Tắt dev server theo PID khi xong.

- [ ] **Bước 8: Cổng kiểm, cập nhật PLAN.md, commit**

Sửa `PLAN.md`: dòng M2 thành "Xong"; thêm vào mục "Giới hạn đã biết" các mục ở phần "Giả định và quyết định mở" của kế hoạch này mà task không xử lý; ghi số đo benchmark Node và Worker.

Chạy: `pnpm check`
Mong đợi: xanh (typecheck, lint, 165 test Vitest, build, 6 e2e).

```bash
git add apps/web docs/screens PLAN.md pnpm-lock.yaml
git commit -m "M2: sim.worker, lớp vẽ xe nội suy 60 FPS, bảng điều khiển, e2e hợp đồng và hiệu năng"
```

---

## Giả định và quyết định mở

Các điểm dưới đây là lựa chọn mặc định của kế hoạch; chủ dự án cần xác nhận hoặc đổi trước/khi review M2.

1. **Nhiều nút có đèn ở một ngã tư (giới hạn M1).** Chọn: gộp nút có đèn cách nhau ≤ 40 m thành một bộ điều khiển, xếp pha theo trục hướng vào (Task 5). Dữ liệu thật: 28 nút → 24 bộ điều khiển. Rủi ro: hai ngã tư thật cách nhau < 40 m bị gộp; trục pha của nút méo có thể xếp sai nhóm. Phương án khác: sửa ở M1 bằng cách gộp nút khi dựng mạng (đổi hợp đồng `network.json`).
2. **Nút 1 pha** (2 nút thật chỉ có pha A): bộ điều khiển một nhóm luôn xanh. M4 cần quyết có cần pha riêng cho người đi bộ không.
3. **Nút không đèn không có luật nhường đường:** xe qua nút khi cạnh sau còn chỗ, không xét xung đột hướng cắt. Ảnh hưởng: nút không đèn thông qua cao hơn thực tế. Đề xuất M4/M5 thêm luật nhường (ưu tiên cấp đường).
4. **Mô hình xe máy:** "hàng đợi mật độ cao" = mỗi làn có 2 nửa làn cho xe máy (dài 1,9 m, s0 0,8 m); "khe chen" = đổi nửa làn/làn kề khi trống hơn ≥ 2 m, nghỉ 2 s giữa hai lần. Xe máy không chen giữa hai ô tô cùng làn (ô tô chiếm cả làn). Ô tô/buýt chọn làn lúc vào cạnh, không đổi làn giữa cạnh; mọi làn của cạnh đi được mọi hướng rẽ (M1 chưa có làn theo hướng).
5. **Tham số IDM và tỉ lệ:** giá trị ở `params.ts` là giả định hợp lý, chưa hiệu chỉnh. Lưu lượng bão hoà 1.800 PCU/giờ/làn (khớp ref-m5: 0,5 PCU/s/làn). Vàng 3 s + đỏ toàn phần 1 s = 4 s mất mát mỗi pha (khớp `t_clear = 4 s` của ref-m5).
6. **Chu kỳ Webster tối đa 120 s** trong khi ref-m5 đề xuất chu kỳ điều khiển gating `T_c = 60 s ≥ chu kỳ đèn cửa ngõ`. Dữ liệu thật hiện cho chu kỳ 30–54 s nên chưa vướng, nhưng M5 phải kiểm hoặc hạ trần.
7. **Độ lệch pha (offset) = 0** cho mọi bộ điều khiển; làn sóng xanh để M4.
8. **Mỗi bước xe qua tối đa một nút:** cạnh ngắn hơn quãng vượt (≤ v·dt ≈ 8 m ở 60 km/h) làm xe mất một phần quãng đường. Mạng thật có 45 cạnh < 5 m nên tốc độ qua ngã tư đường đôi bị giảm nhẹ. Phương án khác: cho đi tiếp nhiều cạnh trong một bước (phức tạp hơn, cần kiểm lại bất biến).
9. **"Không xuyên nhau" kiểm trong từng làn.** Xe dài còn thò đuôi về cạnh trước được tính qua `space` âm cho xe phía sau cùng hướng, nhưng hai xe ở hai cạnh khác nhau gần cùng một nút (khác hướng) không được kiểm chồng hình học.
10. **Đường đi M2 là tĩnh:** Dijkstra theo thời gian chạy tự do + phạt rẽ 0/2/5/30 s (cùng bảng của ref-m3), chọn ngẫu nhiên đều trong các cửa ra của cửa đích. M3 thay bằng A* + BPR + dự báo. Ref-m3 yêu cầu luồng RNG định tuyến tách khỏi RNG sinh xe: `SimState.rng` hiện chỉ là luồng sinh xe; M3 thêm trường mới, không dùng chung.
11. **Số OD là giả định**, ghi trong trường `source` của từng tệp; tổng 9.900 / 6.100 / 5.000 xe/giờ. Ba kịch bản cho chu kỳ Webster phần lớn ở mức sàn 30 s (lưu lượng mỗi làn thấp so với 1.800 PCU/giờ), nghĩa là chưa thực sự kẹt; M4 cần kịch bản đủ tải để so đèn thông minh với Webster. Có thể cần tăng OD hoặc hạ lưu lượng bão hoà sau khi chạy benchmark M4.
12. **Kịch bản thử tải `thu-tai-3000`:** không phải kịch bản spec; là OD sáng cao điểm × 2 và nạp sẵn 3.600 xe, có trong Worker để đo tiêu chí "3.000 xe ở 10×". Có xuất hiện trong danh sách chọn của UI; nếu không muốn, ẩn sau `?debug` ở M6.
13. **Hash golden phụ thuộc `network.json`.** Dựng lại mạng thì hash Hồ Gươm đổi; cập nhật snapshot phải kèm lý do. Hash lưới tổng hợp chỉ đổi khi mã sim đổi. Tính xác định dựa vào V8 dùng fdlibm cho `Math.sin/cos/log` (giống nhau giữa nền tảng); chưa kiểm trên CI Linux — lần CI đầu sẽ cho biết.
14. **Ngưỡng benchmark:** Node ≥ 20×, Worker `capacityX ≥ 10` và `achievedX ≥ 9,5` (đo trong 3 s, có thể chập chờn trên CI chậm). Nếu CI chập chờn: tách sim-perf ra job CI riêng thay vì hạ ngưỡng.
15. **Ảnh chụp toạ độ mét cục bộ (Float32) quanh góc Tây Nam bbox** thay vì lon/lat, để không mất độ chính xác Float32; web đổi qua phép chiếu affine dựng từ 3 điểm `map.project` (vùng ~1,5 km nên sai số không đáng kể). Bản đồ đang không xoay/nghiêng; nếu sau này cho nghiêng (pitch) thì phép affine không còn đúng.
16. **Cửa kiểm thử `?debug`** có trong bản build thật (không lộ dữ liệu, chỉ gửi lệnh như UI). M6 quyết có giữ không.
17. **`step` khi đang chạy** tự tạm dừng rồi chạy (spec mục 5.6 nói "tạm dừng rồi step"); không trả lỗi.

## Tự soát theo spec

| Yêu cầu (spec) | Ở đâu |
|---|---|
| Engine dt = 0,5 s, RNG theo seed (3.1) | Task 2, 8 |
| Sinh xe theo OD, 75/22/3, PCU (4) | Task 6, 7 |
| IDM ô tô/buýt; xe máy hàng đợi mật độ cao + khe chen (4) | Task 4, 8 |
| Kịch bản OD có ghi nguồn ước lượng, 3 kịch bản, phố đi bộ (4) | Task 6 |
| Đèn cố định Webster C₀ = (1,5L + 5)/(1 − Y), khớp ví dụ tính tay (5.2, 10) | Task 5, 9 |
| Hợp đồng lệnh/sự kiện trong `packages/shared`, ack/error có mã, không bỏ im lặng (2, 3.3, 11) | Task 1, 10, 11, 12 |
| `sim.worker`, ảnh chụp 10 Hz Float32Array transferable (3.3) | Task 10, 12 |
| Lớp vẽ nội suy 60 FPS trên MapLibre, store Zustand (3.3) | Task 11, 12 |
| Bảo toàn số xe; xe không xuyên nhau; hash cố định sau 3.600 bước cùng seed (9, 10) | Task 7, 8, 9 |
| 3.000 xe ≥ 10× thời gian thật, benchmark tự động có ngưỡng, bản rút gọn trong `pnpm check` (9, 10) | Task 9 (Node), Task 12 (Worker) |
| Worker chết → thông báo + "Chạy lại từ seed" (11) | Task 11 (`crash`), Task 12 (`useSim.restart`, `sim-crash`) |
| `sim` không import DOM/React/mạng (3.1) | Task 2 (luật ESLint) |
| e2e Playwright headless, ảnh vào `docs/screens/` | Task 12 |
| Giao diện tiếng Việt, số vi-VN (6) | Task 12 |
