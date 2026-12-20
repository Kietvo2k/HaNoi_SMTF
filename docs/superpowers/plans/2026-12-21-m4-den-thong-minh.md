# M4 Đèn thông minh, So sánh, benchmark — Kế hoạch thực hiện

> **Cho agent thực hiện:** BẮT BUỘC dùng skill `superpowers:subagent-driven-development` (khuyên dùng) hoặc `superpowers:executing-plans` để làm từng task. Các bước dùng checkbox (`- [ ]`) để theo dõi.

**Mục tiêu:** hoàn thiện phần đèn tín hiệu của Trung tâm mô phỏng theo spec mục 5.2: đèn cảm ứng (khe 3 s, trần 60 s), max-pressure (áp lực Σ(hàng chờ vào − hàng chờ ra) theo chuyển động pha, xanh tối thiểu 7 s, không hướng nào chờ quá 90 s), làn sóng xanh dọc trục Đinh Tiên Hoàng – Tràng Tiền áp cho cố định và cảm ứng, điều khiển tay ghi đè pha có thời hạn; gói CLI `apps/bench` (mỗi chế độ 10 seed × 3 kịch bản, KPI trung bình kèm KTC 95% t-Student, bản rút gọn trong `pnpm check`); giao diện hiển thị vòng pha, áp lực khi hover, biểu đồ thời gian – quãng đường làn sóng xanh và chế độ So sánh (chia đôi bản đồ, hai Worker cùng seed, KPI cạnh nhau kèm chênh lệch %).

**Kiến trúc:**
- `packages/sim/src/signals`: thêm `green-wave.ts` (offset theo vận tốc mục tiêu trên trục cố định), `signal-params.ts` (hằng số điều khiển), `detect.ts` (quét xe một lần mỗi bước: hàng chờ vào/ra, vùng phát hiện trước vạch), `pressure.ts` (áp lực nhóm pha + luật chọn pha max-pressure thuần, test được), `runtime.ts` (máy trạng thái 3 chế độ `fixed`/`actuated`/`max-pressure` + điều khiển tay + ảnh chụp `SignalView`). `system.ts` áp offset làn sóng xanh vào kế hoạch cố định Webster đã có.
- `packages/sim/src/metrics/kpi.ts`: KPI mỗi xe (chờ, hàng đợi dài nhất, PCU/phút, xe né kẹt = 0 khi chưa có M3); cộng dồn qua `store.wait`, `SimState.waitTimeSum/arrivedPcu/maxQueue`, `kpiOf`.
- Chỗ nối vào `engine/sim.ts` rất mỏng: `createSignalRuntime` + `runtime.update(state)` thay `updateMoveState`, thêm `SimOptions.signalMode`, các phương thức `setSignalMode`/`setPhase`/`signalView`, `updateKpi`. `sim-host.ts` chỉ thêm nhánh `setSignalMode`/`setPhase` và gửi thêm sự kiện `signals` + `stats.kpi`.
- `apps/bench` là gói độc lập TS thuần (không phụ thuộc DOM): `stats.ts` (t-Student), `harness.ts` (chạy một lần), `report.ts` (tổng hợp + KPI + điều kiện thắng), `run.ts` (điều phối), `cli.ts` (in bảng, `--check` rút gọn).
- Web: `SignalLayer` vẽ vòng pha HTML/SVG trên bản đồ theo `map.project`, hover hiện tooltip áp lực từng pha, bấm chọn bộ điều khiển; `SignalPanel` đặt chế độ đèn, ép pha tay, bảng áp lực/chờ; `GreenWaveChart` vẽ biểu đồ thời gian – quãng đường; `CompareView` + `useCompareWorkers` tạo hai Worker độc lập cùng kịch bản/seed, hai bản đồ cạnh nhau, bảng KPI cạnh nhau kèm chênh lệch %.

**Công nghệ:** TypeScript ~6.0.3, Vitest ^5, fast-check 5 (`import * as fc from 'fast-check'`), Node 24 chạy `.ts` trực tiếp, React 19, MapLibre GL ^5.24, Zustand ^5, Playwright ^1.66. Không thêm dependency ngoài (bảng t-Student viết tay).

**Điều kiện:** M2 đã gộp (`main` có `packages/sim` với `createSim`, `SignalSystem`, `sim-host`, web `useSim`/`sim.worker`, e2e 8 bài). M4 dựa trên mã thật của M2, không sửa `packages/network`. Spec: `docs/superpowers/specs/2026-12-20-hanoi-smtf-design.md` mục 3.3, 5.2, 5.6, 6, 9 (M4), 10, 11.

**Đã kiểm trước bằng nguyên mẫu:** toàn bộ mã và test trong kế hoạch này đã chạy thật trong worktree `D:/FilelaptrinhD/SMTF_REFACTOR-wt/m4-proto` (nhánh `gd1/m4-proto`, không gộp): `pnpm check` xanh — 32 tệp test Vitest / 259 test PASS, tự kiểm kiểu và ESLint sạch, build web thành công, 10 e2e Playwright headless PASS (gồm 2 bài M4), benchmark rút gọn trong `pnpm check` 17,3–18,6 s, ảnh chụp `docs/screens/m4-den-thong-minh.png`, `docs/screens/m4-so-sanh.png`. Số đo benchmark đầy đủ (10 seed × 1800 s × 3 chế độ × 3 kịch bản, 42–45 s): max-pressure thắng Webster (fixed) về thời gian chờ ở cả 3 kịch bản với KTC 95% không chồng nhau — chi tiết ở mục "Số liệu benchmark thật". Lệch khỏi mã trong kế hoạch phải ghi vào mục "Lệch kế hoạch" của báo cáo.

## Ràng buộc chung

- Mọi ràng buộc M0/M1/M2 vẫn giữ: TypeScript `~6.0.3`; tệp mã dưới 300 dòng (ESLint `max-lines`); import tương đối ghi đuôi `.ts`/`.tsx`; không `enum`/`namespace`; TS strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`; chữ hiển thị và thông báo lỗi tiếng Việt có dấu; UTF-8, LF; chỉ commit khi `pnpm check` xanh (các task giữa chạy bộ kiểm nêu trong task, task cuối chạy đủ `pnpm check`).
- `packages/sim/src` (trừ `*.test.ts`) không import `node:*`, React, MapLibre, Zustand; không dùng DOM/mạng/đồng hồ hệ thống/`Math.random`; luật ESLint M2 vẫn áp.
- fast-check 5: `import * as fc from 'fast-check'`. Playwright chỉ headless; ảnh chụp chỉ ghi khi có biến môi trường `M4_SCREENSHOT=1` vào `docs/screens/m4-*.png`.
- **Không chỉnh benchmark/ngưỡng để thắng.** OD của 3 kịch bản giữ nguyên (không cần tăng tải: max-pressure đã thắng ở OD hiện tại). Số liệu benchmark trong kế hoạch là số thật của nguyên mẫu; nếu mã thay đổi làm số khác, ghi số thật mới và giải thích trong báo cáo.
- **Song song với M3 (dò đường):** M3 cũng chạm `sim.ts`, `sim-protocol.ts`, `state.ts`, `store.ts`, `SimControls.tsx`. M4 giữ thay đổi ở các tệp đó nhỏ và tách riêng; **M4 không sửa `SimControls.tsx`** (điều khiển đèn nằm ở `SignalPanel.tsx` mới). Ghi chú gộp chi tiết ở mục "Ghi chú song song M3" cuối kế hoạch.
- Commit message tiếng Việt, dòng cuối `Co-Authored-By: Claude Code <noreply@anthropic.com>`.

## Cấu trúc tệp

| Tệp | Trách nhiệm | Task |
|---|---|---|
| `packages/sim/src/signals/green-wave.ts` | Chọn bộ điều khiển trên trục Đinh Tiên Hoàng – Tràng Tiền, tính offset theo vận tốc mục tiêu | 1 |
| `packages/sim/src/signals/system.ts` | Áp offset làn sóng xanh vào kế hoạch cố định; `SignalSystem.axis` | 1 |
| `packages/sim/src/engine/sim.test.ts` | Cập nhật hash golden Hồ Gươm kèm lý do (offset khác 0) | 1 |
| `packages/shared/src/sim-protocol.ts`, `index.ts` | `SimKpi`, `SignalView` (nhóm pha, bộ điều khiển, trục làn sóng), sự kiện `signals`, `SimStats.kpi?` | 2 |
| `packages/sim/src/metrics/kpi.ts` | `updateKpi`, `kpiOf`, `WAIT_SPEED_MPS`, `PCU_BY_CLASS`, `SimKpi` | 2 |
| `packages/sim/src/vehicles/store.ts`, `engine/spawner.ts`, `engine/state.ts`, `engine/lane-pass.ts` | Trường `wait` mỗi xe; bộ đếm KPI trong `SimState`; cộng chờ/PCU khi xe đến | 2 |
| `packages/sim/src/signals/signal-params.ts` | Hằng số điều khiển (7 s, 3 s, 60 s, 90 s, làm mượt áp lực 0,1, vùng phát hiện 40 m) | 2 |
| `packages/sim/src/signals/detect.ts` | Quét xe một lần/bước: hàng chờ vào (xe trên cạnh vào sắp qua chuyển động), hàng chờ ra (xe dừng/chờ trên cạnh ra), phát hiện gần vạch | 2 |
| `packages/sim/src/signals/pressure.ts` | `groupPressure`, `choosePressureGroup` (thuần, có test thuộc tính) | 2 |
| `packages/sim/src/signals/runtime.ts` | Máy trạng thái `fixed`/`actuated`/`max-pressure`, điều khiển tay có hạn, `view`, `maxGroupWaitS` | 2 |
| `packages/sim/src/engine/sim.ts`, `packages/sim/src/index.ts` | Nối runtime + KPI vào `createSim`; xuất các module mới | 2 |
| `apps/web/src/sim/sim-state.ts` | Thêm `signals: SignalView | null` và nhánh `signals` trong reducer | 2 |
| `packages/sim/src/host/sim-host.ts` | Nhận `setSignalMode`/`setPhase` (ack/error), gửi `stats.kpi` + sự kiện `signals` | 3 |
| `packages/sim/src/host/sim-host.test.ts`, `apps/web/e2e/sim-contract.spec.ts` | Test host M4; cập nhật kỳ vọng hợp đồng e2e | 3 |
| `apps/bench/package.json`, `tsconfig.json`, `src/{stats,harness,report,run,index}.ts` | Gói benchmark: t-Student, chạy một lần, tổng hợp KPI, điều kiện thắng | 4 |
| `apps/bench/src/cli.ts`, `package.json`, `vitest.config.ts`, `pnpm-lock.yaml` | CLI `--check`/đầy đủ, script `bench`, `bench:check`, đưa vào `pnpm check` | 4–5 |
| `apps/web/src/sim/store.ts` | `createSimStore()` dùng chung cho màn chính và So sánh | 6 |
| `apps/web/src/sim/green-wave-chart.ts`, `compare/compare-kpi.ts` | Hàm thuần: dải xanh thời gian, cửa sổ biểu đồ; chênh lệch % | 6 |
| `apps/web/src/sim/SignalLayer.tsx`, `GreenWaveChart.tsx`, `SignalPanel.tsx` | Vòng pha + tooltip áp lực; biểu đồ thời gian–quãng đường; bảng chế độ + ép pha tay | 7 |
| `apps/web/src/compare/compare-sim.ts`, `CompareView.tsx` | Hai Worker cùng seed, chia đôi bản đồ, KPI cạnh nhau + chênh lệch % | 7 |
| `apps/web/src/App.tsx`, `styles.css` | Nút So sánh, lớp vòng pha, bảng đèn, CSS | 7 |
| `apps/web/e2e/m4-signals.spec.ts`, `m4-compare.spec.ts` | E2E M4, ảnh chụp khi `M4_SCREENSHOT=1` | 7 |

## Điều phối: phụ thuộc và chạy song song

```
T1 (làn sóng xanh)
 │
 ▼
T2 (shared + KPI + runtime + createSim)
 ├──────────────┬──────────────────┐
 ▼              ▼                  ▼
T3 (sim host)  T4 (bench core)    T6 (web nền)
                │                  │
                ▼                  ▼
               T5 (bench CLI)     T7 (web đèn + So sánh + e2e + tài liệu)
```

| Task | Phụ thuộc (phải gộp trước) | Chạy song song được với | Tệp dùng chung cần lưu ý |
|---|---|---|---|
| 1 Làn sóng xanh | M2 | — | `signals/system.ts`, `engine/sim.test.ts` (chỉ task 1 sửa) |
| 2 Shared + KPI + runtime | 1 | — | `sim-protocol.ts`, `state.ts`, `sim.ts`, `sim-state.ts` (M3 cũng chạm — xem ghi chú cuối) |
| 3 Sim host + e2e hợp đồng | 2 | 4, 6 | `sim-host.ts`, `sim-host.test.ts`, `e2e/sim-contract.spec.ts` |
| 4 Bench core | 2 | 3, 6 | `apps/bench/**` (trừ `cli.ts`), `vitest.config.ts`, `pnpm-lock.yaml` |
| 5 Bench CLI + `pnpm check` | 4 | 3, 6 | `apps/bench/src/cli.ts`, `package.json` (gốc) |
| 6 Web nền | 2 | 3, 4, 5 | `apps/web/src/sim/store.ts` (chỉ task 6 sửa), helper mới |
| 7 Web đèn + So sánh + e2e + tài liệu | 3, 5, 6 | — | `App.tsx`, `styles.css`, `e2e/m4-*.spec.ts`, `PLAN.md`, `docs/decisions.md` |

- Đường găng: T1 → T2 → T6 → T7 (4 task nối tiếp); T3, T4 → T5 chạy kèm bên cạnh. T7 nặng nhất (≈ 90 phút), nên giao cho Opus/Sonnet nếu còn quota.
- Không hai task song song nào sửa chung tệp. `pnpm-lock.yaml` chỉ đổi ở T4 (thêm importer `apps/bench`), T1–T3 không đụng.
- T1 chạy trước T2 vì `runtime.test.ts` kiểm đèn cảm ứng khởi đầu theo offset làn sóng xanh và `green-wave.test.ts` dùng `buildSignalSystem` với `axis`.

---

### Task 1: Làn sóng xanh dọc trục Đinh Tiên Hoàng – Tràng Tiền

**Tệp:**
- Tạo: `packages/sim/src/signals/green-wave.ts`
- Sửa: `packages/sim/src/signals/system.ts`, `packages/sim/src/engine/sim.test.ts`
- Test: `packages/sim/src/signals/green-wave.test.ts`

**Giao diện:**
- Dùng: `SignalController`, `FixedPlan`, `groupStateAt` (`fixed-plan.ts`); `bearingDeg`, `haversineM`, `NetworkData` (`@smtf/shared`); `axisOf`, `axisDiff` (`cluster.ts`).
- Tạo ra:
  - `GREEN_WAVE_STREETS = ['Phố Đinh Tiên Hoàng', 'Phố Tràng Tiền']`, `GREEN_WAVE_TARGET_KMH = 30`
  - `interface GreenWaveEntry { controllerId; distanceM; axisGroup; offsetS }`, `interface GreenWaveAxis { targetSpeedMs; controllers }`
  - `computeGreenWave(net, controllers, plans, targetKmh?)`: chọn bộ điều khiển có cạnh tên trên hai phố trục, xếp theo quãng đường (bắt đầu từ nút gắn nhiều nhất với phố đầu), chọn nhóm pha dọc trục theo hướng trục, tính `offsetS = (startLocal(axisGroup) − distanceM / v) mod cycleS` cho từng bộ điều khiển (đơn nhóm hoặc trục < 2 bộ thì offset 0); vận tốc ≤ 0 ném lỗi.
  - `applyGreenWave(plans, axis)`: ghi `offsetS` vào kế hoạch cố định.
  - `SignalSystem.axis: GreenWaveAxis`; `buildSignalSystem` tính và áp làn sóng xanh sau khi có `plans`.
- Dữ liệu thật: trục có 2 bộ điều khiển `c:n75617751` (0 m, nhóm 0) và `c:n75618029` (207,69 m, nhóm 1); vận tốc mục tiêu 30 km/h → 8,333 m/s → thời gian đi 24,92 s. `sim.test.ts` phải cập nhật 3 hash golden Hồ Gươm vì offset của `c:n75618029` khác 0 (grid tổng hợp không có trục nên hash `ac129bfc` giữ nguyên).

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/signals/green-wave.test.ts`:

```ts
import { loadNetwork } from '@smtf/network';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import truaJson from '../../../../data/hoan-kiem/scenarios/trua.json' with { type: 'json' };
import { compileDemand } from '../demand/demand.ts';
import { parseScenario } from '../demand/scenario.ts';
import { compileNetwork } from '../engine/network.ts';
import { LIGHT_GREEN } from '../engine/params.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { clusterSignals } from './cluster.ts';
import { criticalRatios, groupStateAt, makeFixedPlan } from './fixed-plan.ts';
import {
  applyGreenWave, computeGreenWave, GREEN_WAVE_STREETS, GREEN_WAVE_TARGET_KMH,
} from './green-wave.ts';
import { buildSignalSystem } from './system.ts';
import { websterTiming } from './webster.ts';

const net = loadNetwork(networkJson as unknown);

describe('trục làn sóng xanh Đinh Tiên Hoàng – Tràng Tiền', () => {
  const ctrls = clusterSignals(net);
  const sang = parseScenario(sangJson);
  const sn = compileNetwork(net);
  const demand = compileDemand(sn, sang);
  const plans = ctrls.map((c) => makeFixedPlan(c.id, websterTiming(criticalRatios(c, net, demand.movementFlowPcuh))));

  it('chọn đúng hai bộ điều khiển trên hai phố trục, theo thứ tự và có khoảng cách thật', () => {
    const axis = computeGreenWave(net, ctrls, plans);
    expect(GREEN_WAVE_STREETS).toEqual(['Phố Đinh Tiên Hoàng', 'Phố Tràng Tiền']);
    expect(axis.controllers.map((e) => e.controllerId)).toEqual(['c:n75617751', 'c:n75618029']);
    expect(axis.controllers[0]!.distanceM).toBe(0);
    expect(axis.controllers[1]!.distanceM).toBeCloseTo(207.69, 1);
    expect(axis.controllers.map((e) => e.axisGroup)).toEqual([0, 1]);
    expect(axis.targetSpeedMs).toBeCloseTo(GREEN_WAVE_TARGET_KMH / 3.6, 12);
  });

  it('áp offset: xe đi với vận tốc mục tiêu tới mỗi nút đúng lúc đèn trục bắt đầu xanh', () => {
    const axis = computeGreenWave(net, ctrls, plans);
    const tuned = plans.map((p) => ({ ...p }));
    applyGreenWave(tuned, axis);
    for (const e of axis.controllers) {
      const plan = tuned[ctrls.findIndex((c) => c.id === e.controllerId)]!;
      expect(plan.offsetS).toBeGreaterThanOrEqual(0);
      expect(plan.offsetS).toBeLessThan(plan.cycleS);
      const arriveT = e.distanceM / axis.targetSpeedMs;
      expect(groupStateAt(plan, e.axisGroup, arriveT), `${e.controllerId} lúc ${arriveT.toFixed(2)} s`).toBe(LIGHT_GREEN);
      expect(groupStateAt(plan, e.axisGroup, arriveT + 0.5)).toBe(LIGHT_GREEN);
    }
  });

  it('vận tốc mục tiêu khác cho offset khác, vẫn đúng lúc xanh; vận tốc ≤ 0 bị từ chối', () => {
    const slow = computeGreenWave(net, ctrls, plans, 20);
    const fast = computeGreenWave(net, ctrls, plans, 40);
    const pSlow = plans.map((p) => ({ ...p }));
    applyGreenWave(pSlow, slow);
    for (const e of slow.controllers) {
      const plan = pSlow[ctrls.findIndex((c) => c.id === e.controllerId)]!;
      expect(groupStateAt(plan, e.axisGroup, e.distanceM / slow.targetSpeedMs)).toBe(LIGHT_GREEN);
    }
    expect(slow.controllers[1]!.offsetS).not.toBeCloseTo(fast.controllers[1]!.offsetS, 3);
    expect(() => computeGreenWave(net, ctrls, plans, 0)).toThrow('vận tốc mục tiêu');
  });

  it('buildSignalSystem áp làn sóng xanh cho kế hoạch cố định mọi kịch bản; lưới tổng hợp không có trục thì offset 0', () => {
    for (const json of [sangJson, truaJson]) {
      const sc = parseScenario(json);
      const sim = buildSignalSystem(sn, compileDemand(sn, sc).movementFlowPcuh);
      const axis = sim.axis!;
      expect(axis.controllers.map((e) => e.controllerId)).toEqual(['c:n75617751', 'c:n75618029']);
      for (const e of axis.controllers) {
        const plan = sim.plans[sim.controllers.findIndex((c) => c.id === e.controllerId)]!;
        expect(plan.offsetS).toBeCloseTo(e.offsetS, 12);
        expect(groupStateAt(plan, e.axisGroup, e.distanceM / axis.targetSpeedMs)).toBe(LIGHT_GREEN);
      }
    }
    const snGrid = compileNetwork(makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true }));
    const sysGrid = buildSignalSystem(snGrid, new Map());
    expect(sysGrid.axis!.controllers).toEqual([]);
    expect(sysGrid.plans.every((p) => p.offsetS === 0)).toBe(true);
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/signals/green-wave.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./green-wave.ts`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/signals/green-wave.ts`:

```ts
import { bearingDeg, haversineM, type NetworkData } from '@smtf/shared';
import { axisDiff, axisOf, type SignalController } from './cluster.ts';
import type { FixedPlan } from './fixed-plan.ts';

// Làn sóng xanh (spec mục 5.2): chọn các bộ điều khiển đèn nằm trên trục Đinh Tiên Hoàng – Tràng Tiền,
// xếp theo thứ tự dọc trục và đặt độ lệch pha (offset) sao cho đoàn xe chạy với vận tốc mục tiêu
// tới mỗi nút đúng lúc nhóm pha dọc trục bắt đầu xanh. Áp dụng cho chế độ cố định và cảm ứng.
export const GREEN_WAVE_STREETS: readonly string[] = Object.freeze(['Phố Đinh Tiên Hoàng', 'Phố Tràng Tiền']);
export const GREEN_WAVE_TARGET_KMH = 30;

export interface GreenWaveEntry {
  controllerId: string;
  distanceM: number; // quãng đường dọc trục tính từ bộ điều khiển đầu
  axisGroup: number; // nhóm pha phục vụ hướng dọc trục
  offsetS: number;   // offset đưa vào FixedPlan (đơn vị giây, trong [0, cycleS))
}

export interface GreenWaveAxis {
  targetSpeedMs: number;
  controllers: GreenWaveEntry[];
}

const arrivalBearingOf = (net: NetworkData, edgeId: string): number => {
  const e = net.edges.find((x) => x.id === edgeId);
  if (!e) throw new Error(`Làn sóng xanh: không có cạnh ${edgeId}`);
  return bearingDeg(e.coords[e.coords.length - 2]!, e.coords[e.coords.length - 1]!);
};

// Trục hướng vào (0–180°) của một nhóm pha.
function groupAxis(net: NetworkData, ctrl: SignalController, group: number): number {
  const phaseById = new Map(net.phases.map((p) => [p.id, p]));
  const moveById = new Map(net.movements.map((m) => [m.id, m]));
  const bearings: number[] = [];
  for (const pid of ctrl.groups[group]!) {
    const phase = phaseById.get(pid);
    if (!phase) throw new Error(`Làn sóng xanh: bộ điều khiển ${ctrl.id} nhắc pha không có ${pid}`);
    for (const mid of phase.movements) {
      const m = moveById.get(mid);
      if (!m) throw new Error(`Làn sóng xanh: pha ${pid} nhắc chuyển động không có ${mid}`);
      bearings.push(arrivalBearingOf(net, m.fromEdge));
    }
  }
  return bearings.length > 0 ? axisOf(bearings) : 0;
}

function centerOf(net: NetworkData, ctrl: SignalController): [number, number] {
  const byId = new Map(net.nodes.map((n) => [n.id, n]));
  let lon = 0;
  let lat = 0;
  for (const id of ctrl.nodes) {
    const n = byId.get(id);
    if (!n) throw new Error(`Làn sóng xanh: bộ điều khiển ${ctrl.id} nhắc nút không có ${id}`);
    lon += n.lon;
    lat += n.lat;
  }
  return [lon / ctrl.nodes.length, lat / ctrl.nodes.length];
}

const norm = (s: string): string => s.normalize('NFC');
const mod = (x: number, m: number): number => ((x % m) + m) % m;

function touchesStreet(net: NetworkData, ctrl: SignalController, streets: ReadonlySet<string>): boolean {
  const nodes = new Set(ctrl.nodes);
  return net.edges.some((e) => streets.has(norm(e.name)) && (nodes.has(e.from) || nodes.has(e.to)));
}

// Thứ tự dọc trục: bắt đầu ở bộ điều khiển gắn nhiều nhất với phố đầu danh sách (Đinh Tiên Hoàng),
// rồi lần lượt chọn bộ điều khiển chưa thăm gần nhất.
function orderAlongAxis(net: NetworkData, picked: SignalController[]): { ctrl: SignalController; pos: [number, number] }[] {
  if (picked.length === 0) return [];
  const centers = picked.map((c) => ({ ctrl: c, pos: centerOf(net, c) }));
  const startStreet = norm(GREEN_WAVE_STREETS[0]!);
  const score = (ctrl: SignalController): number => {
    const nodes = new Set(ctrl.nodes);
    return net.edges.filter((e) => norm(e.name) === startStreet && (nodes.has(e.from) || nodes.has(e.to))).length;
  };
  const remaining = [...centers];
  let startIdx = 0;
  remaining.forEach((x, i) => {
    if (score(x.ctrl) > score(remaining[startIdx]!.ctrl)) startIdx = i;
  });
  const ordered = [remaining.splice(startIdx, 1)[0]!];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1]!.pos;
    let best = 0;
    remaining.forEach((x, i) => {
      if (haversineM(last, x.pos) < haversineM(last, remaining[best]!.pos)) best = i;
    });
    ordered.push(remaining.splice(best, 1)[0]!);
  }
  return ordered;
}

/** Tính trục làn sóng xanh và offset cho từng bộ điều khiển; không sửa `plans`. */
export function computeGreenWave(
  net: NetworkData, controllers: readonly SignalController[], plans: readonly FixedPlan[], targetKmh = GREEN_WAVE_TARGET_KMH,
): GreenWaveAxis {
  if (!(targetKmh > 0)) throw new Error(`Làn sóng xanh: vận tốc mục tiêu phải > 0, nhận ${targetKmh}`);
  const targetSpeedMs = targetKmh / 3.6;
  const streets = new Set(GREEN_WAVE_STREETS.map(norm));
  const picked = controllers.filter((c) => touchesStreet(net, c, streets));
  const ordered = orderAlongAxis(net, picked);
  if (ordered.length === 0) return { targetSpeedMs, controllers: [] };

  let distanceM = 0;
  const entries: GreenWaveEntry[] = ordered.map((x, i) => {
    if (i > 0) distanceM += haversineM(ordered[i - 1]!.pos, x.pos);
    const ci = controllers.findIndex((c) => c.id === x.ctrl.id);
    const plan = plans[ci];
    if (!plan) throw new Error(`Làn sóng xanh: thiếu kế hoạch cho bộ điều khiển ${x.ctrl.id}`);
    const bearing = ordered.length < 2
      ? 0
      : i + 1 < ordered.length ? bearingDeg(x.pos, ordered[i + 1]!.pos) : bearingDeg(ordered[i - 1]!.pos, x.pos);
    const heading = axisOf([bearing]);
    let axisGroup = 0;
    if (x.ctrl.groups.length > 1 && ordered.length > 1) {
      let best = Infinity;
      x.ctrl.groups.forEach((_, g) => {
        const d = axisDiff(groupAxis(net, x.ctrl, g), heading);
        if (d < best) {
          best = d;
          axisGroup = g;
        }
      });
    }
    let startLocal = 0;
    for (let g = 0; g < axisGroup; g++) startLocal += plan.greensS[g]! + plan.yellowS + plan.allRedS;
    const offsetS = ordered.length < 2 || plan.cycleS <= 0
      ? 0
      : mod(startLocal - distanceM / targetSpeedMs, plan.cycleS);
    return { controllerId: x.ctrl.id, distanceM, axisGroup, offsetS };
  });
  return { targetSpeedMs, controllers: entries };
}

/** Ghi offset của trục làn sóng xanh vào các kế hoạch cố định (cùng thứ tự với `controllers`). */
export function applyGreenWave(plans: FixedPlan[], axis: GreenWaveAxis): void {
  for (const e of axis.controllers) {
    const plan = plans.find((p) => p.controllerId === e.controllerId);
    if (plan) plan.offsetS = e.offsetS;
  }
}
```

`packages/sim/src/signals/system.ts` (thay toàn bộ):

```ts
import type { SimNetwork } from '../engine/network.ts';
import { LIGHT_GREEN } from '../engine/params.ts';
import { clusterSignals, type SignalController } from './cluster.ts';
import { criticalRatios, groupStateAt, makeFixedPlan, type FixedPlan } from './fixed-plan.ts';
import { applyGreenWave, computeGreenWave, type GreenWaveAxis } from './green-wave.ts';
import { websterTiming, type WebsterTiming } from './webster.ts';

// Hệ đèn của cả mạng ở chế độ cố định Webster: mỗi bộ điều khiển một kế hoạch tính từ lưu lượng OD của kịch bản.
// M4 thêm trục làn sóng xanh (offset) áp cho kế hoạch cố định; runtime cảm ứng/max-pressure ở signals/runtime.ts.
export interface SignalSystem {
  controllers: SignalController[];
  timings: WebsterTiming[];
  plans: FixedPlan[];
  axis: GreenWaveAxis;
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
  const axis = computeGreenWave(sn.source, controllers, plans);
  applyGreenWave(plans, axis);
  return { controllers, timings, plans, axis, moveCtrl, moveGroup, moveState: new Uint8Array(M).fill(LIGHT_GREEN) };
}

export function updateMoveState(sys: SignalSystem, timeS: number): void {
  for (let m = 0; m < sys.moveState.length; m++) {
    const c = sys.moveCtrl[m]!;
    sys.moveState[m] = c < 0 ? LIGHT_GREEN : groupStateAt(sys.plans[c]!, sys.moveGroup[m]!, timeS);
  }
}
```

`packages/sim/src/engine/sim.test.ts` (thay toàn bộ; chỉ đổi 3 giá trị `HK_HASH` và chú thích lý do):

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
    runChecked(sim, 3600, 1);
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
    // Hash golden ghim cứng: lệch phải là thay đổi hành vi có chủ ý, kèm lý do trong báo cáo.
    expect(a).toBe('ac129bfc');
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
  // Hash golden Hồ Gươm phụ thuộc data/hoan-kiem/network.json (git blob bb1bbc8715827ebad89cab4031be0c77a70a3291).
  // Dựng lại mạng thì phải cập nhật hash kèm lý do.
  // M4: đổi hash vì áp làn sóng xanh (offset khác 0 tại c:n75618029) cho chế độ cố định (spec mục 5.2).
  const HK_HASH: Record<string, string> = { 'sang-cao-diem': '18d7dc23', trua: 'd8cb4d2e', 'toi-cuoi-tuan': '42ef9afc' };

  it.each(files)('%s: 3.600 bước giữ bất biến; chạy lại cùng seed ra cùng hash', (_name, json) => {
    const scenario = parseScenario(json);
    const a = createSim({ network: hk, scenario, seed: 42 });
    runChecked(a, 3600, 1);
    const c = a.counters();
    expect(c.arrived).toBeGreaterThan(1000);
    expect(c.arrived).toBeGreaterThanOrEqual(0.6 * c.spawned);
    expect(c.pending).toBeLessThan(100);
    const b = createSim({ network: hk, scenario, seed: 42 });
    b.step(3600);
    expect(b.hash()).toBe(a.hash());
    expect(a.hash()).toBe(HK_HASH[_name]!);
  });

  it('mọi chuyển động ở nút có đèn trên Hồ Gươm đều có nhóm pha', () => {
    const sim = createSim({ network: hk, scenario: parseScenario(sangJson), seed: 1 });
    const signalNodes = new Set(hk.nodes.filter((n) => n.signal).map((n) => n.id));
    const atSignal = hk.movements.filter((m) => signalNodes.has(m.node));
    expect(atSignal).toHaveLength(173);
    for (const m of atSignal) {
      const idx = sim.net.movementIndex.get(m.id)!;
      expect(sim.signals.moveGroup[idx], `chuyển động ${m.id} ở nút có đèn chưa có nhóm pha`).toBeGreaterThanOrEqual(0);
    }
  });

  it('khởi động nóng đặt đúng số xe của kịch bản; tắt thì mạng rỗng', () => {
    const scenario = parseScenario(sangJson);
    expect(createSim({ network: hk, scenario, seed: 1 }).counters().active).toBe(scenario.warmStartVehicles);
    expect(createSim({ network: hk, scenario, seed: 1, warmStart: false }).counters().active).toBe(0);
  });
});
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim/src/signals && pnpm vitest run packages/sim/src/engine/sim.test.ts && pnpm typecheck && pnpm lint`
Mong đợi: `signals` 19 test PASS (gồm `green-wave.test.ts` 4 test); `sim.test.ts` 9 test PASS (hash lưới vẫn `ac129bfc`, 3 hash Hồ Gươm mới `18d7dc23`, `d8cb4d2e`, `42ef9afc`); typecheck và lint sạch.

- [ ] **Bước 5: Commit**

```bash
git add packages/sim/src/signals/green-wave.ts packages/sim/src/signals/green-wave.test.ts packages/sim/src/signals/system.ts packages/sim/src/engine/sim.test.ts
git commit -m "M4: làn sóng xanh dọc trục Đinh Tiên Hoàng – Tràng Tiền, cập nhật hash golden kèm lý do"
```

---

### Task 2: Hợp đồng shared, KPI, runtime đèn thông minh và nối `createSim`

**Tệp:**
- Tạo: `packages/sim/src/metrics/kpi.ts`, `packages/sim/src/metrics/kpi.test.ts`, `packages/sim/src/signals/signal-params.ts`, `packages/sim/src/signals/detect.ts`, `packages/sim/src/signals/pressure.ts`, `packages/sim/src/signals/pressure.test.ts`, `packages/sim/src/signals/runtime.ts`, `packages/sim/src/signals/runtime.test.ts`
- Sửa: `packages/shared/src/sim-protocol.ts`, `packages/shared/src/index.ts`, `packages/sim/src/vehicles/store.ts`, `packages/sim/src/engine/spawner.ts`, `packages/sim/src/engine/state.ts`, `packages/sim/src/engine/lane-pass.ts`, `packages/sim/src/engine/sim.ts`, `packages/sim/src/index.ts`, `apps/web/src/sim/sim-state.ts`
- Test: `packages/sim/src/metrics/kpi.test.ts`, `packages/sim/src/signals/pressure.test.ts`, `packages/sim/src/signals/runtime.test.ts`

**Giao diện:**
- Dùng: `createSim` hiện có của M2; `compileNetwork`, `compileDemand`, `buildSignalSystem` (Task 1), `placeVehicle`, `createState`, `freeSlot`, `RouteTable`, `makeGridNetwork`.
- Tạo ra (shared):
  - `SimKpi { avgWaitS; maxQueue; throughputPcuPerMin; avoidedJams }`; `SimStats.kpi?: SimKpi` (tuỳ chọn để không phá mã M2; host M4 luôn gửi).
  - `SignalGroupView { phaseIds; state; pressure; waitS }`, `SignalControllerView { id; nodes; groups; cycleS; offsetS; greensS; activeGroup; manualRemainingS }`, `SignalWaveView`, `SignalView { mode; controllers; wave }`.
  - `SimEvent` thêm `{ type: 'signals'; view: SignalView }`.
- Tạo ra (sim):
  - `metrics/kpi.ts`: `WAIT_SPEED_MPS = 0.5`, `PCU_BY_CLASS`, `updateKpi(st)`, `kpiOf(st): SimKpi`.
  - `signals/signal-params.ts`: `ACTUATED_MIN_GREEN_S = 7`, `ACTUATED_GAP_S = 3`, `ACTUATED_MAX_GREEN_S = 60`, `MAX_PRESSURE_MIN_GREEN_S = 7`, `MAX_WAIT_S = 90`, `PRESSURE_SMOOTHING = 0.1`, `TRANSITION_S = 4`, `DETECT_M = 40`.
  - `signals/detect.ts`: `SignalCounts`, `createSignalCounts`, `detectVehicles(sn, st, routes, out)` — `queuePcu[m]` = PCU mọi xe trên cạnh vào sắp qua chuyển động `m` (queue vào), `occPcu[e]` = PCU xe đang dừng/chờ (`speed < 0.5`) trên cạnh (queue ra), `queueCount[m]`, `nearLine[m]` (xe cách vạch cuối cạnh ≤ 40 m).
  - `signals/pressure.ts`: `groupPressure(sn, moves, counts)` = Σ(queuePcu − occPcu cạnh ra); `choosePressureGroup({activeGroup, greenElapsedS, pressures, groupWaitsS, groupDemands?})` — chưa đủ 7 s trả `null`; nhóm khác có `wait + 4 ≥ 90` được ưu tiên (chọn chờ lâu nhất); còn lại chọn nhóm áp lực lớn nhất trong các nhóm có xe chờ (hoà giữ pha hiện tại).
  - `signals/runtime.ts`: `SignalRuntime { system; mode; setMode; setPhase; update; view; maxGroupWaitS }`, `createSignalRuntime(sn, routes, system, mode='fixed')` — `fixed` theo kế hoạch Webster có offset; `actuated` xanh tối thiểu 7 s, khe hụt 3 s (phát hiện `nearLine`), trần 60 s, bỏ qua nhóm rỗng sau đỏ toàn phần, khởi đầu theo pha của kế hoạch tại `t` (offset làn sóng xanh); `max-pressure` xanh tối thiểu 7 s, áp lực làm mượt mũ 0,1 mỗi bước (hằng số thời gian ~5 s), chống bỏ đói khi `wait + 4 ≥ 90`, vàng 3 s + đỏ toàn phần 1 s; điều khiển tay `setPhase(node, phaseId, durationS, nowS?)` ép nhóm chứa pha xanh ngay, hết hạn tự trả về chế độ (fixed theo kế hoạch, cảm ứng/max-pressure tiếp tục với xanh tối thiểu); `view(st)` trả `SignalView` (áp lực hiển thị là tức thời); `maxGroupWaitS()`.
  - `sim.ts`: `SimOptions.signalMode?`; `Sim.runtime`, `Sim.setSignalMode`, `Sim.setPhase`, `Sim.signalView`; `SimCounters.kpi`; `stepOnce` gọi `runtime.update(state)` và `updateKpi(state)`.
  - `sim-state.ts` (web): thêm trường `signals: SignalView | null` vào `SimUiState`, khởi tạo `null`, `scenarioLoaded` xoá `signals`, nhánh `signals` lưu view.
- Kỳ vọng hash: lưới tổng hợp `ac129bfc` không đổi (không có trục làn sóng xanh, runtime `fixed` cùng hành vi, KPI không nằm trong hash); Hồ Gươm giữ 3 hash mới của Task 1 khi chạy chế độ `fixed`.

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/metrics/kpi.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { compileDemand } from '../demand/demand.ts';
import { parseScenario } from '../demand/scenario.ts';
import { compileNetwork } from '../engine/network.ts';
import { CLS_CAR, CLS_MOTORBIKE, DT } from '../engine/params.ts';
import { createSim } from '../engine/sim.ts';
import { placeVehicle } from '../engine/spawner.ts';
import { createState } from '../engine/state.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { kpiOf, updateKpi, WAIT_SPEED_MPS } from './kpi.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const sn = compileNetwork(grid);

describe('updateKpi', () => {
  it('cộng thời gian chờ cho xe dưới ngưỡng tốc độ, xe đang chạy thì không', () => {
    expect(WAIT_SPEED_MPS).toBe(0.5);
    const st = createState(sn, 1, 0);
    const lane = sn.edgeLaneStart[0]!;
    const car = placeVehicle(st, { id: 1, cls: CLS_CAR, route: 0, step: 0, edge: 0, lane, sub: -1, pos: 10, speed: 0, v0f: 1, spawnT: 0 });
    placeVehicle(st, { id: 2, cls: CLS_MOTORBIKE, route: 0, step: 0, edge: 0, lane: sn.edgeLaneStart[1]!, sub: 0, pos: 20, speed: 5, v0f: 1, spawnT: 0 });
    updateKpi(st);
    updateKpi(st);
    expect(st.store.wait[car]).toBeCloseTo(2 * DT, 12);
    expect(st.waiting).toBe(1);
    expect(st.maxQueue).toBe(1);
  });

  it('hàng đợi dài nhất là đỉnh số xe chờ cùng lúc, không phải tổng số xe', () => {
    const st = createState(sn, 1, 0);
    const lane = sn.edgeLaneStart[0]!;
    const put = (id: number, pos: number, speed: number): void => {
      placeVehicle(st, { id, cls: CLS_MOTORBIKE, route: 0, step: 0, edge: 0, lane, sub: id % 2, pos, speed, v0f: 1, spawnT: 0 });
    };
    put(1, 10, 0);
    put(2, 20, 0);
    updateKpi(st);
    expect(st.maxQueue).toBe(2);
    st.store.speed[0] = 5;
    st.store.speed[1] = 5;
    updateKpi(st);
    expect(st.waiting).toBe(0);
    expect(st.maxQueue).toBe(2);
  });
});

describe('kpiOf', () => {
  it('tính thời gian chờ TB, PCU/phút, số xe né kẹt = 0 khi chưa có M3', () => {
    const st = createState(sn, 1, 0);
    st.arrived = 2;
    st.waitTimeSum = 10;
    st.arrivedPcu = 3.2;
    st.time = 120;
    st.maxQueue = 7;
    expect(kpiOf(st)).toEqual({ avgWaitS: 5, maxQueue: 7, throughputPcuPerMin: 1.6, avoidedJams: 0 });
  });

  it('chưa có xe đến hoặc thời gian 0 thì trả null/0, không NaN', () => {
    const st = createState(sn, 1, 0);
    expect(kpiOf(st)).toEqual({ avgWaitS: null, maxQueue: 0, throughputPcuPerMin: 0, avoidedJams: 0 });
  });
});

describe('createSim cộng KPI trong lúc chạy', () => {
  const scenario = parseScenario({
    id: 'luoi-kpi', name: 'Lưới KPI', description: 'Thử KPI', source: 'giả định cho test',
    mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
    od: [{ from: 'tay', to: 'dong', vehPerHour: 1200 }, { from: 'bac', to: 'nam', vehPerHour: 1200 }],
    closedStreets: [], warmStartVehicles: 0,
  });
  const demand = compileDemand(sn, scenario);

  it('chạy 600 bước: mọi KPI hữu hạn, thông lượng khớp PCU đã đến / thời gian', () => {
    const sim = createSim({ network: grid, scenario, seed: 4 });
    sim.step(600);
    const c = sim.counters();
    expect(c.kpi.avgWaitS).not.toBeNull();
    expect(c.kpi.avgWaitS!).toBeGreaterThanOrEqual(0);
    expect(c.kpi.maxQueue).toBeGreaterThan(0);
    expect(c.kpi.avoidedJams).toBe(0);
    expect(c.arrived).toBeGreaterThan(0);
    expect(c.kpi.throughputPcuPerMin).toBeCloseTo(sim.state.arrivedPcu / (sim.state.time / 60), 12);
    expect(c.kpi.throughputPcuPerMin).toBeGreaterThan(0);
    expect(demand.streams.length).toBeGreaterThan(0);
  });
});
```

`packages/sim/src/signals/pressure.test.ts`:

```ts
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SimNetwork } from '../engine/network.ts';
import type { SignalCounts } from './detect.ts';
import {
  choosePressureGroup, groupPressure, MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S, TRANSITION_S,
} from './pressure.ts';

const fakeSn = { moveTo: Int32Array.of(10, 11, 12) } as unknown as SimNetwork;

function counts(occ: number[], queue: number[]): SignalCounts {
  return {
    occPcu: Float64Array.from(occ),
    queuePcu: Float64Array.from(queue),
    queueCount: Int32Array.from(queue, (q) => (q > 0 ? 1 : 0)),
    nearLine: Int32Array.from(queue, (q) => (q > 0 ? 1 : 0)),
  };
}

describe('groupPressure', () => {
  it('áp lực = Σ (hàng chờ PCU cạnh vào − PCU trên cạnh ra) theo chuyển động của nhóm pha', () => {
    const c = counts([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 1, 2], [3, 2, 1]);
    expect(groupPressure(fakeSn, [0, 1], c)).toBeCloseTo(3 - 0.5 + (2 - 1), 12);
    expect(groupPressure(fakeSn, [2], c)).toBeCloseTo(1 - 2, 12);
  });
});

describe('choosePressureGroup', () => {
  const base = { activeGroup: 0, greenElapsedS: 7, pressures: [1, 5], groupWaitsS: [0, 0] };

  it('chưa đủ xanh tối thiểu 7 s thì giữ pha', () => {
    expect(MAX_PRESSURE_MIN_GREEN_S).toBe(7);
    expect(choosePressureGroup({ ...base, greenElapsedS: 6.5 })).toBeNull();
    expect(choosePressureGroup({ ...base, greenElapsedS: 7 })).toBe(1);
  });

  it('chọn nhóm áp lực lớn nhất; hoà hoặc đang là nhóm mạnh nhất thì giữ pha', () => {
    expect(choosePressureGroup({ ...base, pressures: [5, 5] })).toBeNull();
    expect(choosePressureGroup({ ...base, pressures: [8, 5] })).toBeNull();
    expect(choosePressureGroup({ ...base, pressures: [5, 8] })).toBe(1);
  });

  it('chống bỏ đói: nhóm chờ + chuyển pha ≥ 90 s được ưu tiên dù áp lực thấp hơn', () => {
    expect(TRANSITION_S).toBe(4);
    expect(MAX_WAIT_S).toBe(90);
    expect(choosePressureGroup({ ...base, pressures: [100, 0], groupWaitsS: [0, 85.5] })).toBeNull();
    expect(choosePressureGroup({ ...base, pressures: [100, 0], groupWaitsS: [0, 86] })).toBe(1);
  });

  it('nhiều nhóm cùng quá hạn thì chọn nhóm chờ lâu nhất', () => {
    expect(choosePressureGroup({ activeGroup: 0, greenElapsedS: 20, pressures: [0, 10, 1], groupWaitsS: [0, 87, 88] })).toBe(2);
  });

  it('mọi đầu vào: luôn tôn trọng xanh tối thiểu và quy tắc áp lực/chống bỏ đói (kiểm theo thuộc tính)', () => {
    const gen = fc.integer({ min: 2, max: 4 }).chain((n) => fc.record({
      activeGroup: fc.integer({ min: 0, max: n - 1 }),
      greenElapsedS: fc.double({ min: 0, max: 80, noNaN: true }),
      pressures: fc.array(fc.double({ min: -20, max: 20, noNaN: true }), { minLength: n, maxLength: n }),
      groupWaitsS: fc.array(fc.double({ min: 0, max: 95, noNaN: true }), { minLength: n, maxLength: n }),
    }));
    fc.assert(fc.property(gen, (x) => {
      const r = choosePressureGroup(x);
      if (x.greenElapsedS + 1e-9 < MAX_PRESSURE_MIN_GREEN_S) return r === null;
      if (r === null) return true;
      if (r === x.activeGroup || r < 0 || r >= x.pressures.length) return false;
      const forced = x.groupWaitsS
        .map((w, g) => (g !== x.activeGroup && w + TRANSITION_S >= MAX_WAIT_S - 1e-9 ? g : -1))
        .filter((g) => g >= 0);
      if (forced.length > 0) {
        return forced.includes(r) && forced.every((g) => x.groupWaitsS[r]! >= x.groupWaitsS[g]! - 1e-12);
      }
      return x.pressures[r]! > x.pressures[x.activeGroup]! &&
        x.pressures.every((p) => x.pressures[r]! >= p - 1e-12);
    }));
  });
});
```

`packages/sim/src/signals/runtime.test.ts`:

```ts
import { loadNetwork } from '@smtf/network';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json' with { type: 'json' };
import sangJson from '../../../../data/hoan-kiem/scenarios/sang-cao-diem.json' with { type: 'json' };
import { GATES, parseScenario } from '../demand/scenario.ts';
import { compileNetwork, type SimNetwork } from '../engine/network.ts';
import {
  ALL_RED_S, CLASS_PARAMS, CLS_CAR, DT, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, YELLOW_S,
} from '../engine/params.ts';
import { createSim } from '../engine/sim.ts';
import { placeVehicle } from '../engine/spawner.ts';
import { createState, type SimState } from '../engine/state.ts';
import { addRoute, createRouteTable, type RouteTable } from '../routing/static-route.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { freeSlot } from '../vehicles/store.ts';
import {
  ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S, ACTUATED_MIN_GREEN_S, MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S,
} from './signal-params.ts';
import { createSignalRuntime, type SignalRuntime } from './runtime.ts';
import { buildSignalSystem, type SignalSystem } from './system.ts';

const grid = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const sn = compileNetwork(grid);
const zeroFlow = new Map<string, number>();

interface Harness { sn: SimNetwork; sys: SignalSystem; routes: RouteTable; st: SimState; runtime: SignalRuntime }

function harness(mode: 'fixed' | 'actuated' | 'max-pressure' = 'fixed'): Harness {
  const sys = buildSignalSystem(sn, zeroFlow);
  const routes = createRouteTable();
  const st = createState(sn, 1, 0);
  return { sn, sys, routes, st, runtime: createSignalRuntime(sn, routes, sys, mode) };
}

function moveOf(sys: SignalSystem, ci: number, gi: number): number {
  for (let m = 0; m < sys.moveCtrl.length; m++) {
    if (sys.moveCtrl[m] === ci && sys.moveGroup[m] === gi) return m;
  }
  throw new Error(`Không có chuyển động cho bộ điều khiển ${ci} nhóm ${gi}`);
}

function put(h: Harness, m: number, id: number, pos?: number): number {
  const fe = h.sn.moveFrom[m]!;
  const te = h.sn.moveTo[m]!;
  const rid = addRoute(h.routes, `r${fe}>${te}`, { edges: Int32Array.of(fe, te), moves: Int32Array.of(m) });
  const len = CLASS_PARAMS[CLS_CAR]!.lengthM;
  const p = pos ?? Math.max(len + 1, h.sn.edgeLength[fe]! - 5);
  return placeVehicle(h.st, {
    id, cls: CLS_CAR, route: rid, step: 0, edge: fe, lane: h.sn.edgeLaneStart[fe]!, sub: -1, pos: p, speed: 0, v0f: 1, spawnT: 0,
  });
}

/** Chạy các bước k0..k1 (thời điểm t = k·DT), gọi `onStep(k)` sau update; trả đèn từng chuyển động theo k. */
function runSteps(
  h: Harness, k0: number, k1: number, moves: number[], onStep?: (k: number) => void,
): Array<Map<number, number>> {
  const out = moves.map(() => new Map<number, number>());
  for (let k = k0; k <= k1; k++) {
    h.st.time = k * DT;
    h.runtime.update(h.st);
    moves.forEach((m, i) => out[i]!.set(k, h.sys.moveState[m]!));
    onStep?.(k);
  }
  return out;
}

describe('đèn cảm ứng', () => {
  it('hằng số spec: xanh tối thiểu 7 s, khe hụt 3 s, trần 60 s', () => {
    expect([ACTUATED_MIN_GREEN_S, ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S]).toEqual([7, 3, 60]);
    expect(YELLOW_S + ALL_RED_S).toBe(4);
  });

  it('không có xe: xanh 7 s → vàng 3 s → đỏ toàn phần 1 s → nhóm kế tiếp xanh', () => {
    const h = harness('actuated');
    const m0 = moveOf(h.sys, 0, 0);
    const m1 = moveOf(h.sys, 0, 1);
    const [a, b] = runSteps(h, 0, 24, [m0, m1]);
    for (let k = 0; k <= 13; k++) expect(a!.get(k), `bước ${k}`).toBe(LIGHT_GREEN);
    for (let k = 14; k <= 19; k++) expect(a!.get(k), `bước ${k}`).toBe(LIGHT_YELLOW);
    for (let k = 20; k <= 21; k++) expect(a!.get(k), `bước ${k}`).toBe(LIGHT_RED);
    expect(a!.get(22)).toBe(LIGHT_RED);
    expect(b!.get(22)).toBe(LIGHT_GREEN);
  });

  it('xe đến thì kéo dài xanh; hết xe 3 s thì vàng', () => {
    const h = harness('actuated');
    const m0 = moveOf(h.sys, 0, 0);
    const slot = put(h, m0, 1);
    const [lights] = runSteps(h, 0, 22, [m0], (k) => { if (k === 10) freeSlot(h.st.store, slot); });
    // Phát hiện tới t = 5,0 s (bước 10); ngừng 3 s → pha xanh kết thúc ở t = 8,0 s (bước 16).
    expect(lights!.get(15)).toBe(LIGHT_GREEN);
    expect(lights!.get(16)).toBe(LIGHT_YELLOW);
  });

  it('có xe liên tục: xanh bị chặn trên đúng 60 s', () => {
    const h = harness('actuated');
    const m0 = moveOf(h.sys, 0, 0);
    put(h, m0, 1);
    const [lights] = runSteps(h, 0, 124, [m0]);
    expect(lights!.get(119)).toBe(LIGHT_GREEN);
    expect(lights!.get(120)).toBe(LIGHT_YELLOW);
  });
});

describe('max-pressure và chống bỏ đói', () => {
  it('hằng số: xanh tối thiểu 7 s, trần chờ 90 s', () => {
    expect([MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S]).toEqual([7, 90]);
  });

  it('nhóm kẹt hơn được giữ xanh; nhóm chờ chạm 86 s + 4 s chuyển pha thì được xanh ở đúng 90 s', () => {
    const h = harness('max-pressure');
    const m0 = moveOf(h.sys, 0, 0);
    const m1 = moveOf(h.sys, 0, 1);
    for (let i = 0; i < 10; i++) put(h, m0, 100 + i, 5 + i * 6);
    put(h, m1, 200);
    h.st.time = 0;
    h.runtime.update(h.st);
    const v0 = h.runtime.view(h.st).controllers[0]!;
    expect(v0.groups[0]!.pressure).toBeGreaterThan(v0.groups[1]!.pressure);
    expect(v0.groups.map((g) => g.phaseIds[0]).sort()).toEqual(['g0_0:A', 'g0_0:B']);
    const [a, b] = runSteps(h, 1, 180, [m0, m1]);
    expect(a!.get(13)).toBe(LIGHT_GREEN); // xanh tối thiểu 7 s
    expect(a!.get(14)).toBe(LIGHT_GREEN); // áp lực nhóm 0 cao hơn: giữ xanh sau 7 s
    expect(a!.get(171)).toBe(LIGHT_GREEN); // t = 85,5 s
    expect(a!.get(172)).toBe(LIGHT_YELLOW); // t = 86,0 s: chờ 86 + 4 = 90
    expect(a!.get(178)).toBe(LIGHT_RED); // t = 89,0 s: đỏ toàn phần
    expect(a!.get(180)).toBe(LIGHT_RED); // t = 90,0 s: nhóm 0 đỏ
    expect(b!.get(180)).toBe(LIGHT_GREEN); // t = 90,0 s: nhóm 1 xanh
    expect(h.runtime.maxGroupWaitS()).toBeLessThanOrEqual(MAX_WAIT_S + 1e-9);
    expect(h.runtime.maxGroupWaitS()).toBeCloseTo(90, 6);
  });

  it('không để nhóm pha nào chờ quá 90 s qua nhiều seed và mức tải (kiểm theo thuộc tính)', () => {
    fc.assert(fc.property(
      fc.integer({ min: 0, max: 0xffff_ffff }),
      fc.integer({ min: 300, max: 1200 }),
      (seed, rate) => {
        const scenario = parseScenario({
          id: 'thu-mp', name: 'Thử MP', description: 'Thử max-pressure', source: 'giả định cho test',
          mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
          od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: rate }))),
          closedStreets: [], warmStartVehicles: 80,
        });
        const sim = createSim({ network: grid, scenario, seed, signalMode: 'max-pressure' });
        sim.step(900);
        return sim.runtime.maxGroupWaitS() <= MAX_WAIT_S + 1e-9;
      },
    ), { numRuns: 6 });
  });
});

describe('điều khiển tay', () => {
  it('setPhase ghi đè pha có thời hạn rồi tự trả về kế hoạch', () => {
    const h = harness('fixed');
    const m0 = moveOf(h.sys, 0, 0);
    h.runtime.setPhase('g0_0', 'g0_0:B', 5, 0);
    const v = h.runtime.view(h.st).controllers[0]!;
    expect(v.activeGroup).toBe(1);
    expect(v.manualRemainingS).toBe(5);
    expect(v.groups[1]!.state).toBe(LIGHT_GREEN);
    expect(v.groups[0]!.state).toBe(LIGHT_RED);
    const [a] = runSteps(h, 0, 12, [m0]);
    for (let k = 0; k <= 9; k++) expect(a!.get(k), `bước ${k}`).toBe(LIGHT_RED); // t = 0..4,5 s
    expect(a!.get(10)).toBe(LIGHT_GREEN); // t = 5,0 s: hết hạn, quay về kế hoạch cố định
    expect(h.runtime.view(h.st).controllers[0]!.manualRemainingS).toBeNull();
  });

  it('từ chối pha không có, sai nút, thời lượng không dương', () => {
    const h = harness('fixed');
    expect(() => h.runtime.setPhase('g0_0', 'g0_0:Z', 5)).toThrow('Không có pha');
    expect(() => h.runtime.setPhase('g0_1', 'g0_0:A', 5)).toThrow('không thuộc nút');
    expect(() => h.runtime.setPhase('g0_0', 'g0_0:A', 0)).toThrow('Thời lượng');
  });
});

describe('làn sóng xanh áp cho đèn cảm ứng và đổi chế độ', () => {
  const net = loadNetwork(networkJson as unknown);
  it('đèn cảm ứng khởi đầu theo đúng pha của kế hoạch có offset làn sóng xanh', () => {
    const scenario = parseScenario(sangJson);
    const sim = createSim({ network: net, scenario, seed: 1, signalMode: 'actuated' });
    const view = sim.signalView();
    expect(view.mode).toBe('actuated');
    expect(view.wave.controllers.map((e) => e.controllerId)).toEqual(['c:n75617751', 'c:n75618029']);
    const down = view.controllers.find((c) => c.id === 'c:n75618029')!;
    expect(down.offsetS).toBeGreaterThan(0);
    expect(down.activeGroup).toBe(1);
    expect(down.groups[1]!.state).toBe(LIGHT_GREEN);
    const up = view.controllers.find((c) => c.id === 'c:n75617751')!;
    expect(up.activeGroup).toBe(0);
  });

  it('setMode đổi chế độ giữa chừng và trả lại fixed', () => {
    const h = harness('fixed');
    expect(h.runtime.mode).toBe('fixed');
    h.runtime.setMode('max-pressure');
    expect(h.runtime.mode).toBe('max-pressure');
    expect(h.runtime.view(h.st).mode).toBe('max-pressure');
    h.runtime.setMode('fixed');
    expect(h.runtime.mode).toBe('fixed');
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/metrics packages/sim/src/signals/pressure.test.ts packages/sim/src/signals/runtime.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./kpi.ts`, `./pressure.ts`, `./runtime.ts`. (Test `runtime.test.ts` còn dùng `createSim({ signalMode })` và `sim.runtime` sẽ có sau bước 3.)

- [ ] **Bước 3: Viết mã**

Hợp đồng shared — `packages/shared/src/sim-protocol.ts` (thay toàn bộ):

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

/** KPI cho benchmark và chế độ So sánh (spec mục 5.6, 6). Thêm ở M4; host từ M4 luôn gửi kèm. */
export interface SimKpi {
  avgWaitS: number | null;     // thời gian chờ trung bình mỗi xe đã đến (giây)
  maxQueue: number;            // số xe đang chờ lớn nhất tại một thời điểm
  throughputPcuPerMin: number; // PCU/phút ra khỏi khu
  avoidedJams: number;         // số xe né kẹt; chưa có M3 nên luôn 0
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
  kpi?: SimKpi;             // M4: KPI mới nhất
}

/** Trạng thái một nhóm pha để hiển thị vòng pha và áp lực (M4). `state` theo LIGHT_* của sim: 0 đỏ, 1 vàng, 2 xanh. */
export interface SignalGroupView {
  phaseIds: string[];
  state: number;
  pressure: number; // Σ (hàng chờ PCU cạnh vào − PCU cạnh ra) theo chuyển động của nhóm
  waitS: number;    // thời gian nhóm đang có xe chờ mà chưa được xanh
}

export interface SignalControllerView {
  id: string;
  nodes: string[];
  groups: SignalGroupView[];
  cycleS: number;
  offsetS: number;
  greensS: number[];
  activeGroup: number;
  manualRemainingS: number | null; // còn bao lâu điều khiển tay hết hạn; null nếu không có
}

export interface SignalWaveView {
  targetSpeedMs: number;
  controllers: Array<{ controllerId: string; distanceM: number; axisGroup: number; offsetS: number }>;
}

/** Ảnh chụp trạng thái đèn cả mạng cho UI (vòng pha, áp lực khi hover, biểu đồ làn sóng xanh). */
export interface SignalView {
  mode: SignalMode;
  controllers: SignalControllerView[];
  wave: SignalWaveView;
}

export type SimEvent =
  | { type: 'ack'; reqId: number; cmd: SimCommandType }
  | { type: 'error'; reqId: number | null; cmd: SimCommandType | null; code: SimErrorCode; message: string }
  | { type: 'ready'; scenarios: ScenarioSummary[] }
  | { type: 'scenarioLoaded'; info: ScenarioInfo }
  | { type: 'snapshot'; simTimeS: number; count: number; buf: Float32Array }
  | { type: 'stats'; stats: SimStats }
  | { type: 'signals'; view: SignalView }; // M4: trạng thái đèn, gửi kèm mỗi lần gửi stats
```

`packages/shared/src/index.ts` (thay toàn bộ):

```ts
export { PCU, toPcu, type VehicleClass } from './pcu.ts';
export { bearingDeg, haversineM, turnOf, type LonLat, type Turn } from './geo.ts';
export type {
  BannedTurnRule, Basemap, Movement, NetEdge, NetNode, NetworkData, Phase, Rules, WaterFeature,
} from './network-types.ts';
export { M_PER_DEG_LAT, localToLonLat, lonLatToLocal, type Origin } from './local-frame.ts';
export {
  SIM_COMMAND_TYPES, SNAPSHOT_HZ, SNAPSHOT_STRIDE, VEHICLE_CLASSES,
  type CommandEnvelope, type ScenarioInfo, type ScenarioSummary, type SignalMode, type SimCommand,
  type SignalControllerView, type SignalGroupView, type SignalView, type SignalWaveView,
  type SimCommandType, type SimErrorCode, type SimEvent, type SimKpi, type SimSpeed, type SimStats,
} from './sim-protocol.ts';
export { parseEnvelope, type ParseResult } from './sim-protocol-parse.ts';
```

KPI và kho xe — `packages/sim/src/metrics/kpi.ts`:

```ts
import { PCU, VEHICLE_CLASSES, type SimKpi } from '@smtf/shared';
import { DT } from '../engine/params.ts';
import type { SimState } from '../engine/state.ts';

// KPI cho benchmark và chế độ So sánh (spec mục 5.6, 6): thời gian chờ, hàng đợi dài nhất, thông lượng PCU/phút.
// Thời gian chờ cộng dồn theo từng xe (store.wait) nên chỉ tính cho xe đã đến đích; không đưa vào hash trạng thái.
export const WAIT_SPEED_MPS = 0.5; // xe coi là đang chờ khi tốc độ dưới ngưỡng này
export const PCU_BY_CLASS: readonly number[] = Object.freeze(VEHICLE_CLASSES.map((c) => PCU[c]));

/** Cập nhật thời gian chờ từng xe và hàng đợi dài nhất sau một bước mô phỏng. */
export function updateKpi(st: SimState): void {
  const s = st.store;
  let waiting = 0;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    if (s.speed[i]! < WAIT_SPEED_MPS) {
      s.wait[i] = s.wait[i]! + DT;
      waiting++;
    }
  }
  st.waiting = waiting;
  if (waiting > st.maxQueue) st.maxQueue = waiting;
}

/** Ảnh chụp KPI hiện tại để gửi UI và benchmark. */
export function kpiOf(st: SimState): SimKpi {
  return {
    avgWaitS: st.arrived > 0 ? st.waitTimeSum / st.arrived : null,
    maxQueue: st.maxQueue,
    throughputPcuPerMin: st.time > 0 ? st.arrivedPcu / (st.time / 60) : 0,
    avoidedJams: 0,
  };
}
```

`packages/sim/src/vehicles/store.ts` (thay toàn bộ; thêm mảng `wait`):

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
  wait: Float64Array;   // thời gian chờ cộng dồn của xe (s), cho KPI M4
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
    spawnT: new Float64Array(cap), lastLc: new Float64Array(cap).fill(-Infinity), wait: new Float64Array(cap),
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
  s.wait = grown(s.wait, (n) => new Float64Array(n), cap);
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

`packages/sim/src/engine/spawner.ts` (thay toàn bộ; đặt `wait[i] = 0` khi đặt xe):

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
  s.wait[i] = 0;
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

`packages/sim/src/engine/state.ts` (thay toàn bộ; thêm 4 bộ đếm KPI):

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
  waitTimeSum: number;   // tổng thời gian chờ của các xe đã đến (KPI M4)
  arrivedPcu: number;    // tổng PCU xe đã đến (thông lượng)
  waiting: number;       // số xe đang chờ ở bước gần nhất
  maxQueue: number;      // hàng đợi dài nhất
  store: VehicleStore;
  lanes: number[][];     // theo làn toàn cục: slot xe, tăng dần theo (pos, id)
  pending: PendingVehicle[][]; // theo chỉ số cạnh: hàng chờ vào ở cạnh vào khu
  nextArrival: Float64Array;   // theo dòng nhu cầu: thời điểm xe kế tiếp đến
}

export function createState(sn: SimNetwork, seed: number, streamCount: number): SimState {
  return {
    time: 0, steps: 0, rng: createRng(seed), nextId: 1, spawned: 0, arrived: 0, tripTimeSum: 0,
    waitTimeSum: 0, arrivedPcu: 0, waiting: 0, maxQueue: 0,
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

`packages/sim/src/engine/lane-pass.ts` (thay toàn bộ; cộng chờ + PCU khi xe đến):

```ts
import { PCU_BY_CLASS } from '../metrics/kpi.ts';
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
  st.waitTimeSum += st.store.wait[i]!;
  st.arrivedPcu += PCU_BY_CLASS[st.store.cls[i]!]!;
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

Điều khiển đèn — `packages/sim/src/signals/signal-params.ts`:

```ts
import { ALL_RED_S, YELLOW_S } from '../engine/params.ts';

// Hằng số điều khiển đèn thông minh (spec mục 5.2). Đặt riêng để không đụng params.ts của lõi xe.
export const ACTUATED_MIN_GREEN_S = 7;    // xanh tối thiểu của đèn cảm ứng (cùng mức xanh tối thiểu Webster)
export const ACTUATED_GAP_S = 3;          // khe hụt: không có xe đến trong 3 s thì kết thúc xanh
export const ACTUATED_MAX_GREEN_S = 60;   // trần kéo dài pha xanh của đèn cảm ứng
export const MAX_PRESSURE_MIN_GREEN_S = 7; // xanh tối thiểu của max-pressure
export const MAX_WAIT_S = 90;             // không hướng nào chờ quá 90 s (chống bỏ đói)
export const PRESSURE_SMOOTHING = 0.1;    // làm mượt mũ áp lực mỗi bước dt = 0,5 s (hằng số thời gian ~5 s) để tránh rung pha
export const TRANSITION_S = YELLOW_S + ALL_RED_S; // thời gian chuyển pha vàng + đỏ toàn phần
export const DETECT_M = 40;               // vùng phát hiện xe trước vạch dừng của đèn cảm ứng
```

`packages/sim/src/signals/detect.ts`:

```ts
import type { SimNetwork } from '../engine/network.ts';
import type { SimState } from '../engine/state.ts';
import { PCU_BY_CLASS, WAIT_SPEED_MPS } from '../metrics/kpi.ts';
import type { RouteTable } from '../routing/static-route.ts';
import { DETECT_M } from './signal-params.ts';

// Đếm hàng chờ và phát hiện xe cho điều khiển đèn: quét kho xe một lần mỗi bước.
// Hàng chờ vào = mọi xe trên cạnh vào sắp qua chuyển động (kể cả đang chạy tới vạch);
// hàng chờ ra = xe đang dừng/chờ (tốc độ < WAIT_SPEED_MPS) trên cạnh ra (kẹt tràn ngược).
export interface SignalCounts {
  occPcu: Float64Array;   // theo cạnh: PCU xe đang dừng/chờ trên cạnh
  queuePcu: Float64Array; // theo chuyển động: PCU xe trên cạnh vào sắp qua chuyển động đó
  queueCount: Int32Array; // theo chuyển động: số xe tương ứng
  nearLine: Int32Array;   // theo chuyển động: số xe cách vạch cuối cạnh ≤ DETECT_M
}

export function createSignalCounts(sn: SimNetwork): SignalCounts {
  return {
    occPcu: new Float64Array(sn.edgeIds.length),
    queuePcu: new Float64Array(sn.movementIds.length),
    queueCount: new Int32Array(sn.movementIds.length),
    nearLine: new Int32Array(sn.movementIds.length),
  };
}

export function detectVehicles(sn: SimNetwork, st: SimState, routes: RouteTable, out: SignalCounts): void {
  out.occPcu.fill(0);
  out.queuePcu.fill(0);
  out.queueCount.fill(0);
  out.nearLine.fill(0);
  const s = st.store;
  for (let i = 0; i < s.cap; i++) {
    if (!s.alive[i]) continue;
    const e = s.edge[i]!;
    const waiting = s.speed[i]! < WAIT_SPEED_MPS;
    const pcu = PCU_BY_CLASS[s.cls[i]!]!;
    if (waiting) out.occPcu[e] = out.occPcu[e]! + pcu;
    const route = routes.list[s.route[i]!];
    const step = s.step[i]!;
    if (!route || step >= route.moves.length) continue;
    const m = route.moves[step]!;
    out.queuePcu[m] = out.queuePcu[m]! + pcu;
    out.queueCount[m] = out.queueCount[m]! + 1;
    if (sn.edgeLength[e]! - s.pos[i]! <= DETECT_M) out.nearLine[m] = out.nearLine[m]! + 1;
  }
}
```

`packages/sim/src/signals/pressure.ts`:

```ts
import type { SimNetwork } from '../engine/network.ts';
import type { SignalCounts } from './detect.ts';
import { MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S, TRANSITION_S } from './signal-params.ts';

export { MAX_PRESSURE_MIN_GREEN_S, MAX_WAIT_S, TRANSITION_S } from './signal-params.ts';

// Max-pressure (spec mục 5.2): áp lực nhóm pha = Σ (hàng chờ cạnh vào − hàng chờ cạnh ra) theo chuyển động của pha.
/** Áp lực một nhóm pha (PCU): PCU xe trên các cạnh vào sắp qua chuyển động trừ PCU xe đang dừng/chờ trên các cạnh ra. */
export function groupPressure(sn: SimNetwork, moves: readonly number[], c: SignalCounts): number {
  let p = 0;
  for (const m of moves) p += c.queuePcu[m]! - c.occPcu[sn.moveTo[m]!]!;
  return p;
}

export interface PressureInput {
  activeGroup: number;
  greenElapsedS: number; // thời gian đã xanh của nhóm hiện tại (s)
  pressures: ArrayLike<number>; // theo nhóm pha
  groupWaitsS: ArrayLike<number>; // thời gian từng nhóm đang có xe chờ mà chưa xanh (s)
  groupDemands?: ArrayLike<number>; // số xe đang chờ theo nhóm; nhóm không có xe chờ không được chọn theo áp lực
}

/**
 * Quyết định của max-pressure khi đang xanh: null = giữ pha; trả chỉ số nhóm pha cần chuyển sang.
 * Ràng buộc: xanh tối thiểu 7 s; nhóm chờ + thời gian chuyển pha ≥ 90 s được ưu tiên (chống bỏ đói);
 * còn lại chọn nhóm áp lực lớn nhất (hoà thì giữ pha hiện tại).
 */
export function choosePressureGroup(
  x: PressureInput, minGreenS = MAX_PRESSURE_MIN_GREEN_S, maxWaitS = MAX_WAIT_S, transitionS = TRANSITION_S,
): number | null {
  if (x.greenElapsedS + 1e-9 < minGreenS) return null;
  let forced = -1;
  for (let g = 0; g < x.pressures.length; g++) {
    if (g === x.activeGroup) continue;
    const w = x.groupWaitsS[g]!;
    if (w + transitionS >= maxWaitS - 1e-9 && (forced < 0 || w > x.groupWaitsS[forced]!)) forced = g;
  }
  if (forced >= 0) return forced;
  let best = x.activeGroup;
  for (let g = 0; g < x.pressures.length; g++) {
    if (g === x.activeGroup) continue;
    if (x.groupDemands !== undefined && (x.groupDemands[g] ?? 0) <= 0) continue;
    if (x.pressures[g]! > x.pressures[best]!) best = g;
  }
  return best === x.activeGroup ? null : best;
}
```

`packages/sim/src/signals/runtime.ts`:

```ts
import type { SignalControllerView, SignalGroupView, SignalMode, SignalView } from '@smtf/shared';
import type { SimNetwork } from '../engine/network.ts';
import { ALL_RED_S, DT, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, YELLOW_S } from '../engine/params.ts';
import type { SimState } from '../engine/state.ts';
import type { RouteTable } from '../routing/static-route.ts';
import { createSignalCounts, detectVehicles } from './detect.ts';
import { groupStateAt, type FixedPlan } from './fixed-plan.ts';
import { choosePressureGroup, groupPressure } from './pressure.ts';
import {
  ACTUATED_GAP_S, ACTUATED_MAX_GREEN_S, ACTUATED_MIN_GREEN_S, MAX_PRESSURE_MIN_GREEN_S, PRESSURE_SMOOTHING,
} from './signal-params.ts';
import type { SignalSystem } from './system.ts';

// Điều khiển đèn theo 3 chế độ (spec mục 5.2): cố định Webster có offset làn sóng xanh, cảm ứng (khe 3 s, trần 60 s),
// max-pressure (áp lực pha, xanh tối thiểu 7 s, trần chờ 90 s), kèm ghi đè pha tay có thời hạn.
type Phase = 'green' | 'yellow' | 'all-red';

interface CtrlState {
  activeGroup: number; phase: Phase; phaseT: number; // phaseT = thời gian đã ở pha hiện tại (s)
  nextGroup: number; lastDetectT: number;           // lastDetectT = phaseT lúc phát hiện xe gần nhất (cảm ứng)
  waitS: Float64Array; maxWaitS: number; pressures: Float64Array;
  manualGroup: number; manualEndS: number;          // manualGroup = -1 nếu không có điều khiển tay
}

export interface SignalRuntime {
  readonly system: SignalSystem;
  readonly mode: SignalMode;
  setMode(mode: SignalMode): void;
  setPhase(node: string, phaseId: string, durationS: number, nowS?: number): void;
  update(st: SimState): void;
  view(st: SimState): SignalView;
  maxGroupWaitS(): number;
}

function groupLights(n: number, active: number, phase: 'green' | 'yellow' | 'red'): number[] {
  const out = new Array<number>(n).fill(LIGHT_RED);
  out[active] = phase === 'green' ? LIGHT_GREEN : phase === 'yellow' ? LIGHT_YELLOW : LIGHT_RED;
  return out;
}

// Vị trí pha trong chu kỳ kế hoạch có offset tại thời điểm tS (dùng để khởi động đèn cảm ứng theo làn sóng xanh).
function planPhaseAt(plan: FixedPlan, tS: number): { group: number; phase: Phase; phaseT: number } {
  const n = plan.greensS.length;
  if (n <= 1) return { group: 0, phase: 'green', phaseT: 0 };
  let tc = (((tS + plan.offsetS) % plan.cycleS) + plan.cycleS) % plan.cycleS;
  for (let g = 0; g < n; g++) {
    const green = plan.greensS[g]!;
    if (tc < green - 1e-9) return { group: g, phase: 'green', phaseT: tc };
    tc -= green;
    if (tc < plan.yellowS - 1e-9) return { group: g, phase: 'yellow', phaseT: tc };
    tc -= plan.yellowS;
    if (tc < plan.allRedS - 1e-9) return { group: g, phase: 'all-red', phaseT: tc };
    tc -= plan.allRedS;
  }
  return { group: 0, phase: 'green', phaseT: 0 };
}

export function createSignalRuntime(
  sn: SimNetwork, routes: RouteTable, system: SignalSystem, initialMode: SignalMode = 'fixed',
): SignalRuntime {
  const ctrls = system.controllers;
  const plans = system.plans;
  const counts = createSignalCounts(sn);
  const states: CtrlState[] = ctrls.map((c) => ({
    activeGroup: 0, phase: 'green', phaseT: 0, nextGroup: c.groups.length > 1 ? 1 : 0,
    lastDetectT: -Infinity, waitS: new Float64Array(c.groups.length), maxWaitS: 0,
    pressures: new Float64Array(c.groups.length), manualGroup: -1, manualEndS: 0,
  }));
  const groupMoves: number[][][] = ctrls.map((c) => c.groups.map(() => []));
  for (let m = 0; m < system.moveCtrl.length; m++) {
    const ci = system.moveCtrl[m]!;
    if (ci >= 0) groupMoves[ci]![system.moveGroup[m]!]!.push(m);
  }
  const demands: number[][] = ctrls.map((c) => c.groups.map(() => 0));
  let mode: SignalMode = initialMode;
  let lastTime = 0;

  const anyNearLine = (ci: number, group: number): boolean => {
    for (const m of groupMoves[ci]![group]!) if (counts.nearLine[m]! > 0) return true;
    return false;
  };
  const chooseNextGroup = (ci: number, from: number): number => {
    const n = ctrls[ci]!.groups.length;
    for (let k = 1; k <= n; k++) {
      const g = (from + k) % n;
      if (demands[ci]![g]! > 0) return g;
    }
    return (from + 1) % n;
  };
  const initMachine = (ci: number, tS: number, fromPlan: boolean): void => {
    const cs = states[ci]!;
    const n = ctrls[ci]!.groups.length;
    cs.waitS.fill(0);
    cs.maxWaitS = 0;
    cs.lastDetectT = -Infinity;
    if (n <= 1 || !fromPlan) {
      Object.assign(cs, { activeGroup: 0, phase: 'green', phaseT: 0, nextGroup: n > 1 ? 1 : 0 });
      return;
    }
    const snap = planPhaseAt(plans[ci]!, tS);
    cs.activeGroup = snap.group;
    cs.phase = snap.phase;
    cs.phaseT = snap.phaseT;
    cs.nextGroup = (snap.group + 1) % n;
  };
  const stepActuated = (ci: number, cs: CtrlState, n: number): number[] => {
    if (cs.phase === 'green') {
      if (anyNearLine(ci, cs.activeGroup)) cs.lastDetectT = cs.phaseT;
      const canEnd = cs.phaseT + 1e-9 >= ACTUATED_MAX_GREEN_S ||
        (cs.phaseT + 1e-9 >= ACTUATED_MIN_GREEN_S && cs.phaseT - cs.lastDetectT + 1e-9 >= ACTUATED_GAP_S);
      if (canEnd) {
        cs.phase = 'yellow';
        cs.phaseT = 0;
        return groupLights(n, cs.activeGroup, 'yellow');
      }
      return groupLights(n, cs.activeGroup, 'green');
    }
    if (cs.phase === 'yellow') {
      if (cs.phaseT + 1e-9 >= YELLOW_S) {
        cs.phase = 'all-red';
        cs.phaseT = 0;
        return groupLights(n, cs.activeGroup, 'red');
      }
      return groupLights(n, cs.activeGroup, 'yellow');
    }
    if (cs.phaseT + 1e-9 >= ALL_RED_S) {
      cs.activeGroup = chooseNextGroup(ci, cs.activeGroup);
      cs.phase = 'green';
      cs.phaseT = 0;
      cs.lastDetectT = -Infinity;
      return groupLights(n, cs.activeGroup, 'green');
    }
    return groupLights(n, cs.activeGroup, 'red');
  };
  const stepMaxPressure = (ci: number, cs: CtrlState, n: number): number[] => {
    if (cs.phase === 'green') {
      const target = choosePressureGroup({
        activeGroup: cs.activeGroup, greenElapsedS: cs.phaseT, pressures: cs.pressures, groupWaitsS: cs.waitS,
        groupDemands: demands[ci]!,
      });
      if (target !== null) {
        cs.phase = 'yellow';
        cs.phaseT = 0;
        cs.nextGroup = target;
        return groupLights(n, cs.activeGroup, 'yellow');
      }
      return groupLights(n, cs.activeGroup, 'green');
    }
    if (cs.phase === 'yellow') {
      if (cs.phaseT + 1e-9 >= YELLOW_S) {
        cs.phase = 'all-red';
        cs.phaseT = 0;
        return groupLights(n, cs.activeGroup, 'red');
      }
      return groupLights(n, cs.activeGroup, 'yellow');
    }
    if (cs.phaseT + 1e-9 >= ALL_RED_S) {
      cs.activeGroup = cs.nextGroup;
      cs.phase = 'green';
      cs.phaseT = 0;
      return groupLights(n, cs.activeGroup, 'green');
    }
    return groupLights(n, cs.activeGroup, 'red');
  };

  if (mode === 'actuated') states.forEach((_, ci) => initMachine(ci, 0, true));

  const update = (st: SimState): void => {
    const t = st.time;
    lastTime = t;
    detectVehicles(sn, st, routes, counts);
    ctrls.forEach((ctrl, ci) => {
      const cs = states[ci]!;
      const n = ctrl.groups.length;
      const movesByGroup = groupMoves[ci]!;
      const demand = demands[ci]!;
      for (let g = 0; g < n; g++) {
        const rawP = groupPressure(sn, movesByGroup[g]!, counts);
        cs.pressures[g] = cs.pressures[g]! + PRESSURE_SMOOTHING * (rawP - cs.pressures[g]!);
        let d = 0;
        for (const m of movesByGroup[g]!) d += counts.queueCount[m]!;
        demand[g] = d;
      }
      if (cs.manualGroup >= 0 && t + 1e-9 >= cs.manualEndS) {
        cs.manualGroup = -1;
        cs.manualEndS = 0;
        if (mode !== 'fixed' && n > 1) {
          cs.phase = 'green';
          cs.phaseT = mode === 'actuated' ? ACTUATED_MIN_GREEN_S : MAX_PRESSURE_MIN_GREEN_S;
          cs.lastDetectT = cs.phaseT;
        }
      }
      let gs: number[];
      if (cs.manualGroup >= 0) {
        Object.assign(cs, { activeGroup: cs.manualGroup, phase: 'green', phaseT: 0 });
        gs = groupLights(n, cs.manualGroup, 'green');
      } else if (n === 1) {
        cs.activeGroup = 0;
        gs = [LIGHT_GREEN];
      } else if (mode === 'fixed') {
        gs = ctrl.groups.map((_, g) => groupStateAt(plans[ci]!, g, t));
        const gi = gs.indexOf(LIGHT_GREEN);
        const yi = gs.indexOf(LIGHT_YELLOW);
        cs.activeGroup = gi >= 0 ? gi : yi >= 0 ? yi : 0;
      } else if (mode === 'actuated') {
        gs = stepActuated(ci, cs, n);
      } else {
        gs = stepMaxPressure(ci, cs, n);
      }
      for (let g = 0; g < n; g++) {
        if (gs[g] === LIGHT_GREEN) cs.waitS[g] = 0;
        else if (demand[g]! > 0) {
          cs.waitS[g] = cs.waitS[g]! + DT;
          if (cs.waitS[g]! > cs.maxWaitS) cs.maxWaitS = cs.waitS[g]!;
        } else cs.waitS[g] = 0;
        for (const m of movesByGroup[g]!) system.moveState[m] = gs[g]!;
      }
      if (mode !== 'fixed' && n > 1 && cs.manualGroup < 0) cs.phaseT += DT;
    });
  };

  const setPhase = (node: string, phaseId: string, durationS: number, nowS = lastTime): void => {
    if (!Number.isFinite(durationS) || !(durationS > 0)) throw new Error(`Thời lượng pha phải > 0, nhận ${durationS}`);
    const phase = sn.source.phases.find((p) => p.id === phaseId);
    if (!phase) throw new Error(`Không có pha "${phaseId}" trong mạng`);
    if (phase.node !== node) throw new Error(`Pha "${phaseId}" không thuộc nút "${node}"`);
    let ci = -1;
    let gi = -1;
    for (let i = 0; i < ctrls.length && ci < 0; i++) {
      const g = ctrls[i]!.groups.findIndex((group) => group.includes(phaseId));
      if (g >= 0) {
        ci = i;
        gi = g;
      }
    }
    if (ci < 0) throw new Error(`Pha "${phaseId}" không thuộc bộ điều khiển đèn nào`);
    const cs = states[ci]!;
    Object.assign(cs, { manualGroup: gi, manualEndS: nowS + durationS, activeGroup: gi, phase: 'green', phaseT: 0 });
  };

  const view = (st: SimState): SignalView => {
    const t = st.time;
    detectVehicles(sn, st, routes, counts);
    const controllers: SignalControllerView[] = ctrls.map((ctrl, ci) => {
      const cs = states[ci]!;
      const plan = plans[ci]!;
      const n = ctrl.groups.length;
      const manualActive = cs.manualGroup >= 0 && t + 1e-9 < cs.manualEndS;
      let gs: number[];
      if (manualActive) gs = groupLights(n, cs.manualGroup, 'green');
      else if (n === 1) gs = [LIGHT_GREEN];
      else if (mode === 'fixed') gs = ctrl.groups.map((_, g) => groupStateAt(plan, g, t));
      else gs = groupLights(n, cs.activeGroup, cs.phase === 'green' ? 'green' : cs.phase === 'yellow' ? 'yellow' : 'red');
      const gi = gs.indexOf(LIGHT_GREEN);
      const yi = gs.indexOf(LIGHT_YELLOW);
      const activeGroup = manualActive ? cs.manualGroup : gi >= 0 ? gi : yi >= 0 ? yi : cs.activeGroup;
      const groups: SignalGroupView[] = ctrl.groups.map((phaseIds, g) => ({
        phaseIds: [...phaseIds],
        state: gs[g]!,
        pressure: groupPressure(sn, groupMoves[ci]![g]!, counts),
        waitS: cs.waitS[g] ?? 0,
      }));
      return {
        id: ctrl.id, nodes: [...ctrl.nodes], groups,
        cycleS: plan.cycleS, offsetS: plan.offsetS, greensS: [...plan.greensS],
        activeGroup, manualRemainingS: manualActive ? cs.manualEndS - t : null,
      };
    });
    return { mode, controllers, wave: { targetSpeedMs: system.axis.targetSpeedMs, controllers: system.axis.controllers.map((e) => ({ ...e })) } };
  };

  return {
    system,
    get mode() {
      return mode;
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      if (next !== 'fixed') states.forEach((_, ci) => initMachine(ci, lastTime, true));
    },
    setPhase,
    update,
    view,
    maxGroupWaitS: () => states.reduce((m, s) => Math.max(m, s.maxWaitS), 0),
  };
}
```

Nối vào engine — `packages/sim/src/engine/sim.ts` (thay toàn bộ):

```ts
import type { NetworkData, SignalMode, SignalView, SimKpi } from '@smtf/shared';
import { compileDemand, type Demand } from '../demand/demand.ts';
import type { Scenario } from '../demand/scenario.ts';
import { kpiOf, updateKpi } from '../metrics/kpi.ts';
import { createSignalRuntime, type SignalRuntime } from '../signals/runtime.ts';
import { buildSignalSystem, type SignalSystem } from '../signals/system.ts';
import { compileNetwork, type SimNetwork } from './network.ts';
import { DT } from './params.ts';
import { prefill } from './prefill.ts';
import { generateArrivals, initArrivals, insertPending } from './spawner.ts';
import { stateHash } from './state-hash.ts';
import { createState, pendingCount, type SimState } from './state.ts';
import { stepSim } from './step.ts';

export interface SimOptions {
  network: NetworkData; scenario: Scenario; seed: number; warmStart?: boolean;
  signalMode?: SignalMode; // M4: mặc định 'fixed' (Webster có làn sóng xanh)
}

export interface SimCounters {
  timeS: number; steps: number; active: number; pending: number; spawned: number; arrived: number; avgTripS: number | null;
  kpi: SimKpi;
}

export interface Sim {
  readonly net: SimNetwork;
  readonly demand: Demand;
  readonly signals: SignalSystem;
  readonly state: SimState;
  readonly runtime: SignalRuntime;
  step(n?: number): void;
  hash(): string;
  counters(): SimCounters;
  setSignalMode(mode: SignalMode): void;
  setPhase(node: string, phaseId: string, durationS: number): void;
  signalView(): SignalView;
}

export function createSim(o: SimOptions): Sim {
  const net = compileNetwork(o.network);
  const demand = compileDemand(net, o.scenario);
  const signals = buildSignalSystem(net, demand.movementFlowPcuh);
  const runtime = createSignalRuntime(net, demand.routes, signals, o.signalMode ?? 'fixed');
  const state = createState(net, o.seed, demand.streams.length);
  initArrivals(state, demand);
  if (o.warmStart !== false) prefill(net, state, demand, o.scenario.warmStartVehicles);

  const stepOnce = (): void => {
    generateArrivals(state, demand, state.time + DT);
    insertPending(net, state);
    runtime.update(state);
    stepSim(net, state, demand.routes, signals.moveState);
    updateKpi(state);
  };

  return {
    net, demand, signals, state, runtime,
    step(n = 1) {
      if (!Number.isInteger(n) || n < 1) throw new Error(`Số bước phải nguyên ≥ 1, nhận ${n}`);
      for (let k = 0; k < n; k++) stepOnce();
    },
    hash: () => stateHash(state),
    counters: () => ({
      timeS: state.time, steps: state.steps, active: state.store.count, pending: pendingCount(state),
      spawned: state.spawned, arrived: state.arrived, avgTripS: state.arrived > 0 ? state.tripTimeSum / state.arrived : null,
      kpi: kpiOf(state),
    }),
    setSignalMode: (mode) => runtime.setMode(mode),
    setPhase: (node, phaseId, durationS) => runtime.setPhase(node, phaseId, durationS, state.time),
    signalView: () => runtime.view(state),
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
export * from './signals/green-wave.ts';
export * from './signals/signal-params.ts';
export * from './signals/detect.ts';
export * from './signals/pressure.ts';
export * from './signals/runtime.ts';
export * from './signals/system.ts';
export * from './metrics/kpi.ts';
export * from './bench/perf.ts';
export * from './host/sim-host.ts';
export { makeGridNetwork, type GridOptions } from './testing/grid-network.ts';
```

Web state — `apps/web/src/sim/sim-state.ts` (thay toàn bộ):

```ts
import type { ScenarioInfo, ScenarioSummary, SignalView, SimEvent, SimStats } from '@smtf/shared';

// Trạng thái UI của mô phỏng và hàm chuyển trạng thái thuần (store Zustand chỉ bọc hàm này).
// Ảnh chụp 10 Hz KHÔNG đi qua store để tránh render lại React; chúng vào FramePair riêng.
export type SimStatus = 'starting' | 'ready' | 'running' | 'paused' | 'crashed';

export interface SimUiState {
  status: SimStatus;
  scenarios: ScenarioSummary[];
  scenario: ScenarioInfo | null;
  stats: SimStats | null;
  signals: SignalView | null; // M4: trạng thái đèn cho vòng pha, áp lực, biểu đồ làn sóng xanh
  lastError: { code: string; message: string } | null;
  crashMessage: string | null;
}

export const INITIAL_SIM_STATE: SimUiState = {
  status: 'starting', scenarios: [], scenario: null, stats: null, signals: null, lastError: null, crashMessage: null,
};

export function reduceSimEvent(s: SimUiState, ev: SimEvent): SimUiState {
  switch (ev.type) {
    case 'ready':
      return { ...s, status: s.status === 'starting' ? 'ready' : s.status, scenarios: ev.scenarios };
    case 'scenarioLoaded':
      return { ...s, status: 'paused', scenario: ev.info, stats: null, signals: null, lastError: null };
    case 'stats':
      return { ...s, stats: ev.stats, status: ev.stats.running ? 'running' : 'paused' };
    case 'signals':
      return { ...s, signals: ev.view };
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

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/shared packages/sim && pnpm typecheck && pnpm lint`
Mong đợi: `kpi.test.ts` 5 test PASS, `pressure.test.ts` 6 test PASS, `runtime.test.ts` 11 test PASS (gồm test thuộc tính 6 seed max-pressure không vượt trần chờ 90 s và ca ép chờ chạm đúng 90,0 s); toàn bộ test `packages/shared` và `packages/sim` PASS; typecheck và lint sạch (web cũng qua kiểu nhờ nhánh `signals`).

- [ ] **Bước 5: Commit**

```bash
git add packages/shared/src packages/sim/src apps/web/src/sim/sim-state.ts
git commit -m "M4: hợp đồng shared, KPI, runtime đèn cảm ứng/max-pressure, điều khiển tay và nối vào createSim"
```

---

### Task 3: `sim-host`: lệnh `setSignalMode`/`setPhase`, sự kiện `signals`, KPI trong `stats`; cập nhật e2e hợp đồng

**Tệp:**
- Sửa: `packages/sim/src/host/sim-host.ts`, `packages/sim/src/host/sim-host.test.ts`, `apps/web/e2e/sim-contract.spec.ts`
- Test: `packages/sim/src/host/sim-host.test.ts`, `apps/web/e2e/sim-contract.spec.ts`

**Giao diện:**
- Dùng: `Sim.setSignalMode`, `Sim.setPhase`, `Sim.signalView`, `SimCounters.kpi`, `SimEvent` có `signals` (`{ type: 'signals'; view: SignalView }`).
- Tạo ra:
  - `run` nhánh `setSignalMode`: cần kịch bản (`need()`), đổi chế độ, gửi `stats` + `signals`, trả `ack`. Thiếu kịch bản → `NO_SCENARIO`.
  - `run` nhánh `setPhase`: cần kịch bản; gọi `s.setPhase(node, phaseId, durationS)`; lỗi kiểm pha/nút/thời lượng đổi thành `HostError('BAD_ARGUMENT', thông báo tiếng Việt)`; hợp lệ → gửi `stats` + `signals`, trả `ack`.
  - `postStats(s)` gửi `stats` kèm `kpi: c.kpi` rồi gửi sự kiện `signals` với `view: s.signalView()` (mọi thời điểm M2 gửi stats: nạp kịch bản, mỗi 10 nhịp khi chạy, pause, step, đổi tốc độ, đổi chế độ, ép pha).
  - `LATER` bỏ `setSignalMode`, `setPhase`; các lệnh M3/M5 vẫn `NOT_IMPLEMENTED`.
- `apps/web/e2e/sim-contract.spec.ts` cập nhật kỳ vọng: `setSignalMode` trên `trua` → `ack`; `setPhase` với nút/pha giả `x`/`x:A` → `BAD_ARGUMENT` (không còn `NOT_IMPLEMENTED`).

- [ ] **Bước 1: Viết test hỏng**

`packages/sim/src/host/sim-host.test.ts` (thay toàn bộ; thêm `setSignalMode`, `setPhase` vào `IMPLEMENTED` và 3 ca M4):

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
const IMPLEMENTED: SimCommandType[] = ['setScenario', 'setSignalMode', 'setPhase', 'play', 'pause', 'step', 'setSpeed'];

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
    let matched = 0;
    for (let k = 0, i = 0; i < s.cap; i++) {
      if (!s.alive[i]) continue;
      expect(buf[k]).toBe(s.id[i]);
      expect(buf[k + 4]).toBe(s.cls[i]);
      const g = sim.net.geom[s.edge[i]!]!;
      const heading = buf[k + 3]!;
      if (Math.abs(heading) < 0.01) {
        matched++;
        expect(buf[k + 2]!).toBeLessThan(g.ys[0]!); // hướng Đông
      }
      k += SNAPSHOT_STRIDE;
    }
    expect(matched).toBeGreaterThan(0);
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

  it('play ở 1× và 5×: 100 nhịp × 100 ms cho đúng thời gian sim', () => {
    for (const [speed, expected] of [[1, 10], [5, 50]] as const) {
      const { send, of, clock } = setup();
      send(SAMPLE.setScenario);
      if (speed !== 1) send({ type: 'setSpeed', speed });
      send({ type: 'play' });
      clock.advance(100 * 100);
      expect(of('stats').at(-1)!.stats.simTimeS).toBeCloseTo(expected, 0);
    }
  });

  it('không gửi ảnh chụp trùng simTimeS khi nhịp không chạy bước nào (1×)', () => {
    const { send, of, events, clock } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'play' });
    clock.advance(1000);
    const snaps = events.map((e) => e.ev).filter((e): e is Extract<SimEvent, { type: 'snapshot' }> => e.type === 'snapshot');
    expect(snaps.map((e) => e.simTimeS)).toEqual([0, 0.5, 1]);
    expect(of('stats').at(-1)!.stats.simTimeS).toBe(1);
  });

  it('lỗi trong vòng chạy: dừng, gửi error INTERNAL và stats running=false', () => {
    const events: Array<{ ev: SimEvent; transfer: ArrayBuffer[] }> = [];
    const base = fakeClock();
    let broken = false;
    const clock: HostClock = {
      now: () => {
        if (broken) throw new Error('đồng hồ hỏng');
        return base.now();
      },
      every: (ms, fn) => base.every(ms, fn),
    };
    const host = createSimHost({ scenarios: [{ id: 'luoi', name: 'Lưới', network, scenario }], post: (ev, transfer) => events.push({ ev, transfer }), clock });
    host.handle({ reqId: 1, cmd: SAMPLE.setScenario });
    host.handle({ reqId: 2, cmd: { type: 'play' } });
    broken = true;
    base.advance(100);
    const evs = events.map((e) => e.ev);
    expect(evs.some((e) => e.type === 'error' && e.reqId === null && e.code === 'INTERNAL')).toBe(true);
    const stats = evs.filter((e): e is Extract<SimEvent, { type: 'stats' }> => e.type === 'stats').at(-1)!;
    expect(stats.stats.running).toBe(false);
  });

  it('capacityX là số hữu hạn dương khi tính cả thời gian gửi ảnh chụp', () => {
    const base = fakeClock();
    let workMs = 0;
    const events: Array<{ ev: SimEvent; transfer: ArrayBuffer[] }> = [];
    const clock: HostClock = { now: () => base.now() + workMs, every: (ms, fn) => base.every(ms, fn) };
    const host = createSimHost({
      scenarios: [{ id: 'luoi', name: 'Lưới', network, scenario }],
      post: (ev, transfer) => {
        if (ev.type === 'snapshot') workMs += 1;
        events.push({ ev, transfer });
      },
      clock,
    });
    host.handle({ reqId: 1, cmd: SAMPLE.setScenario });
    host.handle({ reqId: 2, cmd: { type: 'setSpeed', speed: 10 } });
    host.handle({ reqId: 3, cmd: { type: 'play' } });
    base.advance(1000);
    const stats = events.map((e) => e.ev).filter((e): e is Extract<SimEvent, { type: 'stats' }> => e.type === 'stats').at(-1)!.stats;
    expect(stats.capacityX).not.toBeNull();
    expect(Number.isFinite(stats.capacityX!)).toBe(true);
    expect(stats.capacityX!).toBeGreaterThan(0);
  });

  it('step khi đang chạy thì tạm dừng rồi chạy đúng số bước', () => {
    const { send, of, clock } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'play' });
    clock.advance(1000);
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

  it('stats có kpi; mỗi lần gửi stats kèm sự kiện signals', () => {
    const { send, of } = setup();
    send(SAMPLE.setScenario);
    send({ type: 'step', count: 4 });
    const st = of('stats').at(-1)!.stats;
    expect(st.kpi).toMatchObject({ maxQueue: expect.any(Number), avoidedJams: 0 });
    const view = of('signals').at(-1)!.view;
    expect(view.mode).toBe('fixed');
    expect(view.controllers).toHaveLength(9);
    expect(view.wave.controllers).toEqual([]);
  });

  it('setSignalMode đổi chế độ và gửi signals mới; chưa nạp kịch bản thì NO_SCENARIO', () => {
    const { send, of } = setup();
    expect(send({ type: 'setSignalMode', mode: 'actuated' })).toMatchObject({ code: 'NO_SCENARIO' });
    send(SAMPLE.setScenario);
    expect(send({ type: 'setSignalMode', mode: 'max-pressure' })).toMatchObject({ type: 'ack', cmd: 'setSignalMode' });
    expect(of('signals').at(-1)!.view.mode).toBe('max-pressure');
    send({ type: 'setSignalMode', mode: 'actuated' });
    expect(of('signals').at(-1)!.view.mode).toBe('actuated');
  });

  it('setPhase ghi đè pha có thời hạn; pha/nút sai trả BAD_ARGUMENT', () => {
    const { send, of } = setup();
    expect(send({ type: 'setPhase', node: 'g1_1', phaseId: 'g1_1:A', durationS: 10 })).toMatchObject({ code: 'NO_SCENARIO' });
    send(SAMPLE.setScenario);
    expect(send({ type: 'setPhase', node: 'g1_1', phaseId: 'g1_1:A', durationS: 12 })).toMatchObject({ type: 'ack', cmd: 'setPhase' });
    const c = of('signals').at(-1)!.view.controllers.find((x) => x.id === 'c:g1_1')!;
    expect(c.manualRemainingS).toBe(12);
    expect(c.groups[0]!.phaseIds).toContain('g1_1:A');
    expect(c.groups[0]!.state).toBe(2);
    const badPhase = send({ type: 'setPhase', node: 'g1_1', phaseId: 'g1_1:Z', durationS: 12 });
    expect(badPhase).toMatchObject({ type: 'error', cmd: 'setPhase', code: 'BAD_ARGUMENT' });
    if (badPhase.type === 'error') expect(badPhase.message).toContain('Không có pha');
    expect(send({ type: 'setPhase', node: 'g0_0', phaseId: 'g1_1:A', durationS: 12 })).toMatchObject({ code: 'BAD_ARGUMENT' });
  });
});
```

`apps/web/e2e/sim-contract.spec.ts` (thay toàn bộ; cập nhật mảng kỳ vọng):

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
    'ack', 'BAD_ARGUMENT', 'NOT_IMPLEMENTED', 'NOT_IMPLEMENTED', 'NOT_IMPLEMENTED',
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

test('Worker treo im lặng: watchdog báo lỗi, "Chạy lại từ seed" nạp lại đúng seed và hash', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await open(page);
  expect(await sendAll(page, [{ type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 5 }])).toEqual(['ack']);
  await page.waitForFunction(() => window.__smtfSim!.state().stats !== null);
  const hashBefore = await page.evaluate(() => window.__smtfSim!.state().stats!.hash);
  await page.getByTestId('sim-play').click();
  await page.waitForFunction(() => window.__smtfSim!.state().status === 'running');
  // Giết Worker không phát sự kiện error (như treo/hết bộ nhớ): chỉ watchdog phát hiện được.
  await page.evaluate(() => window.__smtfSim!.crashWorker());
  const alert = page.getByTestId('sim-crash');
  await expect(alert).toBeVisible({ timeout: 10_000 });
  await expect(alert).toContainText('Worker không phản hồi');
  await page.getByRole('button', { name: 'Chạy lại từ seed' }).click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400', { timeout: 15_000 });
  await expect.poll(async () => (await page.getByTestId('stat-hash').innerText()).trim(), { timeout: 15_000 }).toBe(hashBefore);
  await expect(alert).toBeHidden();
  expect(await page.evaluate(() => window.__smtfSim!.state().scenario?.seed)).toBe(5);
  expect(errors).toEqual([]);
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run packages/sim/src/host/sim-host.test.ts`
Mong đợi: FAIL — `setSignalMode`/`setPhase` còn trả `NOT_IMPLEMENTED`, thiếu `stats.kpi` và sự kiện `signals`.

- [ ] **Bước 3: Viết mã**

`packages/sim/src/host/sim-host.ts` (thay toàn bộ):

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
  closeEdge: 'M3', openEdge: 'M3', setGuidanceShare: 'M3',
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
      avgTripS: c.avgTripS, capacityX: last.capacityX, achievedX: last.achievedX, speed, running: stopTimer !== null,
      hash: s.hash(), kpi: c.kpi,
    } }, []);
    deps.post({ type: 'signals', view: s.signalView() }, []);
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
      debt = Math.min(debt - steps * DT, DT * Math.max(1, nominal));
      const t0 = deps.clock.now();
      if (steps > 0) {
        s.step(steps);
        postSnapshot(s);
      }
      win.computeMs += deps.clock.now() - t0;
      win.wallMs += wall;
      win.simS += steps * DT;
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
      postStats(s);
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
      case 'setSignalMode': {
        const s = need();
        s.setSignalMode(cmd.mode);
        postStats(s);
        return;
      }
      case 'setPhase': {
        const s = need();
        try {
          s.setPhase(cmd.node, cmd.phaseId, cmd.durationS);
        } catch (err) {
          throw new HostError('BAD_ARGUMENT', (err as Error).message);
        }
        postStats(s);
        return;
      }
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

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run packages/sim/src/host/sim-host.test.ts && pnpm typecheck && pnpm lint`
Mong đợi: `sim-host.test.ts` 16 test PASS; typecheck, lint sạch. E2E hợp đồng sẽ chạy ở Task 7 (cùng build web).

- [ ] **Bước 5: Commit**

```bash
git add packages/sim/src/host apps/web/e2e/sim-contract.spec.ts
git commit -m "M4: sim host nhận setSignalMode, setPhase và gửi sự kiện signals, KPI"
```

---

### Task 4: Gói `@smtf/bench` — thống kê t-Student, chạy mẫu, tổng hợp KPI, test

**Tệp:**
- Tạo: `apps/bench/package.json`, `apps/bench/tsconfig.json`, `apps/bench/src/stats.ts`, `apps/bench/src/stats.test.ts`, `apps/bench/src/harness.ts`, `apps/bench/src/harness.test.ts`, `apps/bench/src/report.ts`, `apps/bench/src/report.test.ts`, `apps/bench/src/run.ts`, `apps/bench/src/index.ts`
- Sửa: `vitest.config.ts`, `pnpm-lock.yaml` (do `pnpm install`)
- Test: `apps/bench/src/stats.test.ts`, `apps/bench/src/harness.test.ts`, `apps/bench/src/report.test.ts`

**Giao diện:**
- Dùng: `createSim`, `DT`, `Scenario`, `parseScenario`, `GATES`, `makeGridNetwork` (`@smtf/sim`); `NetworkData`, `SimKpi` (`@smtf/shared`); `loadNetwork` (chỉ CLI ở Task 5).
- Tạo ra:
  - `stats.ts`: `interface Ci95 { mean; halfWidth; low; high; n; sd }`, `tCritical95(df)` (bảng hai phía 95% cho df 1..30, nội suy bậc cho df > 30), `meanCi95(values)` (t-Student, ném lỗi nếu n < 2 hoặc mẫu không hữu hạn).
  - `harness.ts`: `BENCH_MODES = ['fixed', 'actuated', 'max-pressure']`, `type BenchMode`, `interface Sample extends SimKpi { avgTripS }`, `runOnce({ network, scenario, mode, seed, simSeconds })` (chạy `createSim` với `signalMode`, bước `round(simSeconds / DT)`, trả KPI + `avgTripS`; xe né kẹt lấy từ `SimKpi.avoidedJams = 0` khi chưa có M3).
  - `report.ts`: `KPI_KEYS`, `KPI_LABELS`, `interface ModeSummary`, `ScenarioSummary`, `summarizeMode`, `summarizeScenario`, `smartBeatsBaseline(s, smart='max-pressure', baseline='fixed')` (cận trên KTC 95% của thông minh < cận dưới của cơ sở), `formatReport(summaries, { seeds, simSeconds })` tiếng Việt, số vi-VN.
  - `run.ts`: `ScenarioInput`, `BenchConfig { seeds; simSeconds; modes; onProgress? }`, `BenchResult { summaries; raw }`, `runBenchmark(network, scenarios, cfg)` chạy mỗi chế độ × mọi seed × mọi kịch bản.
  - `package.json` của `@smtf/bench` có script `bench`/`bench:check` trỏ tới `src/cli.ts` (tạo ở Task 5; test/typecheck của Task 4 không gọi CLI).
- `vitest.config.ts` thêm project `bench`: `include: ['apps/bench/src/**/*.test.ts']`, `environment: 'node'`.

- [ ] **Bước 1: Viết test hỏng**

`apps/bench/src/stats.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { meanCi95, tCritical95 } from './stats.ts';

describe('tCritical95', () => {
  it('khớp bảng t hai phía 95% cho các bậc tự do thường dùng', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(tCritical95)).toEqual([12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228]);
    expect(tCritical95(30)).toBe(2.042);
    expect(tCritical95(60)).toBe(2);
    expect(tCritical95(200)).toBe(1.96);
    expect(() => tCritical95(0)).toThrow('Bậc tự do');
    expect(() => tCritical95(1.5)).toThrow('Bậc tự do');
  });
});

describe('meanCi95', () => {
  it('tính tay: [10, 12, 14] → trung bình 12, sd 2, nửa rộng 4,303 × 2 / √3', () => {
    const ci = meanCi95([10, 12, 14]);
    const hw = 4.303 * 2 / Math.sqrt(3);
    expect(ci.mean).toBe(12);
    expect(ci.sd).toBeCloseTo(2, 12);
    expect(ci.n).toBe(3);
    expect(ci.halfWidth).toBeCloseTo(hw, 12);
    expect(ci.low).toBeCloseTo(12 - hw, 12);
    expect(ci.high).toBeCloseTo(12 + hw, 12);
  });

  it('dữ liệu giống nhau cho nửa rộng 0; n = 10 dùng t(9) = 2,262', () => {
    expect(meanCi95([5, 5, 5, 5]).halfWidth).toBe(0);
    const xs = [9, 11, 9, 11, 9, 11, 9, 11, 9, 11];
    const ci = meanCi95(xs);
    expect(ci.mean).toBe(10);
    expect(ci.sd).toBeCloseTo(Math.sqrt(10 / 9), 12);
    expect(ci.halfWidth).toBeCloseTo(2.262 * Math.sqrt(10 / 9) / Math.sqrt(10), 12);
  });

  it('từ chối mẫu quá ít hoặc không hữu hạn', () => {
    expect(() => meanCi95([1])).toThrow('ít nhất 2');
    expect(() => meanCi95([1, NaN])).toThrow('không hữu hạn');
  });
});
```

`apps/bench/src/harness.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseScenario, GATES, makeGridNetwork } from '@smtf/sim';
import { BENCH_MODES, runOnce } from './harness.ts';

const grid = makeGridNetwork({ cols: 2, rows: 2, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const scenario = parseScenario({
  id: 'luoi-bench', name: 'Lưới bench', description: 'Thử benchmark', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 150 }))),
  closedStreets: [], warmStartVehicles: 30,
});

describe('runOnce', () => {
  it('ba chế độ đều cho KPI hữu hạn, xe né kẹt = 0 khi chưa có M3', () => {
    expect(BENCH_MODES).toEqual(['fixed', 'actuated', 'max-pressure']);
    for (const mode of BENCH_MODES) {
      const s = runOnce({ network: grid, scenario, mode, seed: 3, simSeconds: 60 });
      expect(s.avgWaitS).not.toBeNull();
      expect(s.avgWaitS!).toBeGreaterThanOrEqual(0);
      expect(s.maxQueue).toBeGreaterThanOrEqual(0);
      expect(s.throughputPcuPerMin).toBeGreaterThan(0);
      expect(s.avgTripS).not.toBeNull();
      expect(s.avoidedJams).toBe(0);
    }
  });

  it('cùng seed cùng kết quả; khác chế độ thì có thể khác', () => {
    const a = runOnce({ network: grid, scenario, mode: 'max-pressure', seed: 5, simSeconds: 60 });
    const b = runOnce({ network: grid, scenario, mode: 'max-pressure', seed: 5, simSeconds: 60 });
    expect(b).toEqual(a);
    const c = runOnce({ network: grid, scenario, mode: 'fixed', seed: 5, simSeconds: 60 });
    expect(typeof c.avgWaitS).toBe('number');
  });

  it('từ chối seed hoặc thời gian sai', () => {
    expect(() => runOnce({ network: grid, scenario, mode: 'fixed', seed: -1, simSeconds: 60 })).toThrow('Seed');
    expect(() => runOnce({ network: grid, scenario, mode: 'fixed', seed: 1, simSeconds: 0 })).toThrow('Thời gian');
  });
});
```

`apps/bench/src/report.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { Sample } from './harness.ts';
import { formatReport, KPI_KEYS, smartBeatsBaseline, summarizeScenario } from './report.ts';
import { runBenchmark } from './run.ts';
import { parseScenario, GATES, makeGridNetwork } from '@smtf/sim';

const sample = (avgWaitS: number): Sample => ({
  avgWaitS, maxQueue: 10, throughputPcuPerMin: 50, avgTripS: 100, avoidedJams: 0,
});

describe('tổng hợp KPI và tiêu chí thắng', () => {
  it('mỗi chế độ có đủ 5 KPI trung bình ± nửa rộng; chênh rõ thì thắng, chồng nhau thì không', () => {
    const win = summarizeScenario('thu', 'Thử', [
      { mode: 'fixed' as const, samples: [20, 21, 22, 20, 21] },
      { mode: 'max-pressure' as const, samples: [10, 11, 10, 11, 10] },
    ].map((x) => ({ mode: x.mode, samples: x.samples.map(sample) })));
    expect(win.modes).toHaveLength(2);
    expect(Object.keys(win.modes[0]!.kpi).sort()).toEqual([...KPI_KEYS].sort());
    expect(smartBeatsBaseline(win)).toBe(true);
    expect(formatReport([win], { seeds: 5, simSeconds: 900 })).toContain('max-pressure THẮNG fixed');

    const overlap = summarizeScenario('thu', 'Thử', [
      { mode: 'fixed' as const, samples: [10, 15, 20].map(sample) },
      { mode: 'max-pressure' as const, samples: [9, 13, 18].map(sample) },
    ]);
    expect(smartBeatsBaseline(overlap)).toBe(false);
    expect(formatReport([overlap], { seeds: 3, simSeconds: 900 })).toContain('KHÔNG THẮNG');
  });

  it('thiếu chế độ thì không khẳng định thắng', () => {
    const s = summarizeScenario('thu', 'Thử', [{ mode: 'fixed' as const, samples: [1, 2].map(sample) }]);
    expect(smartBeatsBaseline(s)).toBe(false);
  });
});

describe('runBenchmark', () => {
  const grid = makeGridNetwork({ cols: 2, rows: 2, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
  const scenario = parseScenario({
    id: 'luoi', name: 'Lưới', description: 'Thử', source: 'giả định cho test',
    mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
    od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 120 }))),
    closedStreets: [], warmStartVehicles: 20,
  });

  it('chạy đủ chế độ × seed × kịch bản, báo tiến độ, đủ mẫu thô', () => {
    const progress: number[] = [];
    const r = runBenchmark(grid, [{ id: 'luoi', name: 'Lưới', scenario }], {
      seeds: [1, 2], simSeconds: 30, modes: ['fixed', 'max-pressure'],
      onProgress: (done) => progress.push(done),
    });
    expect(progress).toEqual([1, 2, 3, 4]);
    expect(r.raw).toHaveLength(4);
    expect(r.summaries).toHaveLength(1);
    expect(r.summaries[0]!.modes.map((m) => m.mode)).toEqual(['fixed', 'max-pressure']);
    expect(r.summaries[0]!.modes[0]!.runs).toBe(2);
  });

  it('từ chối cấu hình thiếu seed hoặc chế độ', () => {
    expect(() => runBenchmark(grid, [], { seeds: [1], simSeconds: 30, modes: ['fixed'] })).toThrow('2 seed');
    expect(() => runBenchmark(grid, [], { seeds: [1, 2], simSeconds: 30, modes: [] })).toThrow('chế độ');
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run apps/bench`
Mong đợi: FAIL, báo không tìm thấy `./stats.ts` (và project `bench` chưa có trong cấu hình nên trước hết sửa `vitest.config.ts` ở bước 3).

- [ ] **Bước 3: Viết mã**

`apps/bench/package.json`:

```json
{
  "name": "@smtf/bench",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "typecheck": "tsc -p tsconfig.json",
    "bench": "node src/cli.ts",
    "bench:check": "node src/cli.ts --check"
  },
  "dependencies": {
    "@smtf/network": "workspace:*",
    "@smtf/shared": "workspace:*",
    "@smtf/sim": "workspace:*"
  }
}
```

`apps/bench/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src"]
}
```

`apps/bench/src/stats.ts`:

```ts
// Thống kê cho benchmark (spec mục 5.6): trung bình + khoảng tin cậy 95% theo phân phối t-Student.
export interface Ci95 {
  mean: number;
  halfWidth: number;
  low: number;
  high: number;
  n: number;
  sd: number; // độ lệch chuẩn mẫu
}

// Giá trị t hai phía, mức 95%, theo bậc tự do 1..30.
const T95: readonly number[] = Object.freeze([
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086,
  2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
]);

export function tCritical95(df: number): number {
  if (!Number.isInteger(df) || df < 1) throw new Error(`Bậc tự do phải nguyên ≥ 1, nhận ${df}`);
  if (df <= 30) return T95[df - 1]!;
  if (df <= 40) return 2.021;
  if (df <= 60) return 2.0;
  if (df <= 120) return 1.98;
  return 1.96;
}

/** Trung bình mẫu và khoảng tin cậy 95% t-Student: mean ± t(df = n − 1) · sd / √n. */
export function meanCi95(values: readonly number[]): Ci95 {
  const n = values.length;
  if (n < 2) throw new Error(`Cần ít nhất 2 mẫu để tính khoảng tin cậy, nhận ${n}`);
  for (const v of values) if (!Number.isFinite(v)) throw new Error(`Mẫu không hữu hạn: ${v}`);
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const halfWidth = tCritical95(n - 1) * sd / Math.sqrt(n);
  return { mean, halfWidth, low: mean - halfWidth, high: mean + halfWidth, n, sd };
}
```

`apps/bench/src/harness.ts`:

```ts
import type { NetworkData, SimKpi } from '@smtf/shared';
import { DT, createSim, type Scenario } from '@smtf/sim';

// Một lần chạy benchmark: một chế độ đèn, một kịch bản, một seed, thời gian mô phỏng cố định.
export const BENCH_MODES = ['fixed', 'actuated', 'max-pressure'] as const;
export type BenchMode = (typeof BENCH_MODES)[number];

export interface Sample extends SimKpi {
  avgTripS: number | null;
}

export interface RunOnceOptions {
  network: NetworkData;
  scenario: Scenario;
  mode: BenchMode;
  seed: number;
  simSeconds: number;
}

export function runOnce(o: RunOnceOptions): Sample {
  if (!Number.isInteger(o.seed) || o.seed < 0) throw new Error(`Seed không hợp lệ: ${o.seed}`);
  if (!(o.simSeconds > 0)) throw new Error(`Thời gian mô phỏng phải > 0, nhận ${o.simSeconds}`);
  const sim = createSim({ network: o.network, scenario: o.scenario, seed: o.seed, signalMode: o.mode });
  sim.step(Math.round(o.simSeconds / DT));
  const c = sim.counters();
  return { ...c.kpi, avgTripS: c.avgTripS };
}
```

`apps/bench/src/report.ts`:

```ts
import type { BenchMode, Sample } from './harness.ts';
import { meanCi95, type Ci95 } from './stats.ts';

export type KpiKey = keyof Sample;

export const KPI_KEYS: readonly KpiKey[] = Object.freeze(['avgWaitS', 'maxQueue', 'throughputPcuPerMin', 'avgTripS', 'avoidedJams']);

export const KPI_LABELS: Readonly<Record<KpiKey, string>> = Object.freeze({
  avgWaitS: 'Thời gian chờ TB (s, xe đã đến)',
  maxQueue: 'Hàng đợi dài nhất (xe)',
  throughputPcuPerMin: 'Thông lượng (PCU/phút)',
  avgTripS: 'Thời gian chuyến TB (s)',
  avoidedJams: 'Xe né kẹt',
});

export interface ModeSummary {
  mode: BenchMode;
  runs: number;
  kpi: Record<KpiKey, Ci95>;
}

export interface ScenarioSummary {
  scenarioId: string;
  scenarioName: string;
  modes: ModeSummary[];
}

export function summarizeMode(mode: BenchMode, samples: readonly Sample[]): ModeSummary {
  if (samples.length === 0) throw new Error(`Không có mẫu cho chế độ ${mode}`);
  const kpi = {} as Record<KpiKey, Ci95>;
  for (const key of KPI_KEYS) {
    const values = samples.map((s) => s[key] ?? 0);
    kpi[key] = meanCi95(values);
  }
  return { mode, runs: samples.length, kpi };
}

export function summarizeScenario(
  scenarioId: string, scenarioName: string, byMode: ReadonlyArray<{ mode: BenchMode; samples: readonly Sample[] }>,
): ScenarioSummary {
  return { scenarioId, scenarioName, modes: byMode.map((m) => summarizeMode(m.mode, m.samples)) };
}

/** Chế độ thông minh thắng đường cơ sở về thời gian chờ: cận trên KTC 95% (thông minh) < cận dưới (cơ sở). */
export function smartBeatsBaseline(s: ScenarioSummary, smart: BenchMode = 'max-pressure', baseline: BenchMode = 'fixed'): boolean {
  const a = s.modes.find((m) => m.mode === smart);
  const b = s.modes.find((m) => m.mode === baseline);
  if (!a || !b) return false;
  return a.kpi.avgWaitS.high < b.kpi.avgWaitS.low;
}

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function formatReport(summaries: readonly ScenarioSummary[], meta: { seeds: number; simSeconds: number }): string {
  const lines: string[] = [];
  lines.push(`Benchmark đèn tín hiệu: ${meta.seeds} seed × ${meta.simSeconds} s mô phỏng mỗi lần chạy, KTC 95% t-Student (trung bình ± nửa rộng)`);
  for (const s of summaries) {
    lines.push('');
    lines.push(`Kịch bản: ${s.scenarioName} (${s.scenarioId})`);
    for (const m of s.modes) {
      lines.push(`  ${m.mode} (${m.runs} lần chạy)`);
      for (const key of KPI_KEYS) {
        const c = m.kpi[key];
        lines.push(`    ${KPI_LABELS[key]}: ${fmt.format(c.mean)} ± ${fmt.format(c.halfWidth)}  [${fmt.format(c.low)}, ${fmt.format(c.high)}]`);
      }
    }
    const win = smartBeatsBaseline(s);
    lines.push(`  Kết luận: max-pressure ${win ? 'THẮNG' : 'KHÔNG THẮNG'} fixed về thời gian chờ (KTC 95% ${win ? 'không chồng nhau' : 'chồng nhau'})`);
  }
  return lines.join('\n');
}
```

`apps/bench/src/run.ts`:

```ts
import type { NetworkData } from '@smtf/shared';
import type { Scenario } from '@smtf/sim';
import { runOnce, type BenchMode, type Sample } from './harness.ts';
import { summarizeScenario, type ScenarioSummary } from './report.ts';

export interface ScenarioInput { id: string; name: string; scenario: Scenario }
export interface BenchConfig {
  seeds: readonly number[];
  simSeconds: number;
  modes: readonly BenchMode[];
  onProgress?: (done: number, total: number, scenarioId: string, mode: BenchMode, seed: number) => void;
}

export interface BenchResult { summaries: ScenarioSummary[]; raw: Array<{ scenarioId: string; mode: BenchMode; seed: number; sample: Sample }> }

/** Chạy mỗi chế độ trên mọi seed × mọi kịch bản (spec mục 5.6), tổng hợp KPI kèm KTC 95%. */
export function runBenchmark(network: NetworkData, scenarios: readonly ScenarioInput[], cfg: BenchConfig): BenchResult {
  if (cfg.seeds.length < 2) throw new Error('Benchmark cần ít nhất 2 seed để tính khoảng tin cậy');
  if (cfg.modes.length === 0) throw new Error('Benchmark cần ít nhất một chế độ đèn');
  const raw: BenchResult['raw'] = [];
  const summaries: ScenarioSummary[] = [];
  const total = scenarios.length * cfg.modes.length * cfg.seeds.length;
  let done = 0;
  for (const sc of scenarios) {
    const byMode = cfg.modes.map((mode) => {
      const samples = cfg.seeds.map((seed) => {
        const sample = runOnce({ network, scenario: sc.scenario, mode, seed, simSeconds: cfg.simSeconds });
        raw.push({ scenarioId: sc.id, mode, seed, sample });
        done++;
        cfg.onProgress?.(done, total, sc.id, mode, seed);
        return sample;
      });
      return { mode, samples };
    });
    summaries.push(summarizeScenario(sc.id, sc.name, byMode));
  }
  return { summaries, raw };
}
```

`apps/bench/src/index.ts`:

```ts
export * from './stats.ts';
export * from './harness.ts';
export * from './report.ts';
export * from './run.ts';
```

`vitest.config.ts` (thay toàn bộ; thêm project `bench`):

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'packages', include: ['packages/*/src/**/*.test.ts'], environment: 'node' } },
      { test: { name: 'web', include: ['apps/web/src/**/*.test.{ts,tsx}'], environment: 'node' } },
      { test: { name: 'bench', include: ['apps/bench/src/**/*.test.ts'], environment: 'node' } },
    ],
  },
});
```

Chạy `pnpm install` để pnpm ghi importer `apps/bench` vào `pnpm-lock.yaml` (chỉ dùng workspace, không thêm dependency ngoài).

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run apps/bench && pnpm typecheck && pnpm lint`
Mong đợi: 3 tệp test PASS — `stats.test.ts` 4, `harness.test.ts` 3, `report.test.ts` 4 (tổng 11 test); typecheck (gồm `@smtf/bench`) và lint sạch.

- [ ] **Bước 5: Commit**

```bash
git add apps/bench vitest.config.ts pnpm-lock.yaml
git commit -m "M4: gói @smtf/bench — thống kê t-Student, chạy mẫu, tổng hợp KPI và điều kiện thắng"
```

---

### Task 5: CLI benchmark và bản rút gọn trong `pnpm check`

**Tệp:**
- Tạo: `apps/bench/src/cli.ts`
- Sửa: `package.json` (gốc)
- Kiểm: chính `pnpm bench:check` (chạy benchmark thật, tự khẳng định tiêu chí M4) và `pnpm bench` (bản đủ).

**Giao diện:**
- Dùng: `runBenchmark`, `formatReport`, `smartBeatsBaseline`, `BENCH_MODES`, `parseScenario`, `loadNetwork`.
- Tạo ra:
  - `apps/bench/src/cli.ts`: đọc `data/hoan-kiem/network.json` + 3 kịch bản `sang-cao-diem`, `trua`, `toi-cuoi-tuan` (đường dẫn tương đối `../../../data/hoan-kiem/` từ `import.meta.url`); cờ `--check` (10 seed × 900 s — một nửa thời lượng bản đủ), `--seeds N` (mặc định 10, nguyên ≥ 2), `--sim-seconds S` (mặc định 1800, `--check` 900), `--json`, `--no-assert`. In bảng tiếng Việt kèm dòng `ĐẠT/KHÔNG ĐẠT tiêu chí max-pressure thắng Webster (KTC 95% không chồng nhau)` cho từng kịch bản; nếu có kịch bản không đạt và không `--no-assert` thì thoát mã 1. Tiến độ từng chế độ in ra stderr.
  - `package.json` gốc: thêm `"bench": "pnpm --filter @smtf/bench bench"`, `"bench:check": "pnpm --filter @smtf/bench bench:check"`; `check` thành `pnpm typecheck && pnpm lint && pnpm test && pnpm bench:check && pnpm build && pnpm test:e2e` (spec mục 10: bản rút gọn nằm trong cổng kiểm duy nhất).

- [ ] **Bước 1: Xác nhận thiếu CLI (đỏ)**

Chạy: `pnpm bench:check`
Mong đợi: FAIL — `Cannot find module .../apps/bench/src/cli.ts`.

- [ ] **Bước 2: Viết mã**

`apps/bench/src/cli.ts`:

```ts
import { readFileSync } from 'node:fs';
import { loadNetwork } from '@smtf/network';
import { parseScenario } from '@smtf/sim';
import { BENCH_MODES } from './harness.ts';
import { formatReport, smartBeatsBaseline } from './report.ts';
import { runBenchmark, type ScenarioInput } from './run.ts';

// CLI benchmark (spec mục 5.6): mỗi chế độ × 10 seed × 3 kịch bản, in KPI trung bình kèm KTC 95%.
// `--check`: bản rút gọn chạy trong `pnpm check`. Dùng: pnpm bench [--check] [--seeds N] [--sim-seconds S] [--json] [--no-assert]
const args = process.argv.slice(2);
const has = (flag: string): boolean => args.includes(flag);
const arg = (name: string, def: string): string => {
  const k = args.indexOf(`--${name}`);
  return k >= 0 && args[k + 1] !== undefined ? args[k + 1]! : def;
};
const positiveInt = (name: string, raw: string): number => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 2) throw new Error(`--${name} phải là số nguyên ≥ 2, nhận ${raw}`);
  return n;
};
const check = has('--check');
const seedsCount = positiveInt('seeds', arg('seeds', '10'));
const simSeconds = Number(arg('sim-seconds', check ? '900' : '1800')); // --check: 10 seed × 900 s (một nửa thời lượng bản đủ)
if (!(simSeconds > 0) || !Number.isFinite(simSeconds)) throw new Error(`--sim-seconds phải > 0, nhận ${arg('sim-seconds', '')}`);
const seeds = Array.from({ length: seedsCount }, (_, i) => i + 1);

const dir = new URL('../../../data/hoan-kiem/', import.meta.url);
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const network = loadNetwork(read('network.json'));
const scenarios: ScenarioInput[] = ['sang-cao-diem', 'trua', 'toi-cuoi-tuan'].map((id) => {
  const scenario = parseScenario(read(`scenarios/${id}.json`));
  return { id: scenario.id, name: scenario.name, scenario };
});

const t0 = performance.now();
const result = runBenchmark(network, scenarios, {
  seeds, simSeconds, modes: BENCH_MODES,
  onProgress: (done, total, scenarioId, mode) => {
    if (done % seeds.length === 0) console.error(`[${done}/${total}] ${scenarioId} × ${mode}`);
  },
});
const wallS = (performance.now() - t0) / 1000;

if (has('--json')) {
  console.log(JSON.stringify({ meta: { seeds: seedsCount, simSeconds, wallS, check }, summaries: result.summaries }, null, 2));
} else {
  console.log(formatReport(result.summaries, { seeds: seedsCount, simSeconds }));
  console.log(`\nThời gian chạy: ${wallS.toFixed(1)} s`);
  for (const s of result.summaries) {
    const win = smartBeatsBaseline(s);
    console.log(`  ${s.scenarioId}: ${win ? 'ĐẠT' : 'KHÔNG ĐẠT'} tiêu chí max-pressure thắng Webster (KTC 95% không chồng nhau)`);
  }
}
if (!has('--no-assert')) {
  const failed = result.summaries.filter((s) => !smartBeatsBaseline(s));
  if (failed.length > 0) {
    console.error(`KHÔNG ĐẠT tiêu chí M4 ở kịch bản: ${failed.map((s) => s.scenarioId).join(', ')}`);
    process.exit(1);
  }
}
```

`package.json` (thay toàn bộ):

```json
{
  "name": "smtf-hanoi",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@11.28.5",
  "engines": {
    "node": ">=24"
  },
  "scripts": {
    "typecheck": "pnpm -r --parallel typecheck",
    "lint": "eslint .",
    "test": "vitest run",
    "build": "pnpm -r build",
    "test:e2e": "pnpm --filter @smtf/web e2e",
    "smoke:node": "node scripts/smoke-node.ts",
    "check": "pnpm typecheck && pnpm lint && pnpm test && pnpm bench:check && pnpm build && pnpm test:e2e",
    "bench": "pnpm --filter @smtf/bench bench",
    "bench:check": "pnpm --filter @smtf/bench bench:check"
  },
  "devDependencies": {
    "@eslint/js": "^9.39.5",
    "@smtf/shared": "workspace:*",
    "@types/node": "^26.6.12",
    "eslint": "^9.39.5",
    "fast-check": "^5.0.1",
    "globals": "^17.15.0",
    "typescript": "~6.0.3",
    "typescript-eslint": "^8.76.0",
    "vitest": "^5.1.2"
  }
}
```

- [ ] **Bước 3: Chạy bản rút gọn và bản đầy đủ**

Chạy: `pnpm bench:check`
Mong đợi: exit 0, khoảng 17–19 s; cả 3 kịch bản `ĐẠT tiêu chí max-pressure thắng Webster (KTC 95% không chồng nhau)` (với 10 seed × 900 s: sáng `fixed [23,67; 28,07]` vs `max-pressure [17,95; 22,40]`, trưa `[14,66; 16,58]` vs `[10,34; 11,13]`, tối `[11,93; 13,95]` vs `[8,20; 8,74]`).

Chạy: `pnpm bench`
Mong đợi: exit 0, khoảng 45 s; bảng đầy đủ 10 seed × 1800 s × 3 chế độ × 3 kịch bản, cả 3 kịch bản ĐẠT. Số nguyên mẫu ghi ở mục "Số liệu benchmark thật"; worker ghi lại số thật của lần chạy mình.

- [ ] **Bước 4: Commit**

```bash
git add apps/bench/src/cli.ts package.json
git commit -m "M4: CLI benchmark, bản rút gọn trong pnpm check và điều kiện thắng tự kiểm"
```

---

### Task 6: Web nền — store dùng chung, trạng thái đèn, helper biểu đồ làn sóng và chênh lệch %

**Tệp:**
- Tạo: `apps/web/src/sim/sim-state-signals.test.ts`, `apps/web/src/sim/green-wave-chart.ts`, `apps/web/src/sim/green-wave-chart.test.ts`, `apps/web/src/compare/compare-kpi.ts`, `apps/web/src/compare/compare-kpi.test.ts`
- Sửa: `apps/web/src/sim/store.ts`
- Test: `apps/web/src/sim/sim-state-signals.test.ts`, `apps/web/src/sim/green-wave-chart.test.ts`, `apps/web/src/compare/compare-kpi.test.ts`

**Giao diện:**
- Dùng: `SignalView`, `SimEvent` (`@smtf/shared`); `INITIAL_SIM_STATE`, `reduceSimEvent`, `reduceCrash` (`sim-state.ts`); `createStore`, `StoreApi` (`zustand/vanilla`).
- Tạo ra:
  - `store.ts`: `createSimStore(): SimStoreApi` (cùng hành vi với `simStore` singleton, dùng cho hai bên So sánh); `simStore = createSimStore()`, `useSimStore` giữ nguyên.
  - `green-wave-chart.ts`: `GreenBand`, `WavePlan`, `wavePlans(signals)` (ghép `wave.controllers` với kế hoạch từng bộ điều khiển, xếp theo `distanceM`), `waveWindowS(plans)` (= `max(60, 2 × chu kỳ lớn nhất)`), `greenBands(cycleS, offsetS, greensS, group, windowS)` — các khoảng xanh tuyệt đối trong cửa sổ theo quy ước `(t + offset) mod C`; hằng `YELLOW_S = 3`, `ALL_RED_S = 1` khớp `params.ts` (không kéo `@smtf/sim` vào bundle chính).
  - `compare-kpi.ts`: `pctDiff(base, other)` = `(other − base)/|base| × 100` (null nếu thiếu số/0/NaN), `formatPct(v)` định dạng vi-VN có dấu `+`, null → `—`.
- Ghi chú: `sim-state-signals.test.ts` kiểm phần reducer `signals` đã thêm ở Task 2 (test hồi quy, xanh ngay); hai tệp test helper mới đỏ trước khi viết mã.

- [ ] **Bước 1: Viết test hỏng**

`apps/web/src/sim/sim-state-signals.test.ts`:

```ts
import type { SignalView } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { INITIAL_SIM_STATE, reduceSimEvent } from './sim-state.ts';

const view: SignalView = {
  mode: 'max-pressure',
  controllers: [{
    id: 'c:n1', nodes: ['n1'],
    groups: [
      { phaseIds: ['n1:A'], state: 2, pressure: 1.5, waitS: 0 },
      { phaseIds: ['n1:B'], state: 0, pressure: -0.5, waitS: 4 },
    ],
    cycleS: 30, offsetS: 0, greensS: [11, 11], activeGroup: 0, manualRemainingS: null,
  }],
  wave: { targetSpeedMs: 30 / 3.6, controllers: [{ controllerId: 'c:n1', distanceM: 0, axisGroup: 0, offsetS: 0 }] },
};

describe('reducer cho sự kiện signals (M4)', () => {
  it('lưu SignalView vào state; scenarioLoaded xoá view cũ', () => {
    let s = reduceSimEvent(INITIAL_SIM_STATE, { type: 'signals', view });
    expect(s.signals).toEqual(view);
    s = reduceSimEvent(s, { type: 'scenarioLoaded', info: { id: 'a', name: 'A', seed: 1, vehiclesPerHour: 10, signalControllers: 1, origin: [105.8, 21] } });
    expect(s.signals).toBeNull();
  });

  it('stats có kpi được giữ nguyên trong state', () => {
    const s = reduceSimEvent(INITIAL_SIM_STATE, {
      type: 'stats',
      stats: {
        simTimeS: 5, steps: 10, active: 3, pending: 0, spawned: 3, arrived: 1, avgTripS: 10,
        capacityX: null, achievedX: null, speed: 1, running: false, hash: 'abcd1234',
        kpi: { avgWaitS: 2.5, maxQueue: 4, throughputPcuPerMin: 12, avoidedJams: 0 },
      },
    });
    expect(s.stats?.kpi).toEqual({ avgWaitS: 2.5, maxQueue: 4, throughputPcuPerMin: 12, avoidedJams: 0 });
  });
});
```

`apps/web/src/sim/green-wave-chart.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { greenBands, waveWindowS } from './green-wave-chart.ts';

describe('greenBands', () => {
  it('kế hoạch 30 s, xanh [11, 11], lệch pha 0: nhóm 0 xanh 0–11, 30–41; nhóm 1 xanh 11+4 = 15–26, 45–56', () => {
    expect(greenBands(30, 0, [11, 11], 0, 60)).toEqual([{ startS: 0, endS: 11 }, { startS: 30, endS: 41 }]);
    expect(greenBands(30, 0, [11, 11], 1, 60)).toEqual([{ startS: 15, endS: 26 }, { startS: 45, endS: 56 }]);
  });

  it('lệch pha 5 s dịch dải xanh lên 5 s và cắt phần ngoài cửa sổ [0, windowS]', () => {
    expect(greenBands(30, 5, [11, 11], 0, 60)).toEqual([
      { startS: 0, endS: 6 }, { startS: 25, endS: 36 }, { startS: 55, endS: 60 },
    ]);
  });

  it('nhóm duy nhất luôn xanh; cửa sổ hoặc chu kỳ không hợp lệ trả rỗng', () => {
    expect(greenBands(30, 7, [11], 0, 20)).toEqual([{ startS: 0, endS: 20 }]);
    expect(greenBands(0, 0, [11, 11], 0, 60)).toEqual([]);
    expect(greenBands(30, 0, [11, 11], 0, 0)).toEqual([]);
    expect(greenBands(30, 0, [11, 0], 1, 60)).toEqual([]);
  });
});

describe('waveWindowS', () => {
  it('cửa sổ là 2 chu kỳ lớn nhất, tối thiểu 60 s', () => {
    const plan = (cycleS: number) => ({ id: 'x', distanceM: 0, axisGroup: 0, cycleS, offsetS: 0, greensS: [10, 10] });
    expect(waveWindowS([plan(30)])).toBe(60);
    expect(waveWindowS([plan(30), plan(21.3)])).toBe(60);
    expect(waveWindowS([plan(54.3)])).toBeCloseTo(108.6, 9);
  });
});
```

`apps/web/src/compare/compare-kpi.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { formatPct, pctDiff } from './compare-kpi.ts';

describe('pctDiff', () => {
  it('chênh lệch % của phải so với trái: 10 → 12 là +20%, 10 → 8 là −20%', () => {
    expect(pctDiff(10, 12)).toBeCloseTo(20, 12);
    expect(pctDiff(10, 8)).toBeCloseTo(-20, 12);
    expect(pctDiff(25.87, 20.18)).toBeCloseTo(-21.9946, 3);
  });

  it('thiếu số liệu, mẫu bằng 0 hoặc NaN trả null', () => {
    expect(pctDiff(null, 5)).toBeNull();
    expect(pctDiff(5, null)).toBeNull();
    expect(pctDiff(0, 5)).toBeNull();
    expect(pctDiff(undefined, 5)).toBeNull();
    expect(pctDiff(Number.NaN, 5)).toBeNull();
  });
});

describe('formatPct', () => {
  it('định dạng số Việt Nam có dấu +, số âm giữ dấu −, null thành gạch', () => {
    expect(formatPct(20)).toBe('+20%');
    expect(formatPct(-5.25)).toBe('-5,3%');
    expect(formatPct(0)).toBe('0%');
    expect(formatPct(null)).toBe('—');
  });
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm vitest run apps/web/src/sim/green-wave-chart.test.ts apps/web/src/compare/compare-kpi.test.ts`
Mong đợi: FAIL, báo không tìm thấy `./green-wave-chart.ts` và `./compare-kpi.ts` (`sim-state-signals.test.ts` xanh vì reducer đã có từ Task 2).

- [ ] **Bước 3: Viết mã**

`apps/web/src/sim/green-wave-chart.ts`:

```ts
import type { SignalView } from '@smtf/shared';

// Khớp hằng YELLOW_S = 3, ALL_RED_S = 1 của packages/sim/src/engine/params.ts (không kéo @smtf/sim vào bundle chính).
const YELLOW_S = 3;
const ALL_RED_S = 1;

// Dữ liệu cho biểu đồ thời gian – quãng đường của làn sóng xanh (spec mục 5.2).
export interface GreenBand { startS: number; endS: number }

export interface WavePlan {
  id: string;
  distanceM: number;
  axisGroup: number;
  cycleS: number;
  offsetS: number;
  greensS: number[];
}

/** Ghép trục làn sóng xanh với kế hoạch từng bộ điều khiển, xếp theo quãng đường dọc trục. */
export function wavePlans(signals: SignalView): WavePlan[] {
  const byId = new Map(signals.controllers.map((c) => [c.id, c]));
  const out: WavePlan[] = [];
  for (const e of signals.wave.controllers) {
    const c = byId.get(e.controllerId);
    if (!c) continue;
    out.push({ id: c.id, distanceM: e.distanceM, axisGroup: e.axisGroup, cycleS: c.cycleS, offsetS: c.offsetS, greensS: c.greensS });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
}

/** Cửa sổ thời gian của biểu đồ: 2 chu kỳ lớn nhất (tối thiểu 60 s). */
export function waveWindowS(plans: readonly WavePlan[]): number {
  const maxCycle = plans.reduce((m, p) => Math.max(m, p.cycleS), 30);
  return Math.max(60, 2 * maxCycle);
}

/**
 * Các khoảng thời gian tuyệt đối [startS, endS] trong [0, windowS] mà nhóm pha `group` xanh,
 * theo quy ước của groupStateAt: thời gian cục bộ = (t + offsetS) mod cycleS.
 */
export function greenBands(
  cycleS: number, offsetS: number, greensS: readonly number[], group: number, windowS: number,
): GreenBand[] {
  if (!(cycleS > 0) || !(windowS > 0)) return [];
  if (greensS.length <= 1) return [{ startS: 0, endS: windowS }];
  let startLocal = 0;
  for (let g = 0; g < group; g++) startLocal += (greensS[g] ?? 0) + YELLOW_S + ALL_RED_S;
  const dur = greensS[group] ?? 0;
  if (!(dur > 0)) return [];
  const bands: GreenBand[] = [];
  const kMin = Math.floor((offsetS - startLocal) / cycleS) - 1;
  const kMax = Math.ceil((windowS + offsetS - startLocal) / cycleS) + 1;
  for (let k = kMin; k <= kMax; k++) {
    const startS = k * cycleS + startLocal - offsetS;
    const endS = startS + dur;
    const s = Math.max(0, startS);
    const e = Math.min(windowS, endS);
    if (e > s + 1e-9) bands.push({ startS: s, endS: e });
  }
  return bands;
}
```

`apps/web/src/compare/compare-kpi.ts`:

```ts
// So sánh KPI hai bên trong chế độ So sánh (spec mục 6): chênh lệch % của phải so với trái.
export function pctDiff(base: number | null | undefined, other: number | null | undefined): number | null {
  if (base === null || base === undefined || other === null || other === undefined) return null;
  if (!Number.isFinite(base) || !Number.isFinite(other) || base === 0) return null;
  return ((other - base) / Math.abs(base)) * 100;
}

const pctFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function formatPct(v: number | null): string {
  if (v === null) return '—';
  const sign = v > 0 ? '+' : '';
  return `${sign}${pctFmt.format(v)}%`;
}
```

`apps/web/src/sim/store.ts` (thay toàn bộ; tách `createSimStore`, singleton giữ nguyên):

```ts
import type { SimEvent } from '@smtf/shared';
import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { SimCommandError } from './sim-client.ts';
import { INITIAL_SIM_STATE, reduceCrash, reduceSimEvent, type SimUiState } from './sim-state.ts';

export interface SimStore extends SimUiState {
  apply(ev: SimEvent): void;
  crash(message: string): void;
  fail(err: unknown): void;   // lỗi phía client (quá thời gian, Worker chết) — không nuốt lỗi
  reset(): void;
}

export type SimStoreApi = StoreApi<SimStore>;

/** Tạo một store mô phỏng độc lập (dùng chung cho màn chính và hai bên của chế độ So sánh). */
export function createSimStore(): SimStoreApi {
  return createStore<SimStore>()((set) => ({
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
}

export const simStore = createSimStore();

export function useSimStore<T>(selector: (s: SimStore) => T): T {
  return useStore(simStore, selector);
}
```

- [ ] **Bước 4: Chạy test, typecheck, lint**

Chạy: `pnpm vitest run apps/web && pnpm typecheck && pnpm lint`
Mong đợi: 6 tệp test web / 26 test PASS (`sim-state-signals` 2, `green-wave-chart` 4, `compare-kpi` 3 cùng các test web cũ); typecheck, lint sạch.

- [ ] **Bước 5: Commit**

```bash
git add apps/web/src/sim/green-wave-chart.ts apps/web/src/sim/green-wave-chart.test.ts apps/web/src/compare/compare-kpi.ts apps/web/src/compare/compare-kpi.test.ts apps/web/src/sim/sim-state-signals.test.ts apps/web/src/sim/store.ts
git commit -m "M4: web nền — createSimStore, trạng thái signals, helper biểu đồ làn sóng xanh và chênh lệch %"
```

---

### Task 7: Web hiển thị đèn thông minh, chế độ So sánh, e2e, ảnh chụp, cổng kiểm và tài liệu

**Tệp:**
- Tạo: `apps/web/src/sim/SignalLayer.tsx`, `apps/web/src/sim/GreenWaveChart.tsx`, `apps/web/src/sim/SignalPanel.tsx`, `apps/web/src/compare/compare-sim.ts`, `apps/web/src/compare/CompareView.tsx`, `apps/web/e2e/m4-signals.spec.ts`, `apps/web/e2e/m4-compare.spec.ts`
- Sửa: `apps/web/src/App.tsx`, `apps/web/src/styles.css`, `PLAN.md`, `docs/decisions.md`
- Test: `apps/web/e2e/m4-signals.spec.ts`, `apps/web/e2e/m4-compare.spec.ts`

**Giao diện:**
- Dùng: `SignalView`, `SimCommand`, `SignalMode`, `Basemap`, `NetworkData` (`@smtf/shared`); `createSimStore`, `SimStoreApi` (Task 6); `wavePlans`, `waveWindowS`, `greenBands` (Task 6); `pctDiff`, `formatPct` (Task 6); `createSimClient`, `workerPort`, `WorkerPort` (`sim-client.ts`); `makeFrame`, `pushFrame`, `clearFrames`, `FramePair` (`frames.ts`); `NetworkMap`, `VehicleLayer`, `useSim`, `useSimStore`, `simStore`, `installDebugHook`, `SimControls`.
- Tạo ra:
  - `SignalLayer`: lớp overlay HTML/SVG trên bản đồ; mỗi bộ điều khiển một nút `signal-ring-<id>` (vòng chia múi theo nhóm pha, màu theo `state` 0/1/2, viền đậm nhóm đang xanh), dùng `map.project` trung bình toạ độ các nút và cập nhật khi bản đồ `move`/`resize`; hover/focus hiện `signal-tooltip` gồm pha, màu, áp lực, thời gian chờ, còn bao lâu điều khiển tay; bấm gọi `onSelect(id)`.
  - `GreenWaveChart`: SVG biểu đồ thời gian – quãng đường: trục dọc thời gian trong `waveWindowS`, trục ngang quãng đường dọc trục; mỗi bộ điều khiển trên trục vẽ các dải xanh `greenBands` của nhóm pha dọc trục (`rect fill="#22c55e"`, `data-testid="wave-band-<id>-<k>"`), nhãn id + mét, đường ngang xanh dương tại thời điểm mô phỏng `t = simTimeS mod winS`; ghi vận tốc mục tiêu km/h; không có trục thì báo "Chưa có trục làn sóng xanh trong mạng."
  - `SignalPanel`: nút chọn chế độ `signal-mode-fixed|actuated|max-pressure` (gửi `setSignalMode`, `aria-pressed`), combo chọn bộ điều khiển `signal-controller`, bảng pha (trạng thái, áp lực `signal-pressure-<g>` kèm `data-value`, chờ, nút ép `signal-force-<g>` gửi `setPhase` với `node = phaseId.split(':')[0]`, thời hạn `signal-duration` mặc định 15 s, hiện `signal-manual-remaining` khi có điều khiển tay), nhúng `GreenWaveChart`. Lỗi lệnh ghi vào `simStore.getState().fail`.
  - `compare-sim.ts`: hook `useCompareWorkers()` — tạo hai `Worker` từ `sim.worker.ts`, mỗi bên một `createSimStore()` + `FramePair` + `createSimClient`; `sendBoth(cmd)` gửi cùng lệnh kịch bản/seed/chạy cho cả hai, `sendSide(side, cmd)` gửi riêng chế độ đèn; cleanup `dispose()` + `clearFrames`.
  - `CompareView`: thanh điều khiển chọn kịch bản, seed, chế độ trái/phải (`signal-mode` mặc định `fixed` / `max-pressure`), nút `compare-load` "Nạp & chạy" (setScenario cùng id+seed cho cả hai → setSignalMode riêng từng bên → setSpeed 10 → play), `compare-play` chạy/tạm dừng; hai khung bản đồ cạnh nhau (`compare-pane-left/right`, mỗi pane `NetworkMap` + `VehicleLayer` riêng); bảng KPI cạnh nhau (`compare-kpi-<key>-left|right|diff`) gồm xe đang chạy, xe đã đến, thời gian chuyến TB, thời gian chờ TB, hàng đợi dài nhất, thông lượng PCU/phút, xe né kẹt; chênh lệch % = phải so trái; hiện thời gian mô phỏng hai bên `compare-time-left/right`.
  - `App.tsx`: nút `compare-toggle` trên header; khi bật render `CompareView` thay bố cục mô phỏng chính; khi tắt render `NetworkMap` + `VehicleLayer` + `SignalLayer` và aside thêm `SignalPanel` (trước phần thống kê mạng), giữ nguyên `SimControls`, thống kê mạng, đoạn đang chọn, dòng `Xe máy = 0,3 PCU`.
  - `styles.css`: CSS cho `.signal-layer/.signal-ring/.signal-tooltip/.signal-panel/.signal-groups/.compare*` và responsive (cột đôi So sánh xuống 1 cột dưới 900 px).
  - E2E: `m4-signals.spec.ts` nạp `sang-cao-diem` seed 7, kiểm 24 vòng pha, biểu đồ làn sóng xanh có dải xanh và 2 id trục, hover ring `c:n75618029` thấy tooltip có "áp lực"/"chờ", đổi chế độ max-pressure (`aria-pressed`), chạy 10× tới ≥ 10 s rồi tạm dừng, bấm ring chọn bộ điều khiển, ép pha 20 s thấy `signal-manual-remaining` > 0, kiểm không có request ngoài origin và không lỗi console; ảnh `docs/screens/m4-den-thong-minh.png` khi `M4_SCREENSHOT=1`. `m4-compare.spec.ts` bật So sánh, chờ hai bản đồ sẵn sàng, nạp `sang-cao-diem` seed 9 với trái `fixed` / phải `max-pressure`, chờ cả hai ≥ 10 s, kiểm đủ 7 dòng KPI hai bên có số và dòng chênh lệch % khớp mẫu, kiểm hai lớp xe vẽ > 20 xe, dừng và chụp `docs/screens/m4-so-sanh.png` khi `M4_SCREENSHOT=1`, không lỗi console/request ngoài origin.
  - Tài liệu: cập nhật `PLAN.md` (dòng M4 "Xong" kèm SHA, ghi số liệu benchmark và ghi chú M3 song song) và thêm các dòng quyết định M4 vào `docs/decisions.md` (mục "Giả định và quyết định mở" cuối kế hoạch).

- [ ] **Bước 1: Viết test e2e hỏng**

`apps/web/e2e/m4-signals.spec.ts`:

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

test('đèn thông minh: vòng pha, hover áp lực, đổi chế độ, ép pha tay, biểu đồ làn sóng xanh', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-seed').fill('7');
  await page.getByTestId('sim-load').click();
  const layer = page.getByTestId('signal-layer');
  await expect(layer).toHaveAttribute('data-controllers', '24', { timeout: 15_000 });

  const chart = page.getByTestId('green-wave-chart');
  await expect(chart).toBeVisible();
  await expect(chart.locator('rect[fill="#22c55e"]').first()).toBeVisible();
  await expect(chart).toContainText('c:n75617751');
  await expect(chart).toContainText('c:n75618029');

  const ring = page.getByTestId('signal-ring-c:n75618029');
  await expect(ring).toBeVisible();
  await ring.hover();
  const tip = page.getByTestId('signal-tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('áp lực');
  await expect(tip).toContainText('chờ');

  await page.getByTestId('signal-mode-max-pressure').click();
  await expect(page.getByTestId('signal-mode-max-pressure')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('sim-speed-10').click();
  await page.getByTestId('sim-play').click();
  await expect.poll(async () => Number(await page.getByTestId('stat-sim-time').getAttribute('data-value')), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(10);
  await page.getByTestId('sim-play').click();

  await ring.click();
  await expect(page.getByTestId('signal-controller')).toHaveValue('c:n75618029');
  await expect(page.getByTestId('signal-pressure-0')).toHaveAttribute('data-value', /^-?\d+\.\d+$/);
  await page.getByTestId('signal-duration').fill('20');
  await page.getByTestId('signal-force-0').click();
  const remaining = page.getByTestId('signal-manual-remaining');
  await expect(remaining).toBeVisible({ timeout: 10_000 });
  expect(Number.parseFloat((await remaining.innerText()).replace(',', '.'))).toBeGreaterThan(0);

  if (process.env.M4_SCREENSHOT) {
    await ring.hover();
    await page.screenshot({ path: '../../docs/screens/m4-den-thong-minh.png' });
  }
  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});
```

`apps/web/e2e/m4-compare.spec.ts`:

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

test('So sánh: chia đôi bản đồ, hai Worker cùng seed, KPI cạnh nhau kèm chênh lệch %', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await page.getByTestId('compare-toggle').click();
  await expect(page.getByTestId('compare-view')).toBeVisible();
  await expect(page.locator('[data-map-ready="true"]')).toHaveCount(2, { timeout: 30_000 });
  const load = page.getByTestId('compare-load');
  await expect(load).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('compare-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('compare-seed').fill('9');
  await page.getByTestId('compare-mode-left').selectOption('fixed');
  await page.getByTestId('compare-mode-right').selectOption('max-pressure');
  await load.click();

  const timeLeft = page.getByTestId('compare-time-left');
  const timeRight = page.getByTestId('compare-time-right');
  await expect.poll(async () => Number(await timeLeft.getAttribute('data-value')), { timeout: 20_000 }).toBeGreaterThanOrEqual(10);
  await expect.poll(async () => Number(await timeRight.getAttribute('data-value')), { timeout: 20_000 }).toBeGreaterThanOrEqual(10);
  for (const key of ['active', 'arrived', 'trip', 'wait', 'queue', 'throughput', 'avoided']) {
    await expect.poll(async () => await page.getByTestId(`compare-kpi-${key}-left`).getAttribute('data-value'), { timeout: 10_000 }).not.toBe('');
    await expect.poll(async () => await page.getByTestId(`compare-kpi-${key}-right`).getAttribute('data-value'), { timeout: 10_000 }).not.toBe('');
  }
  const diff = await page.getByTestId('compare-kpi-wait-diff').innerText();
  expect(diff).toMatch(/^[+-]?[\d.,]+%$/);

  const layers = page.locator('.vehicle-layer');
  await expect(layers).toHaveCount(2);
  await expect.poll(async () => Number(await layers.nth(0).getAttribute('data-vehicles-drawn')), { timeout: 10_000 }).toBeGreaterThan(20);
  await expect.poll(async () => Number(await layers.nth(1).getAttribute('data-vehicles-drawn')), { timeout: 10_000 }).toBeGreaterThan(20);

  await page.getByTestId('compare-play').click();
  if (process.env.M4_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m4-so-sanh.png' });
  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});
```

- [ ] **Bước 2: Chạy test để thấy hỏng**

Chạy: `pnpm --filter @smtf/web build && pnpm --filter @smtf/web e2e`
Mong đợi: FAIL — chưa có `data-testid="signal-layer"`/`signal-ring-*`/`green-wave-chart` và nút `compare-toggle` không mở được chế độ So sánh; 2 bài M4 đỏ, các bài M2 (với `sim-contract.spec.ts` đã cập nhật ở Task 3) vẫn xanh.

- [ ] **Bước 3: Viết mã**

`apps/web/src/sim/SignalLayer.tsx`:

```tsx
import type { SignalControllerView, SignalView } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useMemo, useState } from 'react';

// Lớp vòng pha trên bản đồ (spec mục 5.2): mỗi bộ điều khiển một vòng chia múi theo nhóm pha,
// tô màu trạng thái đèn; hover hiện áp lực từng pha; bấm để chọn và đổi pha tay.
const STATE_COLOR: Readonly<Record<number, string>> = { 0: '#dc2626', 1: '#eab308', 2: '#16a34a' };
const STATE_LABEL: Readonly<Record<number, string>> = { 0: 'đỏ', 1: 'vàng', 2: 'xanh' };

type NodePos = { id: string; lon: number; lat: number };

type Props = {
  map: MapLibreMap | null;
  nodes: readonly NodePos[];
  signals: SignalView | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

function Ring({ ctrl }: { ctrl: SignalControllerView }) {
  const n = Math.max(1, ctrl.groups.length);
  const r = 10;
  const circ = 2 * Math.PI * r;
  const seg = n === 1 ? circ : Math.max(0, circ / n - 3);
  return (
    <svg width={28} height={28} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx={14} cy={14} r={12} fill="rgba(255,255,255,0.85)" stroke="#334155" strokeWidth={1} />
      {ctrl.groups.map((g, i) => (
        <circle
          key={i} cx={14} cy={14} r={r} fill="none"
          stroke={STATE_COLOR[g.state] ?? '#64748b'} strokeWidth={i === ctrl.activeGroup ? 5 : 4}
          strokeDasharray={`${seg} ${Math.max(0, circ - seg)}`} strokeDashoffset={-i * (circ / n)}
          transform="rotate(-90 14 14)"
        />
      ))}
    </svg>
  );
}

export function SignalLayer({ map, nodes, signals, selectedId, onSelect }: Props) {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!map) return;
    const bump = (): void => setTick((t) => t + 1);
    bump();
    map.on('move', bump);
    map.on('resize', bump);
    return () => {
      map.off('move', bump);
      map.off('resize', bump);
    };
  }, [map]);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const items = useMemo(() => {
    if (!map || !signals) return [];
    void tick;
    return signals.controllers.map((ctrl) => {
      let lon = 0;
      let lat = 0;
      let count = 0;
      for (const id of ctrl.nodes) {
        const n = nodeById.get(id);
        if (n) {
          lon += n.lon;
          lat += n.lat;
          count++;
        }
      }
      const p = count > 0 ? map.project([lon / count, lat / count]) : null;
      return { ctrl, x: p?.x ?? 0, y: p?.y ?? 0 };
    });
  }, [map, signals, nodeById, tick]);
  const hover = hoverId ? items.find((it) => it.ctrl.id === hoverId) ?? null : null;

  return (
    <div className="signal-layer" data-testid="signal-layer" data-controllers={items.length}>
      {items.map(({ ctrl, x, y }) => (
        <button
          key={ctrl.id} type="button"
          className={`signal-ring${selectedId === ctrl.id ? ' selected' : ''}`}
          style={{ left: x, top: y }}
          data-testid={`signal-ring-${ctrl.id}`}
          aria-label={`Vòng pha ${ctrl.id}`}
          aria-pressed={selectedId === ctrl.id}
          onMouseEnter={() => setHoverId(ctrl.id)}
          onMouseLeave={() => setHoverId((h) => (h === ctrl.id ? null : h))}
          onFocus={() => setHoverId(ctrl.id)}
          onBlur={() => setHoverId((h) => (h === ctrl.id ? null : h))}
          onClick={() => onSelect(ctrl.id)}
        >
          <Ring ctrl={ctrl} />
        </button>
      ))}
      {hover && (
        <div className="signal-tooltip" data-testid="signal-tooltip" style={{ left: hover.x + 18, top: hover.y + 8 }}>
          <strong>{hover.ctrl.id}</strong> · {hover.ctrl.nodes.join(', ')}
          {hover.ctrl.groups.map((g, gi) => (
            <div key={gi} data-testid={`signal-tooltip-group-${gi}`}>
              {g.phaseIds.join(', ')}: {STATE_LABEL[g.state] ?? '?'} · áp lực {g.pressure.toFixed(1)} · chờ {g.waitS.toFixed(1)} s
            </div>
          ))}
          {hover.ctrl.manualRemainingS !== null && (
            <div>Điều khiển tay còn {hover.ctrl.manualRemainingS.toFixed(1)} s</div>
          )}
        </div>
      )}
    </div>
  );
}
```

`apps/web/src/sim/GreenWaveChart.tsx`:

```tsx
import type { SignalView } from '@smtf/shared';
import { greenBands, wavePlans, waveWindowS } from './green-wave-chart.ts';

// Biểu đồ thời gian – quãng đường của làn sóng xanh (spec mục 5.2):
// trục ngang là quãng đường dọc trục Đinh Tiên Hoàng – Tràng Tiền, trục dọc là thời gian (s);
// dải xanh là khoảng nhóm pha dọc trục xanh tại mỗi nút; đường xanh dương là thời điểm mô phỏng hiện tại.
const W = 280;
const H = 220;
const PAD_L = 42;
const PAD_R = 10;
const PAD_T = 10;
const PAD_B = 36;

type Props = { signals: SignalView | null; simTimeS: number };

export function GreenWaveChart({ signals, simTimeS }: Props) {
  const plans = signals ? wavePlans(signals) : [];
  if (plans.length === 0) {
    return (
      <section data-testid="green-wave-chart" aria-label="Biểu đồ làn sóng xanh">
        <h3>Làn sóng xanh</h3>
        <p>Chưa có trục làn sóng xanh trong mạng.</p>
      </section>
    );
  }
  const winS = waveWindowS(plans);
  const maxD = Math.max(1, ...plans.map((p) => p.distanceM));
  const xOf = (d: number): number => PAD_L + (d / maxD) * (W - PAD_L - PAD_R);
  const yOf = (t: number): number => PAD_T + (t / winS) * (H - PAD_T - PAD_B);
  const tMarker = ((simTimeS % winS) + winS) % winS;
  const targetKmh = signals ? Math.round(signals.wave.targetSpeedMs * 3.6) : 0;
  return (
    <section data-testid="green-wave-chart" aria-label="Biểu đồ thời gian – quãng đường làn sóng xanh">
      <h3>Làn sóng xanh: thời gian – quãng đường</h3>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ thời gian quãng đường làn sóng xanh">
        <rect x={PAD_L} y={PAD_T} width={W - PAD_L - PAD_R} height={H - PAD_T - PAD_B} fill="#f8fafc" stroke="#cbd5e1" />
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const t = f * winS;
          return (
            <g key={f}>
              <line x1={PAD_L} x2={W - PAD_R} y1={yOf(t)} y2={yOf(t)} stroke="#e2e8f0" />
              <text x={PAD_L - 4} y={yOf(t) + 3} textAnchor="end" fontSize={9} fill="#475569">{Math.round(t)}s</text>
            </g>
          );
        })}
        {plans.map((p) => (
          <g key={p.id}>
            <line x1={xOf(p.distanceM)} x2={xOf(p.distanceM)} y1={PAD_T} y2={H - PAD_B} stroke="#94a3b8" strokeDasharray="2 2" />
            {greenBands(p.cycleS, p.offsetS, p.greensS, p.axisGroup, winS).map((b, bi) => (
              <rect
                key={bi} data-testid={`wave-band-${p.id}-${bi}`}
                x={xOf(p.distanceM) - 7} y={yOf(b.startS)} width={14} height={Math.max(1, yOf(b.endS) - yOf(b.startS))}
                fill="#22c55e" fillOpacity={0.75}
              />
            ))}
            <text x={xOf(p.distanceM)} y={H - PAD_B + 13} textAnchor="middle" fontSize={9} fill="#334155">{p.id}</text>
            <text x={xOf(p.distanceM)} y={H - PAD_B + 24} textAnchor="middle" fontSize={8} fill="#64748b">{Math.round(p.distanceM)} m</text>
          </g>
        ))}
        <line x1={PAD_L} x2={W - PAD_R} y1={yOf(tMarker)} y2={yOf(tMarker)} stroke="#2563eb" strokeWidth={1.5} strokeDasharray="4 2" />
        <text x={W - PAD_R} y={yOf(tMarker) - 3} textAnchor="end" fontSize={9} fill="#2563eb">t = {simTimeS.toFixed(0)} s</text>
      </svg>
      <p className="hint">Vận tốc mục tiêu {targetKmh} km/h · quãng đường dọc trục (m) · cửa sổ {Math.round(winS)} s</p>
    </section>
  );
}
```

`apps/web/src/sim/SignalPanel.tsx`:

```tsx
import type { SignalMode, SignalView, SimCommand } from '@smtf/shared';
import { useState } from 'react';
import { GreenWaveChart } from './GreenWaveChart.tsx';
import { simStore } from './store.ts';

const MODES: ReadonlyArray<{ id: SignalMode; label: string }> = [
  { id: 'fixed', label: 'Cố định Webster' },
  { id: 'actuated', label: 'Cảm ứng' },
  { id: 'max-pressure', label: 'Max-pressure' },
];
const STATE_LABEL: Readonly<Record<number, string>> = { 0: 'Đỏ', 1: 'Vàng', 2: 'Xanh' };
const STATE_COLOR: Readonly<Record<number, string>> = { 0: '#dc2626', 1: '#b45309', 2: '#15803d' };

type Props = {
  send: (cmd: SimCommand) => Promise<void>;
  signals: SignalView | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  simTimeS: number;
};

export function SignalPanel({ send, signals, selectedId, onSelect, simTimeS }: Props) {
  const [duration, setDuration] = useState(15);
  const fire = (cmd: SimCommand): void => {
    send(cmd).catch((e: unknown) => simStore.getState().fail(e));
  };
  const ctrls = signals?.controllers ?? [];
  const current = ctrls.find((c) => c.id === selectedId) ?? ctrls[0] ?? null;
  return (
    <section className="signal-panel" data-testid="signal-panel" aria-label="Đèn tín hiệu">
      <h2>Đèn tín hiệu</h2>
      <div className="row">
        {MODES.map((m) => (
          <button
            key={m.id} type="button" data-testid={`signal-mode-${m.id}`}
            aria-pressed={signals?.mode === m.id} disabled={!signals}
            onClick={() => fire({ type: 'setSignalMode', mode: m.id })}
          >
            {m.label}
          </button>
        ))}
      </div>
      {!signals && <p>Chưa nạp kịch bản để hiện trạng thái đèn.</p>}
      {signals && current && (
        <>
          <label>Bộ điều khiển{' '}
            <select data-testid="signal-controller" value={current.id} onChange={(e) => onSelect(e.target.value)}>
              {ctrls.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}
            </select>
          </label>
          <dl>
            <dt>Nút</dt><dd>{current.nodes.join(', ')}</dd>
            <dt>Chu kỳ / lệch pha</dt><dd>{current.cycleS.toFixed(1)} s / {current.offsetS.toFixed(1)} s</dd>
            {current.manualRemainingS !== null && (
              <>
                <dt>Điều khiển tay còn</dt><dd data-testid="signal-manual-remaining">{current.manualRemainingS.toFixed(1)} s</dd>
              </>
            )}
          </dl>
          <table className="signal-groups">
            <thead><tr><th>Pha</th><th>Trạng thái</th><th>Áp lực</th><th>Chờ (s)</th><th>Ép pha</th></tr></thead>
            <tbody>
              {current.groups.map((g, gi) => {
                const pid = g.phaseIds[0] ?? '';
                const node = pid.split(':')[0] ?? '';
                return (
                  <tr key={gi} data-testid={`signal-group-${gi}`}>
                    <td>{g.phaseIds.join(', ')}</td>
                    <td style={{ color: STATE_COLOR[g.state] }}>{STATE_LABEL[g.state] ?? '?'}</td>
                    <td data-testid={`signal-pressure-${gi}`} data-value={g.pressure.toFixed(2)}>{g.pressure.toFixed(1)}</td>
                    <td>{g.waitS.toFixed(1)}</td>
                    <td>
                      <button
                        type="button" data-testid={`signal-force-${gi}`} disabled={!pid}
                        onClick={() => fire({ type: 'setPhase', node, phaseId: pid, durationS: duration })}
                      >
                        Ép
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <label>Thời hạn ép pha (s){' '}
            <input
              data-testid="signal-duration" type="number" min={1} max={600} value={duration}
              onChange={(e) => setDuration(Math.min(600, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
            />
          </label>
        </>
      )}
      <GreenWaveChart signals={signals} simTimeS={simTimeS} />
    </section>
  );
}
```

`apps/web/src/compare/compare-sim.ts`:

```ts
import type { SimCommand } from '@smtf/shared';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { clearFrames, makeFrame, pushFrame, type FramePair } from '../sim/frames.ts';
import { createSimClient, workerPort, type SimClient } from '../sim/sim-client.ts';
import { createSimStore, type SimStoreApi } from '../sim/store.ts';

// Chế độ So sánh (spec mục 6): hai Worker mô phỏng độc lập chạy cùng kịch bản, cùng seed, hai chế độ đèn khác nhau.
export type CompareSide = 'left' | 'right';

export interface CompareWorkers {
  leftStore: SimStoreApi;
  rightStore: SimStoreApi;
  framesLeft: FramePair;
  framesRight: FramePair;
  sendBoth(cmd: SimCommand): Promise<void>;
  sendSide(side: CompareSide, cmd: SimCommand): Promise<void>;
}

export function useCompareWorkers(): CompareWorkers {
  const leftStore = useMemo(() => createSimStore(), []);
  const rightStore = useMemo(() => createSimStore(), []);
  const framesLeft = useMemo<FramePair>(() => ({ prev: null, curr: null }), []);
  const framesRight = useMemo<FramePair>(() => ({ prev: null, curr: null }), []);
  const clients = useRef<[SimClient, SimClient] | null>(null);

  useEffect(() => {
    const make = (store: SimStoreApi, frames: FramePair): SimClient => {
      const worker = new Worker(new URL('../sim/sim.worker.ts', import.meta.url), { type: 'module' });
      return createSimClient(workerPort(worker), {
        onEvent: (ev) => {
          if (ev.type === 'snapshot') {
            pushFrame(frames, makeFrame(ev.simTimeS, ev.count, ev.buf, performance.now()));
            return;
          }
          if (ev.type === 'scenarioLoaded') clearFrames(frames);
          store.getState().apply(ev);
        },
        onCrash: (message) => store.getState().crash(message),
      });
    };
    const left = make(leftStore, framesLeft);
    const right = make(rightStore, framesRight);
    clients.current = [left, right];
    return () => {
      clients.current = null;
      left.dispose();
      right.dispose();
      clearFrames(framesLeft);
      clearFrames(framesRight);
    };
  }, [leftStore, rightStore, framesLeft, framesRight]);

  const sendSide = useCallback((side: CompareSide, cmd: SimCommand): Promise<void> => {
    const c = clients.current;
    if (!c) return Promise.reject(new Error('Worker so sánh chưa sẵn sàng'));
    return c[side === 'left' ? 0 : 1].send(cmd);
  }, []);
  const sendBoth = useCallback((cmd: SimCommand): Promise<void> => {
    const c = clients.current;
    if (!c) return Promise.reject(new Error('Worker so sánh chưa sẵn sàng'));
    return Promise.all([c[0].send(cmd), c[1].send(cmd)]).then(() => undefined);
  }, []);

  return { leftStore, rightStore, framesLeft, framesRight, sendBoth, sendSide };
}
```

`apps/web/src/compare/CompareView.tsx`:

```tsx
import type { Basemap, NetworkData, SignalMode, SimStats } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useState } from 'react';
import { useStore } from 'zustand';
import { NetworkMap } from '../map/NetworkMap.tsx';
import { VehicleLayer } from '../sim/VehicleLayer.tsx';
import { formatPct, pctDiff } from './compare-kpi.ts';
import { useCompareWorkers } from './compare-sim.ts';

const vi0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const vi1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const MODE_OPTIONS: ReadonlyArray<{ id: SignalMode; label: string }> = [
  { id: 'fixed', label: 'Cố định Webster' },
  { id: 'actuated', label: 'Cảm ứng' },
  { id: 'max-pressure', label: 'Max-pressure' },
];
const FALLBACK_SCENARIOS = [
  { id: 'sang-cao-diem', name: 'Sáng cao điểm' },
  { id: 'trua', name: 'Buổi trưa' },
  { id: 'toi-cuoi-tuan', name: 'Tối cuối tuần (phố đi bộ)' },
];
const modeLabel = (m: SignalMode): string => MODE_OPTIONS.find((x) => x.id === m)?.label ?? m;

interface KpiRow {
  key: string;
  label: string;
  get: (s: SimStats | null) => number | null;
  fmt: (v: number) => string;
}
const KPI_ROWS: readonly KpiRow[] = [
  { key: 'active', label: 'Xe đang chạy', get: (s) => s?.active ?? null, fmt: (v) => vi0.format(v) },
  { key: 'arrived', label: 'Xe đã đến', get: (s) => s?.arrived ?? null, fmt: (v) => vi0.format(v) },
  { key: 'trip', label: 'Thời gian chuyến TB (s)', get: (s) => s?.avgTripS ?? null, fmt: (v) => vi1.format(v) },
  { key: 'wait', label: 'Thời gian chờ TB (s)', get: (s) => s?.kpi?.avgWaitS ?? null, fmt: (v) => vi1.format(v) },
  { key: 'queue', label: 'Hàng đợi dài nhất (xe)', get: (s) => s?.kpi?.maxQueue ?? null, fmt: (v) => vi0.format(v) },
  { key: 'throughput', label: 'Thông lượng (PCU/phút)', get: (s) => s?.kpi?.throughputPcuPerMin ?? null, fmt: (v) => vi1.format(v) },
  { key: 'avoided', label: 'Xe né kẹt', get: (s) => s?.kpi?.avoidedJams ?? null, fmt: (v) => vi0.format(v) },
];

type Props = { network: NetworkData; basemap: Basemap };

export function CompareView({ network, basemap }: Props) {
  const cmp = useCompareWorkers();
  const leftScenarios = useStore(cmp.leftStore, (s) => s.scenarios);
  const rightScenarios = useStore(cmp.rightStore, (s) => s.scenarios);
  const leftStats = useStore(cmp.leftStore, (s) => s.stats);
  const rightStats = useStore(cmp.rightStore, (s) => s.stats);
  const leftInfo = useStore(cmp.leftStore, (s) => s.scenario);
  const rightInfo = useStore(cmp.rightStore, (s) => s.scenario);
  const leftError = useStore(cmp.leftStore, (s) => s.lastError);
  const rightError = useStore(cmp.rightStore, (s) => s.lastError);
  const [scenarioId, setScenarioId] = useState('sang-cao-diem');
  const [seed, setSeed] = useState(1);
  const [leftMode, setLeftMode] = useState<SignalMode>('fixed');
  const [rightMode, setRightMode] = useState<SignalMode>('max-pressure');
  const [mapLeft, setMapLeft] = useState<MapLibreMap | null>(null);
  const [mapRight, setMapRight] = useState<MapLibreMap | null>(null);
  const onMapLeft = useCallback((m: MapLibreMap | null) => setMapLeft(m), []);
  const onMapRight = useCallback((m: MapLibreMap | null) => setMapRight(m), []);
  const noopEdge = useCallback(() => {}, []);
  const ready = leftScenarios.length > 0 && rightScenarios.length > 0;
  const running = leftStats?.running ?? false;
  const fire = (fn: () => Promise<void>): void => {
    fn().catch((e: unknown) => {
      cmp.leftStore.getState().fail(e);
      cmp.rightStore.getState().fail(e);
    });
  };
  const loadAndPlay = (): void => fire(async () => {
    await cmp.sendBoth({ type: 'setScenario', scenarioId, seed });
    await cmp.sendSide('left', { type: 'setSignalMode', mode: leftMode });
    await cmp.sendSide('right', { type: 'setSignalMode', mode: rightMode });
    await cmp.sendBoth({ type: 'setSpeed', speed: 10 });
    await cmp.sendBoth({ type: 'play' });
  });
  const togglePlay = (): void => fire(() => cmp.sendBoth({ type: running ? 'pause' : 'play' }));
  const changeMode = (side: 'left' | 'right', mode: SignalMode): void => {
    if (side === 'left') setLeftMode(mode);
    else setRightMode(mode);
    if (leftInfo && rightInfo) fire(() => cmp.sendSide(side, { type: 'setSignalMode', mode }));
  };
  const options = leftScenarios.length > 0 ? leftScenarios : FALLBACK_SCENARIOS;
  const trim = (v: number | null): string => (v === null ? '' : String(Math.round(v * 100) / 100));

  return (
    <div className="compare" data-testid="compare-view">
      <section className="compare-controls" aria-label="Điều khiển so sánh">
        <div className="row">
          <label>Kịch bản{' '}
            <select data-testid="compare-scenario" value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
              {options.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label>Seed{' '}
            <input data-testid="compare-seed" type="number" min={0} value={seed}
              onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
          </label>
          <label>Trái{' '}
            <select data-testid="compare-mode-left" value={leftMode} onChange={(e) => changeMode('left', e.target.value as SignalMode)}>
              {MODE_OPTIONS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <label>Phải{' '}
            <select data-testid="compare-mode-right" value={rightMode} onChange={(e) => changeMode('right', e.target.value as SignalMode)}>
              {MODE_OPTIONS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <button type="button" data-testid="compare-load" disabled={!ready} onClick={loadAndPlay}>Nạp &amp; chạy</button>
          <button type="button" data-testid="compare-play" disabled={!leftInfo || !rightInfo} onClick={togglePlay}>
            {running ? 'Tạm dừng' : 'Chạy'}
          </button>
        </div>
        {(leftError || rightError) && (
          <p role="alert" data-testid="compare-error">{leftError?.message ?? rightError?.message}</p>
        )}
      </section>
      <div className="compare-panes">
        <section className="compare-pane" data-testid="compare-pane-left">
          <h2>Trái: {modeLabel(leftMode)}</h2>
          <div className="compare-map">
            <NetworkMap network={network} basemap={basemap} onSelectEdge={noopEdge} onMapReady={onMapLeft} />
            <VehicleLayer map={mapLeft} frames={cmp.framesLeft} origin={leftInfo?.origin ?? null} />
          </div>
        </section>
        <section className="compare-pane" data-testid="compare-pane-right">
          <h2>Phải: {modeLabel(rightMode)}</h2>
          <div className="compare-map">
            <NetworkMap network={network} basemap={basemap} onSelectEdge={noopEdge} onMapReady={onMapRight} />
            <VehicleLayer map={mapRight} frames={cmp.framesRight} origin={rightInfo?.origin ?? null} />
          </div>
        </section>
      </div>
      <section className="compare-kpis" aria-label="KPI so sánh">
        <h2>KPI cạnh nhau ({leftInfo?.id ?? 'chưa nạp'}, seed {leftInfo?.seed ?? seed})</h2>
        <p className="hint">
          Thời gian mô phỏng: trái <span data-testid="compare-time-left" data-value={leftStats?.simTimeS ?? ''}>{leftStats ? vi1.format(leftStats.simTimeS) : '—'}</span> s
          {' · '}phải <span data-testid="compare-time-right" data-value={rightStats?.simTimeS ?? ''}>{rightStats ? vi1.format(rightStats.simTimeS) : '—'}</span> s
        </p>
        <table>
          <thead>
            <tr><th>KPI</th><th>Trái ({modeLabel(leftMode)})</th><th>Phải ({modeLabel(rightMode)})</th><th>Chênh lệch %</th></tr>
          </thead>
          <tbody>
            {KPI_ROWS.map((row) => {
              const l = row.get(leftStats);
              const r = row.get(rightStats);
              const diff = pctDiff(l, r);
              return (
                <tr key={row.key}>
                  <td>{row.label}</td>
                  <td data-testid={`compare-kpi-${row.key}-left`} data-value={trim(l)}>{l === null ? '—' : row.fmt(l)}</td>
                  <td data-testid={`compare-kpi-${row.key}-right`} data-value={trim(r)}>{r === null ? '—' : row.fmt(r)}</td>
                  <td data-testid={`compare-kpi-${row.key}-diff`} data-value={diff === null ? '' : String(Math.round(diff * 100) / 100)}>{formatPct(diff)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
```

`apps/web/src/App.tsx` (thay toàn bộ):

```tsx
import { PCU } from '@smtf/shared';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useState } from 'react';
import { CompareView } from './compare/CompareView.tsx';
import { basemap, network } from './data/hoan-kiem.ts';
import { NetworkMap } from './map/NetworkMap.tsx';
import { networkStats, type EdgeProps } from './map/network-geojson.ts';
import { installDebugHook } from './sim/debug-hook.ts';
import { SignalLayer } from './sim/SignalLayer.tsx';
import { SignalPanel } from './sim/SignalPanel.tsx';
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
  const [compare, setCompare] = useState(false);
  const [selectedCtrl, setSelectedCtrl] = useState<string | null>(null);
  const sim = useSim();
  const origin = useSimStore((s) => s.scenario?.origin ?? null);
  const signals = useSimStore((s) => s.signals);
  const simTimeS = useSimStore((s) => s.stats?.simTimeS ?? 0);
  useEffect(() => installDebugHook(sim.send, sim.crashWorker), [sim.send, sim.crashWorker]);
  return (
    <div className="app">
      <header>
        <h1>SMTF Hà Nội — Trung tâm mô phỏng</h1>
        <button type="button" data-testid="compare-toggle" aria-pressed={compare} onClick={() => setCompare((c) => !c)}>
          So sánh
        </button>
      </header>
      {compare ? (
        <div className="compare-wrap">
          <CompareView network={network} basemap={basemap} />
        </div>
      ) : (
        <div className="body">
          <div className="map-wrap">
            <NetworkMap network={network} basemap={basemap} onSelectEdge={onSelectEdge} onMapReady={setMap} />
            <VehicleLayer map={map} frames={sim.frames} origin={origin} />
            <SignalLayer map={map} nodes={network.nodes} signals={signals} selectedId={selectedCtrl} onSelect={setSelectedCtrl} />
          </div>
          <aside>
            <h2>Mô phỏng</h2>
            <SimControls send={sim.send} restart={sim.restart} />
            <SignalPanel
              send={sim.send} signals={signals} selectedId={selectedCtrl} onSelect={setSelectedCtrl} simTimeS={simTimeS}
            />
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
      )}
    </div>
  );
}
```

`apps/web/src/styles.css` (thay toàn bộ):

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
.map-wrap { position: relative; min-height: 0; }
.vehicle-layer { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.sim-controls .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 8px; }
.sim-controls input[type=number] { width: 6em; }
.sim-controls button[aria-pressed=true] { font-weight: 700; }
[role=alert] { color: #b91c1c; }
.app header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.signal-layer { position: absolute; inset: 0; pointer-events: none; }
.signal-ring { position: absolute; width: 28px; height: 28px; margin: 0; padding: 0; border: 0; background: none; transform: translate(-50%, -50%); cursor: pointer; pointer-events: auto; border-radius: 50%; }
.signal-ring.selected { outline: 2px solid #2563eb; outline-offset: 1px; }
.signal-tooltip { position: absolute; z-index: 5; pointer-events: none; background: rgba(15, 23, 42, 0.92); color: #f8fafc; padding: 6px 8px; border-radius: 6px; font-size: 12px; max-width: 290px; line-height: 1.35; }
.signal-panel h3 { font-size: 14px; margin: 12px 0 4px; }
.signal-panel .row { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 8px; }
.signal-panel button[aria-pressed=true] { font-weight: 700; }
.signal-panel select { max-width: 100%; }
.signal-groups { width: 100%; border-collapse: collapse; font-size: 12px; margin: 6px 0; }
.signal-groups th, .signal-groups td { border-bottom: 1px solid #e2e8f0; padding: 2px 4px; text-align: left; }
.signal-panel input[type=number] { width: 5em; }
.signal-panel .hint { font-size: 11px; color: #64748b; margin: 4px 0 0; }
.compare-wrap { min-height: 0; overflow: auto; }
.compare { display: flex; flex-direction: column; gap: 8px; padding: 8px 16px; }
.compare-controls .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.compare-panes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.compare-pane h2 { font-size: 14px; margin: 0 0 4px; }
.compare-map { position: relative; height: 46vh; min-height: 240px; border: 1px solid #cbd5e1; }
.compare-kpis table { border-collapse: collapse; font-size: 13px; min-width: 520px; }
.compare-kpis th, .compare-kpis td { border-bottom: 1px solid #e2e8f0; padding: 3px 8px; text-align: left; }
.compare-kpis td:nth-child(n+2) { text-align: right; font-variant-numeric: tabular-nums; }
.compare-kpis .hint { font-size: 12px; color: #475569; }
@media (max-width: 900px) { .compare-panes { grid-template-columns: 1fr; } }
```

- [ ] **Bước 4: Build, chạy e2e, chụp ảnh**

Chạy (PowerShell):
```powershell
pnpm typecheck; if ($?) { pnpm lint }; if ($?) { pnpm --filter @smtf/web build }; if ($?) { $env:M4_SCREENSHOT = '1'; pnpm test:e2e; Remove-Item Env:M4_SCREENSHOT }
```
Mong đợi: 10 test e2e PASS (8 bài M2: smoke, network-map, sim-run × 2, sim-contract × 3, sim-perf; 2 bài M4: m4-signals, m4-compare); dòng sim-perf kiểu `Worker: 3315 xe, khả năng 204.1×, thực chạy 9.86×`; có ảnh `docs/screens/m4-den-thong-minh.png` (24 vòng pha trên bản đồ, tooltip áp lực bộ điều khiển `c:n75618029`, bảng pha + biểu đồ làn sóng xanh, nút Max-pressure đang bật) và `docs/screens/m4-so-sanh.png` (hai bản đồ cạnh nhau trái Cố định Webster / phải Max-pressure, bảng KPI cạnh nhau có chênh lệch %). Mở ảnh kiểm bằng mắt.

- [ ] **Bước 5: Cổng kiểm đầy đủ, benchmark đầy đủ, tài liệu**

Chạy: `pnpm check`
Mong đợi: xanh — typecheck, lint, Vitest 32 tệp / 259 test PASS, benchmark rút gọn 3 kịch bản ĐẠT (≈ 18 s), build, 10 e2e PASS; tổng ≈ 53 s.

Chạy: `pnpm bench`
Mong đợi: exit 0; ghi lại số thật vào báo cáo và so với mục "Số liệu benchmark thật" cuối kế hoạch (nếu khác do mã thay đổi, ghi số thật, không chỉnh ngưỡng).

Sửa `PLAN.md`: dòng M4 thành "Xong (SHA gộp): 7 task; benchmark max-pressure thắng Webster cả 3 kịch bản, KTC 95% không chồng nhau; ảnh docs/screens/m4-*.png"; ghi chú M3 song song; cập nhật mục "Giới hạn đã biết" các mục còn mở từ "Giả định và quyết định mở".

Thêm vào `docs/decisions.md` các dòng M4:
- 2026-12-21 M4: KPI thời gian chờ = tổng thời gian chờ (tốc độ < 0,5 m/s) của các xe đã đến / số xe đã đến; hàng đợi dài nhất = đỉnh số xe đang dừng/chờ; thông lượng = PCU xe đã đến / phút; xe né kẹt = 0 khi chưa có M3.
- 2026-12-21 M4: max-pressure dùng hàng chờ vào = PCU mọi xe trên cạnh vào sắp qua chuyển động, hàng chờ ra = PCU xe dừng/chờ trên cạnh ra; áp lực quyết định làm mượt mũ 0,1 mỗi bước 0,5 s (~5 s); áp lực hiển thị là tức thời; không lọc ngưỡng trễ (đã thử và làm xấu kết quả).
- 2026-12-21 M4: làn sóng xanh chọn bộ điều khiển theo tên phố `Phố Đinh Tiên Hoàng`, `Phố Tràng Tiền` (2 bộ: c:n75617751 0 m nhóm 0, c:n75618029 207,69 m nhóm 1), vận tốc mục tiêu 30 km/h (giả định, chỉnh qua tham số), áp cho kế hoạch cố định và pha khởi đầu của đèn cảm ứng; hash golden Hồ Gươm đổi kèm lý do.
- 2026-12-21 M4: đèn cảm ứng xanh tối thiểu 7 s, khe hụt 3 s (vùng phát hiện 40 m trước vạch), trần 60 s, bỏ qua nhóm rỗng; không thắng Webster trong 3 kịch bản (ghi số thật), chế độ thông minh thắng là max-pressure.
- 2026-12-21 M4: điều khiển tay ép xanh ngay (không qua vàng), hết hạn tự trả về chế độ; OD 3 kịch bản giữ nguyên, không tăng tải.

- [ ] **Bước 6: Commit**

```bash
git add apps/web PLAN.md docs/decisions.md docs/screens/m4-den-thong-minh.png docs/screens/m4-so-sanh.png
git commit -m "M4: giao diện đèn thông minh, chế độ So sánh, e2e, ảnh chụp và tài liệu"
```

---

## Số liệu benchmark thật (nguyên mẫu, nhánh `gd1/m4-proto`)

Lệnh: `node apps/bench/src/cli.ts` (mặc định 10 seed 1..10 × 1800 s mô phỏng × 3 chế độ × 3 kịch bản, OD giữ nguyên của M2, nạp sẵn theo `warmStartVehicles` của kịch bản). Chạy lại sau vòng sửa M4 (KPI chờ tính trên mọi xe đã vào mạng: tổng chờ xe đã đến + tổng `store.wait` xe còn sống / (đã đến + còn sống); `pendingVehicles` là KPI phụ số xe đang chờ vào mạng lúc đo, không làm tiêu chí). Thời gian chạy 41,1 s trên máy nguyên mẫu. Trung bình ± nửa rộng KTC 95% t-Student (df = 9, t = 2,262).

### Sáng cao điểm (`sang-cao-diem`)

| KPI | fixed | actuated | max-pressure |
|---|---|---|---|
| Thời gian chờ TB (s, mọi xe đã vào mạng) | 57,05 ± 6,3 [50,75; 63,35] | 50,93 ± 3,85 [47,08; 54,78] | **36,92 ± 7,22 [29,71; 44,14]** |
| Hàng đợi dài nhất (xe) | 350,5 ± 39,39 [311,11; 389,89] | 301,4 ± 28 [273,4; 329,4] | **232,7 ± 45,15 [187,55; 277,85]** |
| Thông lượng (PCU/phút) | 74,62 ± 0,91 [73,72; 75,53] | 76,28 ± 1,29 [74,99; 77,58] | **76,83 ± 0,96 [75,87; 77,78]** |
| Thời gian chuyến TB (s) | 223,93 ± 5,9 [218,03; 229,82] | 216,86 ± 3,81 [213,05; 220,67] | **208,86 ± 6,96 [201,9; 215,81]** |
| Xe né kẹt | 0 | 0 | 0 |
| Xe chờ vào mạng (xe, phụ) | 2,6 ± 4,05 [-1,45; 6,65] | 0 ± 0 [0; 0] | 2,9 ± 6,56 [-3,66; 9,46] |

### Buổi trưa (`trua`)

| KPI | fixed | actuated | max-pressure |
|---|---|---|---|
| Thời gian chờ TB (s, mọi xe đã vào mạng) | 18,5 ± 2,6 [15,9; 21,1] | 27,3 ± 2,62 [24,68; 29,91] | **11,14 ± 0,39 [10,75; 11,54]** |
| Hàng đợi dài nhất (xe) | 88,8 ± 8,54 [80,26; 97,34] | 106,1 ± 6,81 [99,29; 112,91] | **47,4 ± 3,13 [44,27; 50,53]** |
| Thông lượng (PCU/phút) | 51,07 ± 0,96 [50,11; 52,03] | 50,75 ± 0,88 [49,87; 51,62] | **51,7 ± 1 [50,7; 52,7]** |
| Thời gian chuyến TB (s) | 184,85 ± 2,48 [182,37; 187,33] | 188,14 ± 1,9 [186,24; 190,04] | **172,55 ± 1,32 [171,22; 173,87]** |
| Xe né kẹt | 0 | 0 | 0 |
| Xe chờ vào mạng (xe, phụ) | 0,2 ± 0,3 [-0,1; 0,5] | 0,2 ± 0,3 [-0,1; 0,5] | 0,2 ± 0,3 [-0,1; 0,5] |

### Tối cuối tuần (`toi-cuoi-tuan`)

| KPI | fixed | actuated | max-pressure |
|---|---|---|---|
| Thời gian chờ TB (s, mọi xe đã vào mạng) | 14,63 ± 0,7 [13,92; 15,33] | 17,68 ± 2,27 [15,41; 19,95] | **9,46 ± 0,24 [9,22; 9,7]** |
| Hàng đợi dài nhất (xe) | 61,3 ± 4,06 [57,24; 65,36] | 70,8 ± 8,29 [62,51; 79,09] | **41,8 ± 4,07 [37,73; 45,87]** |
| Thông lượng (PCU/phút) | 36,47 ± 0,81 [35,65; 37,28] | 36,43 ± 0,89 [35,54; 37,32] | **36,88 ± 0,87 [36,01; 37,75]** |
| Thời gian chuyến TB (s) | 195,69 ± 1,83 [193,86; 197,53] | 194,4 ± 2,94 [191,47; 197,34] | **183,76 ± 0,92 [182,83; 184,68]** |
| Xe né kẹt | 0 | 0 | 0 |
| Xe chờ vào mạng (xe, phụ) | 0 ± 0 [0; 0] | 0 ± 0 [0; 0] | 0 ± 0 [0; 0] |

**Kết luận đạt tiêu chí M4:** max-pressure thắng fixed (Webster) về thời gian chờ ở **cả 3 kịch bản** với KTC 95% **không chồng nhau**: sáng 44,14 < 50,75; trưa 11,54 < 15,9; tối 9,7 < 13,92. Hàng đợi dài nhất và thời gian chuyến cũng giảm; thông lượng không giảm (sáng +2,2, trưa +0,6, tối +0,4 PCU/phút). Đèn **cảm ứng** (gap-out 3 s, trần 60 s) không thắng Webster ở cả 3 kịch bản (sáng 50,93 nằm trong KTC của fixed; trưa 27,3 và tối 17,68 cao hơn fixed) — ghi nhận trung thực, là chế độ thứ ba trong benchmark. Nguyên nhân có thể: dưới tải vừa của OD hiện tại, chu kỳ bị rút về xanh tối thiểu 7 s cộng 4 s chuyển pha làm giảm dung lượng, còn trần 60 s giữ xanh lâu khi có xe tới liên tục. KPI chờ mới cao hơn số cũ (ví dụ fixed sáng 57,05 so với 46,11) vì đã tính cả xe còn đang chạy/kẹt cuối kỳ; `pendingVehicles` chỉ khác 0 ở vài seed (sáng cao điểm) và không dùng làm tiêu chí.

Benchmark rút gọn trong `pnpm check` (10 seed × 900 s, 17,3 s): cùng kết luận ĐẠT ở cả 3 kịch bản (sáng max-pressure [19,88; 24,8] < fixed [28,75; 35,49]; trưa [9,98; 10,87] < [14,36; 16,96]; tối [7,91; 8,52] < [11,7; 13,89]).

## Giả định và quyết định mở

Các lựa chọn mặc định của kế hoạch; chủ dự án xác nhận hoặc đổi.

1. **Định nghĩa KPI (spec mục 5.6).** Chờ = thời gian xe có tốc độ < 0,5 m/s (`WAIT_SPEED_MPS`), cộng theo từng xe; `avgWaitS` = tổng thời gian chờ của các xe đã đến / số xe đã đến (xe còn trên mạng cuối kỳ không tính vào tử số/mẫu số). `maxQueue` = đỉnh số xe đang dừng/chờ cùng lúc. Thông lượng = PCU xe đã đến / (thời gian mô phỏng tính bằng phút). `avgTripS` = trung bình `thời điểm đến − spawnT` (gồm cả thời gian chờ ở hàng chờ cửa vào). `avoidedJams` = 0 vì M3 chưa có. Đã chọn cách tính theo xe đã đến (không tính xe còn đang trên mạng cuối kỳ) vì phản ánh kinh nghiệm người đi hết hành trình; nếu đổi sang chia cho tổng xe đã sinh phải chạy lại benchmark và ghi lại số thật.
2. **Max-pressure (spec 5.2).** "Hàng chờ vào" = PCU mọi xe trên cạnh vào sắp qua chuyển động (kể cả xe đang chạy tới vạch, vì cạnh ngắn và xe cần thời gian thoát); "hàng chờ ra" = PCU xe đang dừng/chờ trên cạnh ra (kẹt tràn ngược). Quyết định dùng áp lực làm mượt mũ `PRESSURE_SMOOTHING = 0,1` mỗi bước 0,5 s (hằng số thời gian ~5 s) để tránh rung pha; hiển thị vẫn là áp lực tức thời. Chỉ xét nhóm có xe chờ (nhóm rỗng không được chọn theo áp lực). Đã thử lọc ngưỡng trễ 0,5/1/2/4 và dùng hàng chờ chỉ gồm xe dừng / occupancy toàn bộ cạnh ra: đều xấu hơn hoặc làm rối kết quả, đã loại. Trần chờ 90 s: bộ đếm mỗi nhóm tăng khi đang đỏ/vàng và có xe chờ, đặt lại khi xanh; khi `wait + 4 ≥ 90` buộc chuyển, đỉnh đo được đúng 90,0 s trong ca kiểm và ≤ 90 s trong test thuộc tính; trong lúc điều khiển tay kéo dài, nhóm khác có thể vượt 90 s (ngoài phạm vi test trần chờ) — M5 ưu tiên khẩn cấp cần thống nhất lại trần (ref-m5 mục 241).
3. **Đèn cảm ứng (spec 5.2).** Chọn xanh tối thiểu 7 s (cùng mức Webster/max-pressure), khe hụt 3 s khi không còn xe trong vùng phát hiện 40 m trước vạch của các chuyển động nhóm đang xanh, trần 60 s, sau đỏ toàn phần bỏ qua nhóm rỗng nếu nhóm khác có xe. Khởi đầu theo vị trí pha của kế hoạch có offset tại `t = 0` (làn sóng xanh áp cho cảm ứng); sau đó tự do theo nhu cầu. Nếu muốn cảm ứng mạnh hơn ở tải vừa, phải đổi luật xanh tối thiểu/pha nền (spec không cố định) — ghi là việc mở.
4. **Làn sóng xanh (spec 5.2).** Nhận diện trục bằng đúng tên phố `Phố Đinh Tiên Hoàng` và `Phố Tràng Tiền` (sau NFC); dữ liệu hiện chỉ có 2 bộ điều khiển trên trục (`c:n75617751` nhóm 0, `c:n75618029` nhóm 1, cách 207,69 m). Hướng dọc trục là từ Đinh Tiên Hoàng sang Tràng Tiền (đông/đông nam); trục hai chiều chưa tối ưu đồng thời cả hai hướng. Vận tốc mục tiêu mặc định 30 km/h (giả định đô thị, tham số `GREEN_WAVE_TARGET_KMH`), offset chuẩn theo từng chu kỳ Webster riêng của bộ điều khiển; áp cho kế hoạch cố định và pha khởi đầu của cảm ứng; max-pressure không dùng offset (spec chỉ yêu cầu cố định và cảm ứng). Khi mạng đổi để có thêm nút trên trục, hàm tự xếp lại theo khoảng cách.
5. **Điều khiển tay.** `setPhase(node, phaseId, durationS)` kiểm pha tồn tại, đúng nút, thuộc bộ điều khiển; ép nhóm chứa pha xanh ngay (không qua vàng — chế độ người vận hành chủ động), hết hạn tự trả về (cố định theo kế hoạch; cảm ứng/max-pressure tiếp tục từ xanh tối thiểu 7 s). Không cho đặt pha ở nút không đèn (`BAD_ARGUMENT`).
6. **OD và kịch bản.** Giữ nguyên OD 3 kịch bản của M2 (không tăng tải): max-pressure đã thắng ở cả 3 với KTC 95% không chồng nhau ở 1800 s và 900 s. Nếu sau này đổi OD phải áp dụng cho mọi chế độ và chạy lại benchmark; không chỉnh ngưỡng/điều kiện thắng.
7. **Thời lượng benchmark.** Bản đủ 1800 s mô phỏng mỗi lần (30 phút, đủ vào trạng thái ổn định sau nạp sẵn), bản rút gọn trong `pnpm check` 900 s (nửa thời lượng), cùng 10 seed 1..10; `pnpm bench` 45 s, `pnpm bench:check` 18 s trên máy nguyên mẫu. Bảng t-Student viết tay cho df 1..30, trên 30 dùng giá trị bậc gần đúng (40: 2,021; 60: 2,000; 120: 1,980; ∞: 1,960).
8. **So sánh (spec 6).** "Chia đôi bản đồ" cài bằng hai bản đồ MapLibre cạnh nhau cùng phạm vi/mạng (không phải một bản đồ MVT chia viewport), hai Worker độc lập cùng kịch bản/seed, khác chế độ đèn; KPI đặt cạnh nhau, chênh lệch % = (phải − trái)/|trái| × 100 (thiếu số hoặc trái = 0 hiện `—`). Đổi chế độ khi đã nạp thì gửi `setSignalMode` ngay cho bên đó. Rời chế độ So sánh sẽ dừng/xoá hai Worker; không có watchdog riêng cho So sánh (lỗi Worker hiện qua `onCrash` thành thông báo).
9. **Hợp đồng sự kiện.** Thêm sự kiện `signals` gửi kèm mọi lần gửi `stats` (1 Hz khi chạy, ngay sau lệnh nạp/step/pause/setPhase/setSignalMode) để UI cập nhật vòng pha/áp lực/biểu đồ; `SimStats.kpi` để tuỳ chọn (`?`) cho tương thích mã M2, host M4 luôn điền. Trong chế độ So sánh, mỗi bên nhận `signals` nhưng bảng KPI chỉ dùng `stats`/`kpi`.
10. **Hiệu năng.** Mỗi bước `runtime.update` quét kho xe một lần để đếm hàng chờ/áp lực (O(số slot)); benchmark 1800 s × 90 lần chạy 45 s; e2e hiệu năng Worker vẫn đạt 3315 xe, khả năng 204×, thực chạy 9,86× (ngưỡng 9,5×). Không tối ưu thêm trừ khi CI chậm.
11. **Ảnh chụp & cổng kiểm.** Playwright chỉ chạy headless; ảnh `m4-*.png` chỉ ghi khi đặt `M4_SCREENSHOT=1`, không bật mặc định. `pnpm check` thêm `pnpm bench:check` sau `test` và trước `build` (spec mục 10).
12. **Hash golden.** Đổi 3 hash Hồ Gươm vì làn sóng xanh đặt offset khác 0 cho `c:n75618029`; hash lưới tổng hợp giữ `ac129bfc` (xác nhận hành vi cố định trên lưới và bộ đếm KPI không ảnh hưởng hash). Nếu M3 thêm luồng RNG định tuyến vào `SimState`, hash đổi theo M3 và cập nhật kèm lý do.

## Ghi chú song song M3 (dò đường)

M3 được soạn song song và cũng chạm các tệp dưới đây. M4 giữ thay đổi nhỏ, tách dòng:

| Tệp | M4 thêm/sửa | Hướng gộp với M3 |
|---|---|---|
| `packages/shared/src/sim-protocol.ts` | `SimKpi`, `SignalGroupView`, `SignalControllerView`, `SignalWaveView`, `SignalView`, `SimEvent` nhánh `signals`, `SimStats.kpi?` | Chỉ thêm kiểu/sự kiện; M3 thêm kiểu/lệnh riêng. Gộp bằng cách giữ cả hai, không đổi tên trường có sẵn. |
| `packages/shared/src/index.ts` | Xuất thêm các kiểu trên | Thêm dòng export, tránh trùng `SignalMode` (đã có 1 lần). |
| `packages/sim/src/engine/state.ts` | Thêm `waitTimeSum`, `arrivedPcu`, `waiting`, `maxQueue` + khởi tạo 0 | M3 thêm trường RNG/định tuyến; chỉ thêm dòng, không đổi trường cũ. `stateHash` không băm các trường KPI. |
| `packages/sim/src/engine/sim.ts` | `signalMode?`, `runtime`, `setSignalMode/setPhase/signalView`, `runtime.update(state)`, `updateKpi(state)`, `kpi` trong counters | Trong `stepOnce`: M3 cập nhật định tuyến (nếu có) đặt cạnh `runtime.update`/`stepSim`/`updateKpi`; giữ nguyên thứ tự `generateArrivals` → `insertPending` → `runtime.update` → `stepSim` → `updateKpi`. |
| `packages/sim/src/index.ts` | Xuất `green-wave`, `signal-params`, `detect`, `pressure`, `runtime`, `metrics/kpi` | M3 xuất module routing; thêm dòng, không trùng tên. |
| `packages/sim/src/vehicles/store.ts`, `engine/lane-pass.ts`, `engine/spawner.ts` | Trường `wait`, cộng `waitTimeSum/arrivedPcu` khi xe đến, `wait[i]=0` khi đặt xe | Nếu M3 sửa `arrive`/đặt xe, giữ cả hai dòng cộng KPI; `wait` không nằm trong `stateHash`. |
| `apps/web/src/sim/sim-state.ts` | Trường `signals: SignalView | null`, nhánh `signals`, xoá khi `scenarioLoaded` | M3 thêm trường trạng thái định tuyến vào `SimUiState`; giữ cả hai, `INITIAL_SIM_STATE` khởi tạo mặc định. |
| `apps/web/src/sim/store.ts` | Thêm `createSimStore()`; `simStore` và `useSimStore` giữ nguyên | M3 nếu thêm action chỉ thêm vào object trong `createSimStore`. |
| `apps/web/src/sim/SimControls.tsx` | **M4 không sửa** | M3 tự do thêm công tắc dẫn đường/chống bầy đàn; M4 đặt nút chế độ đèn và ép pha ở `SignalPanel.tsx` mới. |
| `apps/web/src/App.tsx` | Nút `So sánh`, nhánh `CompareView`, `SignalLayer`, `SignalPanel` trong aside | M3 nếu thêm lớp đường/lớp A*: đặt `<RouteLayer .../>` cạnh `VehicleLayer`/`SignalLayer` trong `map-wrap`; nếu thêm tab bảng bên phải, giữ `SignalPanel` hoặc chuyển vào tab "Đèn". |
| `pnpm-lock.yaml` | Thêm importer `apps/bench` (workspace only) | M3 nếu không thêm gói thì không đổi; nếu có, chạy `pnpm install` gộp cả hai. |
| `apps/web/src/sim/sim.worker.ts` | Không sửa (host xử lý lệnh M4) | M3 nếu thêm kịch bản/khởi tạo định tuyến sửa ở đây, không xung đột M4. |

## Tự soát theo spec

| Yêu cầu (spec) | Ở đâu | Kiểm chứng |
|---|---|---|
| Cảm ứng: kéo dài xanh mỗi lần có xe đến trong khe 3 s, trần 60 s (5.2) | Task 2 (`signal-params.ts`, `runtime.ts`) | `runtime.test.ts`: không xe xanh 7 s → vàng 3 s → đỏ 1 s; hết xe 3 s thì vàng; có xe liên tục dừng ở 60 s |
| Max-pressure: áp lực = Σ(hàng chờ vào − hàng chờ ra) theo chuyển động pha, chọn pha áp lực lớn nhất (5.2) | Task 2 (`detect.ts`, `pressure.ts`, `runtime.ts`) | `pressure.test.ts` (tính tay + thuộc tính); `runtime.test.ts` ca giữ pha kẹt hơn, đổi pha sau 7 s |
| Max-pressure: xanh tối thiểu 7 s, không hướng nào chờ quá 90 s (5.2, 9 M4, 10) | Task 2 | `pressure.test.ts` thuộc tính vẫn tôn trọng 7 s; `runtime.test.ts`: ép chờ chạm 86 + 4 = 90 s, `maxGroupWaitS()` = 90; test thuộc tính fast-check (seed bất kỳ, tải 300–1200 xe/giờ mỗi cặp cửa, 900 bước, 100 lần thử mặc định) đều ≤ 90 s |
| Làn sóng xanh: offset dọc trục Đinh Tiên Hoàng – Tràng Tiền theo vận tốc mục tiêu, áp cho cố định và cảm ứng (5.2) | Task 1 (`green-wave.ts`, `system.ts`), Task 2 (`runtime.ts` khởi đầu theo kế hoạch có offset) | `green-wave.test.ts`: 2 bộ điều khiển, 207,69 m, `groupStateAt` xanh đúng lúc xe tới với 30/20/40 km/h; `runtime.test.ts`: đèn cảm ứng khởi đầu nhóm 1 tại `c:n75618029` |
| Điều khiển tay ghi đè pha có thời hạn; lệnh `setPhase`, `setSignalMode` có ack/error (3.3, 5.2) | Task 2 (`runtime.setPhase`), Task 3 (`sim-host`) | `runtime.test.ts`: ghi đè 5 s rồi trả về kế hoạch, từ chối pha/nút/thời lượng sai; `sim-host.test.ts`: ack/`BAD_ARGUMENT`/`NO_SCENARIO`, `manualRemainingS = 12`; e2e `sim-contract` cập nhật |
| Hiển thị: vòng pha mỗi nút; hover hiện áp lực từng pha; biểu đồ thời gian – quãng đường làn sóng xanh (5.2) | Task 6 (helper), Task 7 (`SignalLayer`, `SignalPanel`, `GreenWaveChart`, `App`, CSS) | `green-wave-chart.test.ts`; e2e `m4-signals.spec.ts` (24 vòng, tooltip có áp lực/chờ, dải xanh cho 2 bộ điều khiển trục, ép pha, đổi chế độ); ảnh `m4-den-thong-minh.png` |
| Benchmark CLI `apps/bench`: mỗi chế độ 10 seed × 3 kịch bản; KPI trung bình + KTC 95% t-Student: thời gian chờ TB, hàng đợi dài nhất, thông lượng PCU/phút, thời gian chuyến TB, số xe né kẹt (0 nếu chưa có M3) (5.6) | Task 4 (`apps/bench`), Task 5 (`cli.ts`) | `stats.test.ts` (bảng t, ví dụ tính tay); `report.test.ts`; `pnpm bench` in đủ 5 KPI × 3 chế độ × 3 kịch bản, `Xe né kẹt: 0`, KTC 95%; số thật ở trên |
| Chế độ So sánh: chia đôi bản đồ, hai Worker cùng seed, KPI cạnh nhau kèm chênh lệch % (6) | Task 6 (`compare-kpi.ts`, `createSimStore`), Task 7 (`compare-sim.ts`, `CompareView.tsx`, `App.tsx`) | `compare-kpi.test.ts`; e2e `m4-compare.spec.ts` (2 bản đồ, 2 Worker cùng kịch bản/seed, 7 dòng KPI hai bên + chênh lệch %, 2 lớp xe vẽ); ảnh `m4-so-sanh.png` |
| Tiêu chí M4: max-pressure không vi phạm trần chờ 90 s; chế độ thông minh thắng Webster về thời gian chờ ở cả 3 kịch bản, KTC 95% không chồng nhau (9) | Task 2, Task 4–5, Task 7 | Test thuộc tính `runtime.test.ts`; `pnpm bench` và `pnpm bench:check` tự khẳng định `smartBeatsBaseline` cho cả 3 kịch bản; số thật ở mục trên |
| Bản benchmark rút gọn chạy trong `pnpm check` (10) | Task 4–5 (`package.json`, `cli.ts --check`) | `pnpm check` chạy `pnpm bench:check` 10 seed × 900 s, 17–19 s, 3 kịch bản ĐẠT |
| Hợp đồng lệnh/sự kiện có kiểu, `ack`/`error` có mã, không bỏ im lặng (2, 3.3, 11) | Task 2 (`shared`), Task 3 (`sim-host`) | `sim-protocol.test.ts` M2 vẫn xanh; `sim-host.test.ts` 16 test; e2e `sim-contract.spec.ts` |
| `packages/sim` không import DOM/React/mạng; mỗi tệp < 300 dòng; TDD (3.1, 10) | Tất cả task | Luật ESLint M2 giữ nguyên; mọi tệp mã M4 ≤ 287 dòng; mỗi task test trước, mã sau |
| Giao diện tiếng Việt, số vi-VN, desktop trước, mobile xem được (6) | Task 7 | Bảng/chuỗi tiếng Việt trong `SignalPanel`, `CompareView`, `formatReport`, e2e; CSS responsive `.compare-panes` và `@media 720px` sẵn có |
| Ảnh chụp e2e khi có biến môi trường vào `docs/screens/m4-*.png` | Task 7 | `M4_SCREENSHOT=1 pnpm test:e2e` tạo `docs/screens/m4-den-thong-minh.png`, `m4-so-sanh.png` |
