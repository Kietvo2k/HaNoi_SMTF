# Kế hoạch triển khai sửa đường xá, cầu, xe chạy và giao diện (2D, `map3d/` & UI)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sửa triệt để lỗi hình học đường 2D/3D, bổ sung đảo & cầu thực tế Hà Nội (`Đảo Ngọc`, `Đảo Rùa`/Tháp Rùa, `Cầu Thê Húc`, nhánh cầu `Trần Quang Khải – Chương Dương`), chuẩn hoá tỉ lệ & tạo hình xe 3D mượt mà (`≥ 20 FPS`), và khắc phục toàn bộ lỗi UI tràn/bố cục trên nhánh `fix/roads-bridges-ui`.

**Architecture:** Tách sạch dữ liệu cảnh quan tĩnh `landmarks.json` và lỗ đảo `basemap.ts` từ `osm-raw.json` mà không đụng `network.json` hay `packages/sim/` (bảo toàn 100% golden hash & benchmark). Dựng lại hình học đường 3D (`3,2 m` tách 2 chiều hết z-fighting + đệm ngã tư + vạch kẻ nổi trên lớp nhiệt), cầu/đảo 3D, xe đa khối gọn nhẹ 1 `InstancedMesh`/loại, và hoàn thiện bố cục CSS/React ở 2D, So sánh, Thuyết trình, MFD, Vi phạm.

**Tech Stack:** TypeScript strict, React 19, MapLibre GL 5, Three.js 0.187, Vitest, Playwright (SwiftShader).

## Global Constraints
- Làm toàn bộ trong worktree `D:\FilelaptrinhD\SMTF_REFACTOR-gemini` (nhánh `fix/roads-bridges-ui`); không chạm `D:\FilelaptrinhD\SMTF_REFACTOR`, `D:\FilelaptrinhD\SMTF_REFACTOR-wt\`, `apps/web/src/city3d/`, `data/hoan-kiem/city/`, `packages/sim/`.
- Mọi tệp mã mới/sửa **< 300 dòng**, một tệp một việc; import tương đối ghi đuôi `.ts`/`.tsx`; không dùng `enum`/`namespace`.
- Chữ hiển thị tiếng Việt có dấu; tệp UTF-8, LF.
- TDD: viết test hỏng trước, thấy đỏ, viết mã tối thiểu làm xanh, commit từng task.
- Kết thúc bằng `CI=1 pnpm check` xanh (kiểm cổng `4173` trước khi chạy e2e) và chụp ảnh bằng chứng web thực tế.

---

### Task 1: Đảo trên mặt nước (`basemap.ts`) và dữ liệu cầu/cảnh quan `landmarks.json`

**Files:**
- Modify: `packages/shared/src/network-types.ts`, `packages/shared/src/index.ts`
- Modify: `packages/network/src/basemap.ts`, `packages/network/src/load.ts`, `packages/network/src/index.ts`, `packages/network/scripts/build-network.ts`
- Create: `packages/network/src/landmarks.ts`, `packages/network/src/basemap.test.ts`, `packages/network/src/landmarks.test.ts`
- Modify: `packages/network/src/hoan-kiem.test.ts`
- Regenerate: `data/hoan-kiem/basemap.json`, `data/hoan-kiem/landmarks.json` (giữ nguyên `network.json`)

**Interfaces:**
- Produces in `@smtf/shared`: `IslandLandmark`, `BridgeLandmark`, `LandmarksData`.
- Produces in `@smtf/network`: `buildLandmarks(index: OsmIndex): LandmarksData`, `loadLandmarks(json: unknown): LandmarksData`.

- [ ] **Step 1: Write failing tests** in `packages/network/src/basemap.test.ts`, `packages/network/src/landmarks.test.ts`, and extend `packages/network/src/hoan-kiem.test.ts` to assert:
  - `buildBasemap` preserves `inner` rings as polygon holes (`Hồ Hoàn Kiếm` has `coordinates.length === 3`).
  - `buildLandmarks` extracts `Đảo Ngọc` (`39168425`), `Đảo Rùa` (`9566428`), `Cầu Thê Húc` (`9566542`), `Hướng đi Trần Quang Khải` (`10231816`), `Hướng đi cầu Chương Dương` (`947778238` + `37449813`).
- [ ] **Step 2: Run tests to verify failure** (`pnpm --filter @smtf/network test`).
- [ ] **Step 3: Implement types, `basemap.ts` inner holes (`pointInRing` + `joinRings`), `landmarks.ts`, `loadLandmarks`, update `build-network.ts` and regenerate `basemap.json` + `landmarks.json`**. Verify `git diff data/hoan-kiem/network.json` is empty.
- [ ] **Step 4: Run tests to verify pass** (`pnpm --filter @smtf/shared typecheck && pnpm --filter @smtf/network test`).
- [ ] **Step 5: Commit** (`feat(network): cắt lỗ đảo mặt nước và xuất dữ liệu cầu/đảo landmarks.json`).

---

### Task 2: Nâng cấp bản đồ 2D (độ rộng theo mét, đảo/cầu, phố đi bộ cuối tuần)

**Files:**
- Modify: `apps/web/src/data/hoan-kiem.ts`
- Create: `apps/web/src/map/landmarks-geojson.ts`, `apps/web/src/map/landmarks-geojson.test.ts`
- Modify: `apps/web/src/map/NetworkMap.tsx`, `apps/web/src/sim/HeatLayer.tsx`, `apps/web/src/map3d/Scene3D.tsx`, `apps/web/src/App.tsx`

**Interfaces:**
- Produces: `islandsToGeoJson`, `bridgesToGeoJson`, `pedestrianToGeoJson` in `landmarks-geojson.ts`.
- Consumes: `landmarks`, `rules` from `apps/web/src/data/hoan-kiem.ts`.

- [ ] **Step 1: Write failing tests** in `apps/web/src/map/landmarks-geojson.test.ts` checking `islandsToGeoJson`, `bridgesToGeoJson`, `pedestrianToGeoJson` (matching `rules.pedestrianWeekend`) and `meterWidthExpr(lanes)` validity.
- [ ] **Step 2: Run test to verify failure** (`pnpm --filter @smtf/web test`).
- [ ] **Step 3: Implement `landmarks-geojson.ts`, update `hoan-kiem.ts`, `NetworkMap.tsx` (zoom-interpolated meter widths, two-way offset alignment, island/bridge/pedestrian layers + legend chip), `HeatLayer.tsx` (matching zoom-interpolated widths), `Scene3D.tsx` (`HIDDEN_2D_LAYERS` hides new 2D landmark/pedestrian layers in 3D), `App.tsx` (pass `scenarioId`)**.
- [ ] **Step 4: Run tests + typecheck** (`pnpm --filter @smtf/web typecheck && pnpm --filter @smtf/web test`).
- [ ] **Step 5: Commit** (`feat(web): vẽ đảo/cầu 2D, bề rộng đường theo mét và tuyến phố đi bộ`).

---

### Task 3: Hình học đường 3D (`3,2 m`, tách 2 chiều hết z-fighting, đệm ngã tư, vạch kẻ nổi trên lớp nhiệt)

**Files:**
- Modify: `apps/web/src/map3d/ribbon.ts`, `apps/web/src/map3d/ribbon.test.ts`
- Create: `apps/web/src/map3d/road-markings.ts`, `apps/web/src/map3d/road-markings.test.ts`

**Interfaces:**
- Produces: `LANE_WIDTH_M = 3.2`, `buildRoads`, `updateRoadHeat` (separated two-way ribbons + junction octagons + asphalt default color `#2f3640`).
- Produces: `buildRoadMarkings(network, origin, unitsPerMeter): { positions: Float32Array; colors: Float32Array; vertexCount: number }` in `road-markings.ts` (`MARKING_Z_M = 0.098`).

- [ ] **Step 1: Write/update failing tests** in `ribbon.test.ts` (assert `LANE_WIDTH_M === 3.2`, two-way pair shifted right so forward/backward ribbons do not share identical XY, junction pads present, asphalt default color, heat colors toggle cleanly) and `road-markings.test.ts` (yellow centerline on two-way, dashed lane dividers on ≥ 2 lanes, white stop lines at signalized nodes, `z = MARKING_Z_M * u`).
- [ ] **Step 2: Run tests to verify failure** (`pnpm --filter @smtf/web test`).
- [ ] **Step 3: Implement `ribbon.ts` and `road-markings.ts` (< 260 lines each)**.
- [ ] **Step 4: Run tests to verify pass** (`pnpm --filter @smtf/web test`).
- [ ] **Step 5: Commit** (`feat(map3d): đồng bộ làn 3,2 m, tách hai chiều, vá ngã tư và vạch kẻ đường 3D`).

---

### Task 4: Cầu & công trình quanh hồ 3D (`Đảo Ngọc`, `Tháp Rùa`, `Cầu Thê Húc`, dốc cầu `Chương Dương`)

**Files:**
- Create: `apps/web/src/map3d/landmarks3d.ts`, `apps/web/src/map3d/landmarks3d.test.ts`

**Interfaces:**
- Produces: `buildLandmarksGroup(landmarks: LandmarksData, origin: Origin, u: number): THREE.Group`.

- [ ] **Step 1: Write failing test** in `landmarks3d.test.ts` verifying non-empty valid geometry (no NaN), Cầu Thê Húc arch vertex heights > `WATER_Z_M`, Chương Dương ramp endpoints sloping from ~`0.08 m` at Trần Quang Khải end to `4.5 m` at northern approach, and island/tower meshes present.
- [ ] **Step 2: Run test to verify failure** (`pnpm --filter @smtf/web test`).
- [ ] **Step 3: Implement `landmarks3d.ts` (< 270 lines)** with green islands (`z = 0.14 m`), low-poly tree instances (`InstancedMesh`), Tháp Rùa & Đền Ngọc Sơn silhouettes, curved red Cầu Thê Húc arch + railings, and concrete Chương Dương – Trần Quang Khải ramps (`1.0 m` deck thickness + piers + parapets).
- [ ] **Step 4: Run test to verify pass** (`pnpm --filter @smtf/web test`).
- [ ] **Step 5: Commit** (`feat(map3d): dựng Cầu Thê Húc, Đảo Ngọc/Tháp Rùa và dốc cầu Chương Dương 3D`).

---

### Task 5: Xe 3D đa khối gọn nhẹ, tỉ lệ `1×–1,8×`, màu tự nhiên, cột đèn vỉa hè & làm mượt hướng

**Files:**
- Create: `apps/web/src/map3d/vehicle-models.ts`, `apps/web/src/map3d/vehicle-models.test.ts`
- Modify: `apps/web/src/map3d/vehicle-matrix.ts`, `apps/web/src/map3d/vehicle-matrix.test.ts`
- Modify: `apps/web/src/map3d/signals.ts`, `apps/web/src/map3d/signals.test.ts`
- Modify: `apps/web/src/map3d/three-scene.ts`, `apps/web/src/sim/frames.ts`

**Interfaces:**
- Produces: `buildVehicleGeometry(cls: number): THREE.BufferGeometry`, `vehicleColorRgb(id: number, cls: number): readonly [number, number, number]` in `vehicle-models.ts`.
- Produces: `signalPolePositions(network: NetworkData, origin: Origin): Map<string, [number, number]>` in `signals.ts` (offset to sidewalk corner outside max incident road width).

- [ ] **Step 1: Write failing tests** in `vehicle-models.test.ts` (finite attributes, vertexColors present, triangle count per class ≤ 120 tris, valid front/bottom bounds), update `vehicle-matrix.test.ts` (`VEHICLE_SCALE_MAX === 1.8`, `VEHICLE_SCALE_FULL_ZOOM === 17.5`), and extend `signals.test.ts` (pole distance from node center exceeds road half-width + curb clearance).
- [ ] **Step 2: Run tests to verify failure** (`pnpm --filter @smtf/web test`).
- [ ] **Step 3: Implement `vehicle-models.ts`, `vehicle-matrix.ts`, `signals.ts`, update `three-scene.ts` (wire road markings, landmarks3d, sidewalk signal poles with mast arm + beacon, multi-part vehicles + `instanceColor`), and refine `frames.ts` turn smoothing**.
- [ ] **Step 4: Run tests + typecheck** (`pnpm --filter @smtf/web typecheck && pnpm --filter @smtf/web test`).
- [ ] **Step 5: Commit** (`feat(map3d): nâng cấp xe 3D đa khối đúng tỉ lệ, cột đèn vỉa hè và ghép cảnh 3D`).

---

### Task 6: Thanh góc nhìn tham quan nhanh 3D (`CameraPresets.tsx`)

**Files:**
- Create: `apps/web/src/map3d/CameraPresets.tsx`, `apps/web/src/map3d/camera-presets.ts`, `apps/web/src/map3d/camera-presets.test.ts`
- Modify: `apps/web/src/map3d/Scene3D.tsx`

**Interfaces:**
- Produces: `CAMERA_PRESETS` (`Toàn cảnh`, `Hồ Gươm – Cầu Thê Húc`, `Tràng Tiền – Hàng Khay`, `Trần Quang Khải – Chương Dương`) & `CameraPresets` component.

- [ ] **Step 1: Write failing test** in `camera-presets.test.ts` checking all 4 presets have valid coordinates within/near Hoan Kiem bounds, positive zoom, pitch in `[50, 65]`, and non-empty Vietnamese labels.
- [ ] **Step 2: Run test to verify failure** (`pnpm --filter @smtf/web test`).
- [ ] **Step 3: Implement `camera-presets.ts` & `CameraPresets.tsx` and mount inside `Scene3D.tsx` when `enabled && status === 'ready'`**.
- [ ] **Step 4: Run test to verify pass** (`pnpm --filter @smtf/web test`).
- [ ] **Step 5: Commit** (`feat(map3d): thêm thanh góc nhìn tham quan nhanh cho chế độ 3D`).

---

### Task 7: Sửa toàn bộ lỗi UI & kiểm chứng toàn cục (`pnpm check` + ảnh web thực tế)

**Files:**
- Modify: `apps/web/src/styles.css`, `apps/web/src/App.tsx`, `apps/web/src/sim/InfoTabs.tsx`
- Test: `apps/web/src/sim/sim-web.test.ts` (hoặc unit test mới cho vị trí nhãn `k_c` / ẩn TopBar khi so sánh) + toàn bộ Playwright e2e

- [ ] **Step 1: Write unit/component test** verifying `MfdChart` label anchor flips left when `k_c` is near right edge and `TopBar` unmounts when Compare toggle is active.
- [ ] **Step 2: Run test to verify failure** (`pnpm --filter @smtf/web test`).
- [ ] **Step 3: Apply UI fixes**:
  - `.map-wrap { overflow: hidden }`
  - `@media (min-width: 721px)` locks `.app` & `.workspace` overflow so `header` & `PresentationBar` stay fixed while `aside` scrolls (`≤ 720px` mobile untouched)
  - `{!compare && <TopBar send={sim.send} />}` in `App.tsx`
  - `.compare-controls input[type=number] { width: 5em; }`, compact `.compare-map` & KPI table
  - Compact `.violation-table` fitting `320px` sidebar without horizontal scroll
  - `MfdChart` smart `textAnchor` for `k_c` label
  - Glassmorphic `.camera-presets` & `.pedestrian-legend` styles with WCAG contrast & `:focus-visible`.
- [ ] **Step 4: Check port `4173` free, run `CI=1 pnpm check` (typecheck, lint, test, bench:check, build, e2e including SwiftShader 3D FPS ≥ 20)**.
- [ ] **Step 5: Check `hop-thu/claude-gui-gemini.md` for Claude's reply, capture fresh local web screenshots (`http://127.0.0.1:5173/`) via browser subagent & Playwright, inspect every screenshot directly, commit final task**.
