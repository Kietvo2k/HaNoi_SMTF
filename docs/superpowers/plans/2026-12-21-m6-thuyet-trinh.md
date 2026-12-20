# Kế hoạch M6 — Thuyết trình và phát hành (nguyên mẫu nhánh `gd1/m6-proto`)

Ngày: 21/12/2026. Nhánh: `gd1/m6-proto`, gốc `08d7cfe` (M5), 7 commit M6: `886e8e0`, `3af9832`, `cf3a9ca`, `9f5ca76`, `769b628`, `f7d244b`, `805048e`.
Worktree: `D:/FilelaptrinhD/SMTF_REFACTOR-wt/m6-proto`. Không sửa repo chính/worktree khác; không push, không deploy.
Phạm vi: spec `docs/superpowers/specs/2026-12-20-hanoi-smtf-design.md` mục 6, mục 9 hàng M6, mục 10.

## Mục tiêu

1. 6 cảnh thuyết trình theo thứ tự: bình thường → cao điểm → tai nạn chặn đường → né kẹt → gating → cứu thương.
   Mỗi cảnh một câu chú thích + nút "Tiếp"; mỗi cảnh cấu hình sim tất định (kịch bản, seed, chế độ đèn,
   cạnh đóng, gating, cứu thương) chỉ qua lệnh Worker sẵn có.
2. Bổ sung mục 6 còn thiếu: thanh trên gom điều khiển, tab **Lớp hiển thị** bật/tắt 7 lớp với mặc định đúng spec
   (chỉ xe, nhiệt kẹt, vi phạm), **nhiệt kẹt** theo v/c làm mượt 10 s xanh lá → vàng → đỏ, tương tác bấm xe xem đường,
   bấm nút giao đổi pha, chuột phải cạnh chặn/mở đường, tab KPI, dòng thời gian dưới, định dạng số vi-VN.
3. Kiểm a11y cơ bản bằng `@axe-core/playwright` + kiểm tay role/name.
4. Phát hành Vercel tĩnh: chỉ chuẩn bị `vercel.json` + build `dist`; không deploy, không đăng nhập Vercel.
5. Tiêu chí xong: Playwright headless chạy hết 6 cảnh không lỗi console; bản build tĩnh mở được và
   không có request nào ra ngoài origin; ảnh `docs/screens/m6-canh-1..6.png` khi đặt `M6_SCREENSHOT`;
   `CI=1 pnpm check` xanh.

## Bảng task

| # | Task | Tệp chính | Giao diện / hành vi | Test chính | Trạng thái | SHA |
|---|---|---|---|---|---|---|
| 1 | Kho lớp hiển thị + tab "Lớp hiển thị" | `apps/web/src/sim/layers-store.ts` (+test), `LayersPanel.tsx`, `InfoTabs.tsx`, `RoutingControls.tsx`, `SignalPanel.tsx`, `ViolationLayer.tsx`, `App.tsx`, `styles.css`; sửa tối thiểu e2e m3/m4/m5 | 7 công tắc: xe, nhiệt kẹt, A*, đường ứng viên, gating, làn sóng xanh, vi phạm; mặc định chỉ xe + nhiệt kẹt + vi phạm bật; lớp vi phạm vẽ điểm đỏ trên bản đồ | `layers-store.test.ts`; e2e m3/m4/m5 giữ nguyên assert, chỉ mở tab Lớp hiển thị trước khi bấm công tắc đã dời | Xong | 886e8e0 |
| 2 | Nhiệt kẹt theo v/c làm mượt 10 s | `apps/web/src/sim/heat.ts` (+test), `HeatLayer.tsx`, `App.tsx`, `styles.css` | Gán xe trong ảnh chụp vào cạnh gần nhất (lưới không gian), v/c = mật độ / 0,14 PCU/(m·làn), làm mượt hàm mũ τ = 10 s, lớp MapLibre `nhiet` màu xanh lá → vàng → đỏ, bảng chú thích | `heat.test.ts` 4 test; e2e `m6-giao-dien` kiểm `data-heat-*`, bảng chú thích, tắt/bật | Xong | 3af9832 |
| 3 | Tương tác bản đồ: chuột phải chặn/mở cạnh, bấm xe xem đường | `closed-store.ts`, `edge-commands.ts` (+test), `vehicle-pick.ts` (+test), `MapInteractions.tsx`, `MapOverlays.tsx`, `SelectedVehiclePanel.tsx`, `emergency-pair.ts`, `App.tsx`, `useSim.ts` | Chuột phải cạnh mở menu chặn/mở (gửi `closeEdge`/`openEdge`), cạnh đóng tô đỏ gạch; bấm xe chọn xe gần nhất, hiện mã/loại/tốc độ/đoạn đường + tô đoạn đang đi; bảng đoạn đang chọn có nút chặn/mở; bấm vòng pha chọn bộ điều khiển | Unit test `vehicle-pick`, `edge-commands`; e2e `m6-giao-dien` (chuột phải, bấm xe, vòng pha) | Xong | cf3a9ca |
| 4 | Tab KPI, dòng thời gian, số vi-VN, a11y tab | `InfoTabs.tsx`, `KpiPanel.tsx`, `Timeline.tsx`, `format.ts` (+test), `SignalPanel.tsx`, `SignalLayer.tsx`, `GatingLayer.tsx`, `RoutingLayer.tsx`, `GreenWaveChart.tsx`, `NetworkMap.tsx`, `styles.css` | Đủ 5 tab KPI/MFD/Vì sao/Vi phạm/Lớp hiển thị; dòng thời gian dưới bản đồ có mốc quyết định/vi phạm/cứu thương; `fmtVi` cho số hiển thị; tab `role=tablist/tab/tabpanel`, `aria-controls`, `aria-labelledby`, mũi tên/Home/End, `tabIndex`; `:focus-visible`; tăng tương phản chữ phụ | `format.test.ts`; e2e `m6-giao-dien` kiểm tab mặc định, bàn phím, timeline | Xong | 9f5ca76 |
| 5 | 6 cảnh thuyết trình | `apps/web/src/present/scenes.ts` (+test), `PresentationBar.tsx`, `App.tsx`, `SimControls.tsx`, `e2e/m6-thuyet-trinh.spec.ts`, `docs/screens/m6-canh-1..6.png` | Nút "Thuyết trình"; mỗi cảnh câu chú thích + bộ đếm + nút "Tiếp" + "Thoát"; chuỗi lệnh Worker tất định rồi chạy 10×; đổi tab/lớp theo cảnh; đồng bộ ô chọn kịch bản/seed | `scenes.test.ts` 3 test; e2e chạy hết 6 cảnh, kiểm scenario/seed/mode/gating/emergency + routing + MFD, không lỗi console, không request ngoài origin; ảnh khi `M6_SCREENSHOT=1` | Xong | 769b628 |
| 6 | Thanh trên + cấu hình phát hành Vercel tĩnh | `TopBar.tsx`, `SimControls.tsx`, `SignalPanel.tsx`, `App.tsx`, `styles.css`, `vercel.json`, `e2e/m6-tinh.spec.ts`, ảnh cảnh chụp lại | Thanh trên gom kịch bản/seed/nạp, chạy-dừng-bước, tốc độ 1×/5×/10×, chế độ đèn; `vercel.json` build `@smtf/web` ra `apps/web/dist`, rewrite SPA về `/index.html`; không deploy | `m6-tinh` đọc `vercel.json`, mở `/trung-tam` trên bản build tĩnh, kiểm mọi request cùng origin/data/blob | Xong | f7d244b |
| 7 | A11y bằng axe + ổn định e2e So sánh + cổng kiểm | `e2e/m6-a11y.spec.ts`, `e2e/m4-compare.spec.ts`, `apps/web/package.json`, `pnpm-lock.yaml` | Quét axe WCAG 2.1 A/AA trang chính, 5 tab, thanh thuyết trình (0 vi phạm); kiểm tay role tablist/tab, nhãn Kịch bản/Seed, tên nút; chờ chênh lệch % khi hai bên So sánh cùng thời điểm (giữ nguyên assert) | `CI=1 pnpm check` xanh: typecheck, lint, 60 tệp/407 test, bench:check, build, 16 e2e | Xong | 805048e |

## Giả định

- Số liệu và kịch bản hiện có đủ cho 6 cảnh; không thêm kịch bản mới vào `data/`.
- Cạnh tai nạn dùng cạnh thật `9965723:0:f` (Phố Tràng Tiền, đã dùng ở e2e M3) để xe buộc đổi đường.
- "Né kẹt" = cùng kịch bản + cạnh đóng + tỷ lệ xe có app 60%, chống bầy đàn bật, đèn cố định.
- "Gating" = sang-cao-diem seed 7, max-pressure, bật `setGating`; "Cứu thương" = thêm `spawnEmergency`
  với cặp nút biên mặc định của bảng cứu thương (`defaultEmergencyPair`).
- Nhiệt kẹt ước lượng từ ảnh chụp xe 10 Hz (không thêm sự kiện mới vào hợp đồng Worker):
  v/c = PCU gán vào cạnh / (dài × làn) / 0,14; làm mượt hàm mũ τ = 10 s theo thời gian thực.
- "Bấm xe xem đường" hiển thị mã/loại/tốc độ/đoạn đường đang đi và tô đoạn đó; không dựng lộ trình đầy đủ
  vì hợp đồng ảnh chụp M2 (`SNAPSHOT_STRIDE = 6`) không có danh sách cạnh của từng xe.
- Lớp "làn sóng xanh" điều khiển biểu đồ làn sóng xanh ở bảng Đèn tín hiệu, không phải lớp hình học riêng trên bản đồ.
- Không sửa golden hash, không hạ ngưỡng benchmark, không skip/only; e2e cũ chỉ sửa 2 chỗ:
  mở tab Lớp hiển thị trước khi bấm công tắc đã dời, và chờ chênh lệch % khi So sánh đồng bộ thay vì đọc ngay.
- `vercel.json` đặt ở gốc repo, giả định người dùng để Root Directory trống khi import Vercel.

## Nhật ký cập nhật

- 21/12 khởi tạo kế hoạch, bắt đầu T1.
- 21/12 T1 xong (886e8e0): typecheck/lint/test xanh; e2e m3/m4/m5 xanh.
- 21/12 T2 xong (3af9832): `heat.test.ts` xanh; build + e2e sim-run xanh.
- 21/12 T3 xong (cf3a9ca): thêm `closed-store`, `edge-commands`, `vehicle-pick`, `MapInteractions`, `MapOverlays`,
  `SelectedVehiclePanel`; e2e `m6-giao-dien` xanh.
- 21/12 T4 xong (9f5ca76): tab KPI mặc định, dòng thời gian, vi-VN, a11y tab + focus/contrast;
  `format.test.ts` xanh; e2e m3/m4/m5/m6-giao-dien xanh.
- 21/12 T5 xong (769b628): 6 cảnh + `m6-thuyet-trinh.spec.ts` xanh; ảnh `m6-canh-1..6.png`.
- 21/12 T6 xong (f7d244b): TopBar + `vercel.json`; e2e `m6-tinh`, `m6-giao-dien`, `m6-thuyet-trinh` xanh;
  ảnh cảnh chụp lại có thanh trên.
- 21/12 T7 xong (805048e): cài `@axe-core/playwright`, e2e `m6-a11y` 0 vi phạm; `m4-compare` chờ sync;
  `CI=1 pnpm check` xanh lần chạy cuối (exit 0): 60 tệp/407 test, bench:check đủ 90 lần chạy, build 394 ms,
  16/16 e2e (gồm sim-perf ≥ 3.000 xe, ≥ 10×).

## Kết quả tiêu chí M6

| Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|
| 6 cảnh thứ tự bình thường → cao điểm → tai nạn chặn đường → né kẹt → gating → cứu thương | Đạt | `SCENES` trong `apps/web/src/present/scenes.ts`; `scenes.test.ts` |
| Mỗi cảnh một câu chú thích + nút "Tiếp" | Đạt | `PresentationBar.tsx`; `m6-thuyet-trinh.spec.ts` kiểm tiêu đề, chú thích, nút Tiếp |
| Mỗi cảnh cấu hình tất định qua lệnh Worker sẵn có | Đạt | `sceneCommands` chỉ dùng 13 lệnh hợp đồng: `pause`, `setScenario`, `setGuidanceShare`, `setAntiHerding`, `setSignalMode`, `setGating`, `closeEdge`, `spawnEmergency`, `setSpeed`, `play` |
| Playwright headless chạy hết 6 cảnh không lỗi console | Đạt | `apps/web/e2e/m6-thuyet-trinh.spec.ts` xanh, `errors = []` |
| Bản build tĩnh mở được, không request ra ngoài origin | Đạt | `e2e/m6-tinh.spec.ts` mở `/trung-tam` qua `vite preview` (bản `dist`), assert `page.on('request')` chỉ origin/data/blob |
| Ảnh `docs/screens/m6-canh-1..6.png` (chỉ khi có biến môi trường) | Đạt | Sinh bằng `CI=1 M6_SCREENSHOT=1 pnpm --filter @smtf/web exec playwright test e2e/m6-thuyet-trinh.spec.ts` |
| `CI=1 pnpm check` xanh | Đạt (lần chạy cuối) | Xem nhật ký T7; lưu ý flake có sẵn ở mục dưới |
| Không deploy, không đăng nhập Vercel, không tạo khoá | Đạt | Chỉ tạo `vercel.json`; không chạy lệnh Vercel nào |

### Ghi chú flake có sẵn (không do M6)

- `packages/sim/src/routing/yen.test.ts` dùng fast-check không ghim seed; trong các lần chạy thử có lần đỏ
  (`top-3 chi phí khớp vét cạn` — Yen đơn theo nút so với vét cạn đơn theo cạnh trên đồ thị có chu trình).
  Đã thử sửa trong `packages/sim` nhưng thuộc M3 ngoài phạm vi M6 nên đã hoàn nguyên; không nới/skip test.
  Lần chạy `CI=1 pnpm check` cuối cùng (T7) xanh toàn bộ 407 test.
- `e2e/m4-compare.spec.ts`: hai Worker So sánh chạy nhịp riêng, thống kê mỗi 1 s thực (10 s mô phỏng ở 10×);
  test cũ đọc ngay chênh lệch % nên đỏ khi chạy song song nặng ("đang đồng bộ…"). Đã đổi sang `expect.poll`
  chờ cùng thời điểm |Δt| ≤ 2 s, giữ nguyên regex assert.

## Tự soát spec mục 6 và hàng M6

| Mục spec 6 | Trạng thái | Ghi chú |
|---|---|---|
| Thanh trên: kịch bản, chế độ đèn, chạy/dừng/bước, tốc độ 1×/5×/10×, So sánh | Đạt | `TopBar.tsx` trong `<header>`; nút So sánh/Thuyết trình ở dòng tiêu đề |
| Bản đồ ở giữa | Đạt | MapLibre, nền GeoJSON trong repo, không gọi server ngoài |
| Bảng bên tab KPI, MFD, Vì sao, Vi phạm, Lớp hiển thị | Đạt | Đủ 5 tab, mặc định KPI, điều hướng bàn phím |
| Dòng thời gian ở dưới | Đạt | `Timeline.tsx`: giờ mm:ss, trạng thái/tốc độ, mốc quyết định/vi phạm/cứu thương |
| Bấm xe để xem đường | **Một phần** | Chọn xe gần nhất, hiện mã/loại/tốc độ/đoạn đường, tô đoạn đang đi; **chưa hiện lộ trình đầy đủ các cạnh tới đích** (hợp đồng ảnh chụp M2 không có cạnh của từng xe) |
| Bấm nút giao để xem và đổi pha | Đạt | Bấm vòng pha chọn bộ điều khiển; bảng Đèn tín hiệu hiện nhóm pha, áp lực, chờ, nút "Ép" + thời hạn (từ M4/M5) |
| Chuột phải vào cạnh để chặn hoặc mở đường | Đạt | Menu chuột phải + nút ở bảng đoạn đang chọn; Esc đóng menu; cạnh đóng tô đỏ gạch |
| Lớp hiển thị bật/tắt: xe, nhiệt kẹt, A* đã duyệt, đường ứng viên, gating, làn sóng xanh, vi phạm | Đạt | Đủ 7 công tắc trong tab Lớp hiển thị |
| Mặc định chỉ bật xe, nhiệt kẹt và vi phạm | Đạt | `layers-store.test.ts`; e2e `m6-giao-dien`; A*/đường ứng viên/gating/làn sóng xanh tắt |
| Nhiệt kẹt theo v/c, làm mượt 10 s, thang xanh lá → vàng → đỏ | Đạt | `heat.ts` + `HeatLayer.tsx`; lưu ý c/v ước lượng từ ảnh chụp, làm mượt theo thời gian thực; lớp làn sóng xanh hiện là biểu đồ trong bảng Đèn tín hiệu, **chưa vẽ trên bản đồ** |
| So sánh chia đôi bản đồ, hai Worker cùng seed, KPI cạnh nhau + % | Đạt (từ M4) | Giữ nguyên; test chờ đồng bộ trước khi đọc % |
| Thuyết trình 6 cảnh, mỗi cảnh câu chú thích + nút "Tiếp" | Đạt | Nút "Tiếp" ở cảnh 6 quay lại cảnh 1; nút "Thoát" tạm dừng mô phỏng |
| Nền bản đồ GeoJSON trong repo, không gọi server ngoài | Đạt | Không thêm PMTiles (không cần cho bản hiện tại; giữ 0 request ngoài origin) |
| Hiển thị tiếng Việt, số định dạng Việt Nam | Đạt | `fmtVi` cho số thập phân/nhóm nghìn; `mmss` cho thời gian |
| Desktop trước; mobile xem được | **Chưa kiểm sâu** | Có media query 720 px cũ + thanh thuyết trình/thanh trên wrap; **chưa chụp/kiểm tràn ngang 360 px bằng Playwright** |
| Hàng M6: 6 cảnh, chỉnh giao diện, kiểm a11y cơ bản, triển khai Vercel tĩnh | Đạt phần chuẩn bị | Axe 0 vi phạm WCAG 2.1 A/AA trên trang chính, 5 tab, thanh thuyết trình; **chưa quét axe khi chạy lâu/có menu chuột phải/cảnh 2–6 và chưa kiểm mobile**; Vercel chỉ chuẩn bị cấu hình, **chưa deploy** |

## Ghi chú kỹ thuật

- Tất cả tệp mã mới đều dưới 300 dòng; `App.tsx` 211 dòng; `InfoTabs.tsx` 173 dòng.
- `packages/sim` không bị sửa trong các commit M6 (giữ nguyên như `08d7cfe`).
- `packages/sim` không import DOM/React/mạng; web không gọi mạng ngoài (e2e assert request).
- Thêm `@axe-core/playwright` (devDependency của `@smtf/web`) qua pnpm.

## Hướng dẫn deploy Vercel tĩnh (người dùng tự làm)

1. Gộp nhánh `gd1/m6-proto` vào nhánh phát hành (ví dụ `main`) rồi đẩy lên GitHub của bạn.
2. Trên Vercel: **Add New… → Project**, import repo GitHub đó.
3. Cấu hình dự án:
   - **Root Directory**: để trống (gốc repo) — vì `vercel.json` ở gốc repo.
   - **Framework Preset**: Other (trong `vercel.json` đã đặt `framework: null`).
   - **Install Command**: `pnpm install --frozen-lockfile`
   - **Build Command**: `pnpm --filter @smtf/web build`
   - **Output Directory**: `apps/web/dist`
   - **Node.js**: chọn 24.x (repo yêu cầu `node >= 24`).
   - Không cần biến môi trường cho giai đoạn 1 (không có Supabase/Firebase/LLM).
4. `vercel.json` đã khai rewrite SPA `/(.*) → /index.html` để các route như `/trung-tam` mở được khi làm mới trang.
5. Bấm **Deploy**, mở URL công khai, mở DevTools → Network và xác nhận mọi request chỉ tới cùng origin
   (không có yêu cầu bản đồ/font/CDN bên ngoài); bấm **Thuyết trình** chạy thử 6 cảnh.
6. Hoặc dùng CLI sau khi tự đăng nhập: `pnpm dlx vercel --prod` (chạy tại gốc repo). **Không chạy lệnh này
   trong phiên nguyên mẫu M6**; phiên này không đăng nhập, không tạo tài khoản/khoá, không deploy.
