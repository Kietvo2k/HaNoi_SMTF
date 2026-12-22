# Thiết kế sửa lỗi đường xá, cầu, xe chạy và giao diện (2D, `map3d/` & UI)

Ngày: 21/12/2026 · Nhánh: `fix/roads-bridges-ui` · Phạm vi: `@smtf/shared`, `@smtf/network`, `@smtf/web` (`2D`, `map3d/`, `UI`), `data/hoan-kiem`.

## 1. Mục tiêu và ranh giới phối hợp

Khắc phục các lỗi hình học đường, thiếu cầu/đảo thực tế Hà Nội, tỉ lệ/di chuyển xe, và lỗi tràn/bố cục UI được phát hiện khi chạy web local (`http://127.0.0.1:5173/`) và đối chiếu với bản gốc `SaiGon_SMTF`.

**Ranh giới cứng (tránh xung đột với nhánh `gd1/m8-city3d` và bảo toàn lõi `sim`):**
- **Không sửa `packages/sim`** và không thay đổi `data/hoan-kiem/network.json` hay kịch bản OD; toàn bộ golden hash và benchmark M3/M4/M5 giữ nguyên tuyệt đối.
- **Không tạo hoặc sửa `apps/web/src/city3d/`**, `data/hoan-kiem/city/`, hay mở rộng bbox `area.json` — không gian đó giữ nguyên cho kế hoạch [M8 Thành phố 3D](../plans/2026-12-21-m8-thanh-pho-3d.md).
- Mọi tệp mã mới/sửa phải dưới **300 dòng**, một tệp một việc, import tương đối ghi đuôi `.ts`/`.tsx`, không `enum`/`namespace`, chữ tiếng Việt có dấu UTF-8 LF, và `pnpm check` phải xanh hoàn toàn.

---

## 2. Dữ liệu nền & cảnh quan thực tế Hà Nội (`packages/network`, `data/hoan-kiem`)

### 2.1 Cắt lỗ đảo trên mặt nước trong `basemap.ts`
- Mở rộng [basemap.ts](file:///d:/FilelaptrinhD/SMTF_REFACTOR/packages/network/src/basemap.ts) hàm `buildBasemap`: với mọi `relation` nước (`natural=water` / `water` / `landuse=reservoir`), ngoài các ring `outer`, lấy thêm các ring `inner` (qua `joinRings`), gắn làm các lỗ (`holes`) vào `Polygon.coordinates` của feature `outer` chứa chúng (dùng kiểm tra điểm trong đa giác).
- Kết quả trực tiếp trên dữ liệu hiện tại (`osm-raw.json`): `Hồ Hoàn Kiếm` (`relation 198437`) tự động hiện ra **Đảo Ngọc** (`way 39168425`) và **Đảo Rùa** (`way 9566428`), và dải nước Đông Bắc giữ đúng cù lao/bãi nổi (`inner: 1559227022`). Cấu trúc kiểu `Basemap` (`WaterFeature`) giữ nguyên nên không phá `loadBasemap` hay `hoan-kiem.test.ts`.

### 2.2 Tệp cảnh quan & cầu `data/hoan-kiem/landmarks.json`
- Thêm bộ trích xuất xác định `packages/network/src/landmarks.ts` (gọi từ `build-network.ts`, lưu ra `data/hoan-kiem/landmarks.json`, không tải mạng lúc chạy) và kiểu `LandmarksData` trong `@smtf/shared`:
  - `islands`: trích từ `osm-raw.json` gồm `Đảo Ngọc` (`39168425`) và `Đảo Rùa` (`9566428`), kèm toạ độ tâm mốc công trình (`Đền Ngọc Sơn`, `Tháp Rùa`).
  - `bridges`:
    - `Cầu Thê Húc` (`way 9566542`, `kind: 'footbridge'`, nối bờ Đinh Tiên Hoàng ra Đảo Ngọc).
    - `Hướng đi Trần Quang Khải` (`way 10231816`, `kind: 'ramp'`, `lanes: 2`, `layer: 1`).
    - `Hướng đi cầu Chương Dương` (`way 37449813` nối tiếp `947778238`, `kind: 'ramp'`, `lanes: 2`, `layer: 1`).
- Thêm test đơn vị trong `packages/network/src/hoan-kiem.test.ts` (và `basemap.test.ts`) kiểm: `Hồ Hoàn Kiếm` có ≥ 2 inner rings, `landmarks.json` chứa đủ `Đảo Ngọc`, `Đảo Rùa`, `Cầu Thê Húc`, và 2 nhánh dẫn cầu Chương Dương – Trần Quang Khải.

---

## 3. Đường xá 2D & 3D

### 3.1 Bản đồ 2D (`apps/web/src/map/NetworkMap.tsx`, `apps/web/src/sim/HeatLayer.tsx`)
- **Đảo & cầu trên 2D:** Thêm nguồn/lớp cho `landmarks`: tô xanh cây cỏ nhẹ cho `Đảo Ngọc` & `Đảo Rùa`, vẽ **Cầu Thê Húc** màu đỏ son cong nối bờ ra Đảo Ngọc, và vẽ 2 nhánh dẫn cầu Chương Dương – Trần Quang Khải với viền cầu rõ nét.
- **Độ rộng đường tỉ lệ theo mét khi zoom gần:** Trong `NetworkMap.tsx` (lớp `duong`) và `HeatLayer.tsx` (lớp `nhiet`), thay `line-width` hằng pixel bằng biểu thức MapLibre `interpolate` (`exponential`, base `2`) theo `zoom` dựa trên `lanes * 3.2 m` quy đổi pixel ở vĩ độ `21,03°` (kẹp tối thiểu ở zoom tổng quan `zoom ≤ 15` để giữ nét mảnh dễ đọc, tăng đúng tỉ lệ mét ở `zoom 16..20`). Nhờ đó ở zoom gần xe chạy nằm gọn trong lòng đường thay vì trôi ra ngoài mép.
- **Đánh dấu phố đi bộ cuối tuần:** Khi kịch bản đang chọn là `toi-cuoi-tuan`, vẽ thêm lớp viền/nét đứt nhấn mạnh các tuyến thuộc `rules.pedestrianWeekend` (`Phố Đinh Tiên Hoàng`, `Phố Lê Thái Tổ`, `Phố Hàng Khay`) kèm nhãn chú giải gọn trong bảng chú thích.

### 3.2 Hình học đường 3D (`apps/web/src/map3d/ribbon.ts`, tách helper nếu gần 300 dòng)
- **Thống nhất chuẩn làn 3,2 m:** Đặt `LANE_WIDTH_M = 3.2` khớp `packages/sim/src/engine/params.ts`.
- **Tách dải hai chiều, xoá z-fighting:** Với mỗi cạnh `edge`:
  - Kiểm tra có cạnh ngược chiều hay không (`hasReverse`: tồn tại cạnh có `from === edge.to && to === edge.from`, khớp logic `edgeTwoWay` trong `sim`).
  - Cạnh **một chiều**: tâm dải trùng tim cạnh (`offset = 0`), bề rộng `lanes * 3.2 m`.
  - Cạnh **hai chiều**: tâm dải dịch sang **bên phải** hướng đi một khoảng `(lanes / 2) * 3.2 m`, bề rộng `lanes * 3.2 m`. Hai chiều xuôi/ngược nằm cạnh nhau không chồng lấn mặt phẳng, khớp chính xác toạ độ ngang của xe trong `snapshot.ts` (`(lane + 0.5) * 3.2 m`).
- **Mặt đường nhựa & lấp kín ngã tư:**
  - Tại mọi node có ≥ 2 cạnh nối vào/ra, dựng đĩa/nút giao nhựa đường (`ROAD_JUNCTION_Z_M = 0.075 m`, bán kính theo nửa bề rộng nhánh lớn nhất tại nút) nằm ngay dưới mặt dải đường (`ROAD_Z_M = 0.08 m`) để bịt kín khe hở góc giao.
  - Màu nền mặc định chuyển sang nhựa đường tối (`#2f3640`). Khi `Nhiệt kẹt` bật, `updateRoadHeat` tô màu v/c theo làn/cạnh trực tiếp lên mặt đường nhựa (với 2 chiều tách làn rõ ràng).
- **Lớp vạch kẻ đường nổi trên mặt nhựa & lớp nhiệt (`z = 0.095 m`):**
  - Vạch tim đường màu vàng cho đường hai chiều.
  - Vạch phân làn trắng đứt quãng cho cạnh ≥ 2 làn.
  - Vạch dừng trắng ngang cuối cạnh trước các nút có đèn.
  - Vạch nằm ở độ cao nhỉnh hơn mặt đường/nhiệt (`0.095 m` > `0.08 m`) nên luôn sắc nét dù bật hay tắt Nhiệt kẹt (giống phong cách `SaiGon_SMTF`).

---

## 4. Cầu 3D, xe chạy & cột đèn (`apps/web/src/map3d`, `apps/web/src/sim`)

### 4.1 Cầu & công trình quanh hồ 3D (`apps/web/src/map3d/landmarks3d.ts`)
- **Đảo Ngọc & Đảo Rùa:** Dựng mặt đất/công viên xanh nổi cao hơn mặt nước (`z = 0.15 m`), kèm mô hình tối giản **Tháp Rùa** (đế + 3 tầng mái vòm đặc trưng) trên Đảo Rùa và cụm mái ngói **Đền Ngọc Sơn** trên Đảo Ngọc.
- **Cầu Thê Húc:** Dựng cầu gỗ vòm cong màu đỏ son (`#b91c1c`) nối bờ ra Đảo Ngọc (độ cao vòm cong từ `0.35 m` lên `1.8 m` trên mặt nước, gồm bản mặt cầu + lan can/trụ hai bên).
- **Cầu / nhánh dẫn Trần Quang Khải – Chương Dương:** Dựng bản mặt cầu bê tông có độ dày (`1,0 m`), dốc lên mượt từ đầu nối mặt đường Trần Quang Khải (`0,08 m`, phía nam: cuối `10231816` và đầu `947778238`) tới đầu cầu phía bắc (`4,5 m`: đầu `10231816` và cuối `37449813`), kèm lan can hai bên và trụ cầu đặt dọc tuyến.

### 4.2 Xe 3D đa khối & chuyển động mượt (`apps/web/src/map3d/vehicle-models.ts`, `vehicle-matrix.ts`, `frames.ts`)
- **Tỉ lệ hiển thị:** Điều chỉnh `vehicleDisplayScale(zoom)` trong `vehicle-matrix.ts` với `VEHICLE_SCALE_MAX = 1.8` và `VEHICLE_SCALE_FULL_ZOOM = 17.5` (zoom ≥ 17,5 đúng `1×`, tầm xa tối đa `1,8×`) — loại bỏ tình trạng xe phình to đè làn và cột đèn.
- **Tạo hình đa khối gọn nhẹ (1 `BufferGeometry`/loại, `InstancedMesh`):**
  - **Xe máy (`cls = 0`):** khung xe + 2 bánh + thân người lái + mũ bảo hiểm (màu đỉnh sẵn + hỗ trợ nhân màu `instanceColor` theo bảng màu tự nhiên).
  - **Ô tô (`cls = 1`):** thân dưới + cabin vát + dải kính tối + đèn trước/sau.
  - **Xe buýt (`cls = 2`):** thân dài + dải cửa sổ hai bên + kính lái + cụm điều hoà nóc.
  - Giữ số tam giác mỗi xe thấp (~40–80 tam giác/xe, tổng ~150k–220k tam giác cho 3.000 xe) để đảm bảo **≥ 20 FPS trên SwiftShader headless** theo cổng kiểm `m7-3d.spec.ts`.
  - Gắn `instanceColor` tất định theo `vehicleId` (từ `buf[o]` trong snapshot) theo bảng màu xe Hà Nội thực tế (xe máy đa sắc, ô tô trắng/bạc/đen/xanh/đỏ đậm, buýt xanh dương/vàng-đỏ Hà Nội).
- **Nội suy qua ngã tư mượt (`frames.ts`):** Giữ nội suy tuyến tính vị trí và `lerpAngle` có kẹp độ trễ hợp lý khi chuyển giữa hai cạnh nối tiếp để xe không xoay giật góc gắt.
- **Cột đèn 3D đặt đúng mép vỉa hè (`three-scene.ts`):** Thay vì đặt cột đèn ngay tại tâm `node` (giữa nút giao), tính vị trí lùi ra mép đường ngoài cùng tại góc nút giao (ngoài bán kính đường lớn nhất + `1.2 m`), thêm cần vươn ngang hướng vào nút và đầu đèn hiển thị trạng thái pha rõ ràng.

### 4.3 Thanh góc nhìn tham quan nhanh 3D (`apps/web/src/map3d/CameraPresets.tsx`)
- Khi `mode3d === true`, hiển thị một thanh nổi gọn góc trên trái bản đồ gồm 4 nút:
  - `Toàn cảnh` (trả về bbox mặc định ở `pitch 58°`, `bearing 0°`)
  - `Hồ Gươm – Cầu Thê Húc` (zoom `17.4`, `pitch 60°`, hướng nhìn cầu Thê Húc & Đảo Ngọc)
  - `Tràng Tiền – Hàng Khay` (zoom `17.6`, `pitch 58°`, ngã tư trung tâm)
  - `Trần Quang Khải – Chương Dương` (zoom `16.8`, `pitch 58°`, cụm nhánh dẫn cầu)
- Các nút dùng `map.flyTo(...)`, có `aria-label` rõ ràng và đạt chuẩn WCAG 2.1 A/AA.

---

## 5. Sửa trọn bộ lỗi UI (`apps/web/src`)

1. **Cắt tràn overlay bản đồ (`styles.css`):** Thêm `overflow: hidden` cho `.map-wrap` để vòng pha đèn (`SignalLayer`), chấm vi phạm (`ViolationLayer`), viền/badge gating (`GatingLayer`) và tooltip không bao giờ tràn đè lên sidebar hay `Dòng thời gian`.
2. **Chế độ So sánh (`App.tsx`, `styles.css`):**
   - Chỉ render `<TopBar send={sim.send} />` khi `!compare` (bỏ thanh điều khiển đơn bị trùng phía trên `CompareView`).
   - Đặt `.compare-controls input[type=number] { width: 5em; }` để ô `Seed` không giãn rộng.
   - Chỉnh `.compare-map { height: clamp(220px, 37vh, 340px); }` và nén padding bảng KPI để trọn bộ 7 dòng KPI hiển thị đủ trên màn hình `1280×800`.
3. **Thuyết trình, Vi phạm & MFD (`styles.css`, `InfoTabs.tsx`):**
   - Trên `@media (min-width: 721px)` (desktop), đặt `.app { height: 100dvh; overflow: hidden; }` và `.workspace { min-height: 0; overflow: hidden; }` để khi chuyển cảnh `Thuyết trình` gọi `scrollIntoView`, chỉ `<aside>` cuộn bên trong, giữ cố định `header` và `PresentationBar`. Mobile (`≤ 720px`) giữ nguyên `.workspace { overflow-y: auto; }` để bảo toàn hành vi cuộn qua `Dòng thời gian` của test `m6-giao-dien.spec.ts`.
   - Bảng `Vi phạm`: thu gọn `font-size: 11px` và độ rộng cột hợp lý để không bị cuộn ngang cắt cột `Xe` trong khung sidebar `320px`.
   - Đồ thị MFD (`MfdChart`): nếu `sx(mfd.kc) > W - 55`, đổi sang `textAnchor="end"` và `x={sx(mfd.kc) - 3}` để nhãn `k_c 7,5` không bị cắt ở mép phải SVG.

---

## 6. Kiểm thử & nghiệm thu

- **Unit tests (TDD trước khi sửa code):**
  - `packages/network`: kiểm `basemap.ts` giữ đúng `inner` holes cho `Hồ Hoàn Kiếm`; kiểm `landmarks.ts` trích xuất đủ đảo và cầu từ `osm-raw.json`.
  - `apps/web/src/map3d`: cập nhật & bổ sung `ribbon.test.ts` (3,2 m, tách 2 chiều không trùng toạ độ, nút giao, vạch kẻ đường, nhiệt kẹt), `vehicle-matrix.test.ts` (`VEHICLE_SCALE_MAX = 1.8`, tạo hình đa khối), `landmarks3d.test.ts` (đảo + cầu Thê Húc + dốc Chương Dương không NaN).
- **E2E & Cổng kiểm:**
  - Chạy `CI=1 pnpm check` (typecheck, lint, Vitest, `bench:check`, build, Playwright toàn bộ spec kể cả `m7-3d` 3.000 xe ≥ 20 FPS trên SwiftShader, `m6-a11y`, `m6-giao-dien`, `m6-thuyet-trinh`, `m4-compare`).
  - Khởi động web local `http://127.0.0.1:5173/`, dùng subagent `browser` + Playwright chụp ảnh bằng chứng sau sửa ở 2D, 3D (zoom ngã tư, Cầu Thê Húc, Trần Quang Khải – Chương Dương), So sánh, Thuyết trình và đối chiếu trực tiếp.
