# Báo cáo ca đêm 20–21/12/2026 — SMTF Hà Nội, Giai đoạn 1

Điều phối: Claude Opus 5.5. Worker viết mã: DeepSeek (chính), Opus/Sonnet (M1 đầu ca). Review: Sonnet độc lập + điều phối. Không push, không deploy, không tạo tài khoản. Repo không có remote.

## 1. Kết quả theo mốc

| Mốc | Task | Trạng thái | SHA gộp |
|---|---|---|---|
| M0 Nền | 3 task | Xong | db8ed7b |
| M1 Mạng đường | task 1–8 + 6b (sửa cấm rẽ) | Xong | 4bf5c51 |
| M2 Lõi mô phỏng | 12 task + 9b (làm chặt test) | Xong | 831866a |
| M3 Dò đường | 10 commit nguyên mẫu + gộp main (M4) + 1 vòng sửa | Xong (tiêu chí chống bầy đàn đạt yếu) | 79494cc |
| M4 Đèn thông minh, So sánh, benchmark | 5 commit nguyên mẫu + 1 vòng sửa | Xong | 592fcb4 |
| M5 Điều tiết, khẩn cấp, vi phạm, "vì sao" | 9 commit nguyên mẫu + vòng A + vòng B | Xong, **tiêu chí PI blocked** | 8486c61 |
| M6 Thuyết trình và phát hành | 7 commit nguyên mẫu + gộp main (M5) + 1 vòng sửa | Xong (chưa deploy — người dùng tự làm) | 3fd044c |

Chi tiết từng task, giờ và quota: `PLAN.md` mục "Nhật ký đêm". Kế hoạch: `docs/superpowers/plans/` (M3 viết hồi cứu vì worker soạn kế hoạch hết giờ).

## 2. Cổng kiểm cuối trên main

`CI=1 pnpm check` trên main tại 3fd044c (21/12, ~05:35): **exit 0**.
- typecheck 5 gói, ESLint sạch;
- Vitest **66 tệp / 438 test** đạt;
- `bench:check` (M4 rút gọn): max-pressure thắng Webster cả 3 kịch bản, KTC 95% không chồng nhau;
- build web (Vite) xong;
- Playwright headless **16/16** (M1–M6, gồm 6 cảnh thuyết trình, bản build tĩnh, axe, sim-perf ≥ 3.000 xe ≥ 10×).
Test Yen/heuristic chính xác chạy lặp 30/30 xanh trên main (sau sửa test logit chập chờn ở M3).

## 3. Benchmark M4 (10 seed × 1800 s, trung bình ± nửa rộng KTC 95% t-Student, df = 9)

KPI "chờ TB" tính trên mọi xe đã vào mạng (đã đến + đang chạy). OD giữ nguyên của M2, không chỉnh ngưỡng. Baseline fixed = Webster + offset làn sóng xanh.

| Kịch bản | fixed | actuated | max-pressure | KTC max-pressure < KTC fixed |
|---|---|---|---|---|
| Sáng cao điểm — chờ TB (s) | 57,05 ± 6,3 | 50,93 ± 3,85 | **36,92 ± 7,22** | [29,71; 44,14] < [50,75; 63,35] ✔ |
| Trưa — chờ TB (s) | 18,5 ± 2,6 | 27,3 ± 2,62 | **11,14 ± 0,39** | [10,75; 11,54] < [15,9; 21,1] ✔ |
| Tối cuối tuần — chờ TB (s) | 14,63 ± 0,7 | 17,68 ± 2,27 | **9,46 ± 0,24** | [9,22; 9,7] < [13,92; 15,33] ✔ |

Hàng đợi dài nhất, thông lượng PCU/phút và thời gian chuyến của max-pressure cũng tốt nhất ở cả 3 kịch bản (bảng đủ trong `docs/superpowers/plans/2026-12-21-m4-den-thong-minh.md`). Đèn cảm ứng KHÔNG thắng Webster (ghi trung thực). Trần chờ 90 s của max-pressure: chờ lớn nhất đo được đúng 90,0 s trên cả 3 kịch bản (mạng thật mọi bộ điều khiển ≤ 2 nhóm pha). Bản rút gọn chạy trong `pnpm check` (bench:check) ĐẠT cả 3 kịch bản.

Số đo M4 trên là trước khi gộp M3/M5 (định tuyến động, xe liều 2%); sau gộp bench:check vẫn ĐẠT cả 3 kịch bản.

## 4. Các tiêu chí khác (số thật)

- **M3 A\* khớp Dijkstra:** test thuộc tính trên đồ thị ngẫu nhiên (heuristic hình học và heuristic chính xác), Yen so vét cạn.
- **M3 chống bầy đàn:** sáng cao điểm ON−OFF −0,34 s, KTC95 [−0,65; −0,03] (9/10 seed) — có ý nghĩa nhưng rất nhỏ; ON−OFF_FULL −0,25 s [−1,02; 0,51] không có ý nghĩa; thử tải 3.000 xe không khác biệt. Đánh giá: **đạt yếu**.
- **M3 hiệu năng có định tuyến thật:** 76,55× thời gian thực (3.000 xe, 30% có app); ngưỡng 20× giữ nguyên.
- **M5 cứu thương:** nhanh hơn 8,45 s khi có ưu tiên, KTC95 [5,74; 11,16] (3 cặp O–D × 20 seed, không seed nào bị loại). Đạt.
- **M5 vi phạm chỉ từ xe liều:** test thuộc tính (p = 0 ⇒ 0 bản ghi; mọi bản ghi thuộc tập xe liều). Đạt. Mạng thật 900 s: 33 vượt đỏ, 6 sai chiều, 0 rẽ trái cấm (rules.json chưa có luật cấm rẽ).
- **M5 MFD:** k_c = 7,5 PCU/km/làn, KTC bootstrap 95% [7,5; 14,5], có nhánh giảm.
- **M5 PI:** CHƯA ĐẠT — xem mục 5.
- **M6:** Playwright chạy hết 6 cảnh (bình thường → cao điểm → tai nạn chặn đường → né kẹt → gating → cứu thương), mỗi cảnh có assert trạng thái thật (cạnh đóng, bộ đếm né kẹt, xe cứu thương), 0 lỗi console, 0 request ra ngoài origin trên bản build tĩnh; axe WCAG 2.1 A/AA 0 vi phạm. **Chưa deploy Vercel** (cấm trong ca) — chỉ có `vercel.json` + build `apps/web/dist`. Cảnh gating hiển thị trung thực "Chờ ngưỡng 70% k_c" (PI không bật, theo blocked M5).

## 5. Blocked và chẩn đoán

- **M5 — PI giữ mật độ quanh k_c trong cao điểm** (sau 2 vòng sửa, không chỉnh K_P/K_I/ngưỡng/OD/k_c):
  - Sáng cao điểm: max k 3,89 < ngưỡng bật 5,25 (70% k_c) → gating không bao giờ bật; sai lệch 62,5%.
  - Thử tải 3.000 xe: gating bật 295/300 mẫu nhưng max k ≈ 41 (≈ 5,5·k_c), sai lệch 406% [277; 535]; chuyến TB không khác biệt.
  - Nguyên nhân: (1) OD thật không đủ tải; (2) thử tải nạp sẵn 3.600 xe nên mật độ vượt k_c ngay từ đầu, PI chỉ giảm dòng vào; (3) vùng 400 m chỉ 3 cửa ngõ có đèn, lối vào không đèn không bị điều tiết.
  - Cần người dùng chọn hướng: kịch bản cao điểm tải tăng dần (không nạp sẵn quá k_c); mở rộng gating ra lối vào không đèn (metering ảo); hoặc chỉnh tiêu chí thành "gating giảm mật độ đỉnh so với không gating".
- **M6 — "bản Vercel mở được"**: chưa thực hiện vì ca đêm cấm deploy/đăng nhập. Đã kiểm tương đương cục bộ (bản build tĩnh qua `vite preview`, 0 request ngoài origin). Người dùng tự deploy theo hướng dẫn trong `docs/superpowers/plans/2026-12-21-m6-thuyet-trinh.md`.

## 6. Quyết định chính trong đêm

Đầy đủ trong `docs/decisions.md`. Tóm tắt:
- M2–M6 dùng mô hình "kế hoạch kèm nguyên mẫu xanh": M2 chép nguyên mẫu từng task có script so tệp; M3–M6 gộp thẳng nhánh nguyên mẫu sau khi Sonnet soát độc lập + vòng sửa + `pnpm check` trên nhánh và trên main.
- M4 gộp trước M3 (xong trước); M5/M6 bắt đầu từ nguyên mẫu trước đó để chạy song song, gộp main trước khi vào.
- KPI chờ M4 tính cả xe đang chạy (tránh thắng giả); null trong benchmark không coi là 0.
- M3: công tắc chống bầy đàn OFF chỉ tắt tải ảo; thêm `off-full`; thêm lệnh closeEdge/openEdge; xe dừng trước cạnh đóng khi không có đường; đèn mã riêng LIGHT_CLOSED để không tính vượt đỏ.
- M5: k_c hiệu chuẩn lại với phương pháp chốt trước; xe liều 2% mặc định; không thêm luật cấm rẽ giả vào dữ liệu thật.
- Golden hash đổi ở M3, M4, M5 — mỗi lần có lý do kiểm được (vd Sonnet xác minh hash M4 chỉ đổi vì offset làn sóng xanh).
- Quota: ≥ 85% dè chừng, ≥ 95% dừng Claude (theo người dùng sau khi chạm 100% lúc ~22:00).

## 7. Quota theo giờ (gói Pro)

```
21:19 5h 39% tuần 48%
21:29 5h 51% tuần 49%
21:31 5h 55% tuần 50%
21:33 5h 65% tuần 51%
21:34 5h 67% tuần 51%
21:36 5h 72% tuần 52%
21:39 5h 84% tuần 53%
21:39 5h 84% tuần 53%
21:40 5h 87% tuần 54%
21:41 5h 90% tuần 54%
21:41 5h 90% tuần 54%
00:17 5h 6% tuần 57% (cửa sổ mới)
00:55 5h 62% tuần 64%
01:14 5h 72% tuần 65%
02:34 5h 75% tuần 66%
03:52 5h 2% tuần 67% (cửa sổ mới 03:10)
04:21 5h 10% tuần 69%
05:27 5h 16% tuần 69%
```

## 8. Ảnh chụp (headless Playwright)

- `docs/screens/m1-mang-duong.png`
- `docs/screens/m2-mo-phong.png`
- `docs/screens/m2-thu-tai-3000.png`
- `docs/screens/m3-do-duong.png`
- `docs/screens/m4-den-thong-minh.png`
- `docs/screens/m4-so-sanh.png`
- `docs/screens/m5-cuu-thuong.png`
- `docs/screens/m5-mfd.png`
- `docs/screens/m5-vi-pham.png`
- `docs/screens/m5-vi-sao.png`
- `docs/screens/m6-canh-1.png`
- `docs/screens/m6-canh-2.png`
- `docs/screens/m6-canh-3.png`
- `docs/screens/m6-canh-4.png`
- `docs/screens/m6-canh-5.png`
- `docs/screens/m6-canh-6.png`

## 9. Nợ kỹ thuật còn lại

Xem `PLAN.md` mục "Nợ kỹ thuật" (movements quay đầu/cấm rẽ theo hướng, validate chưa kiểm movement trỏ cạnh thiếu, ghi nguồn ODbL trong network.json, trần 90 s chỉ bảo đảm khi ≤ 2 nhóm pha, làn sóng xanh với cảm ứng chỉ khởi động pha, công tắc chống bầy đàn, đồ thị dò đường theo cạnh chưa theo làn, cạnh bóng sai chiều, ...).

## 10. Bổ sung buổi sáng 21/12 (06:13–08:20, chỉ DeepSeek viết mã, Haiku test thực tế)

| Việc | Kết quả | SHA gộp |
|---|---|---|
| Kịch bản "Cao điểm tăng dần" (người dùng chọn hướng tải tăng dần cho PI) | Sinh xe Poisson không thuần nhất (thinning), F = 2 chọn theo quy tắc chốt trước; gating bật thật 5/5 seed và ở cảnh thuyết trình 5; **PI vẫn chưa đạt** (sai lệch 371% [246; 496], mật độ ~35 vs k_c 7,5, ~5.800 xe chờ vào) → còn nhiều lối vào không đèn | 6c4235e |
| M7 3D (người dùng yêu cầu; spec xếp ở giai đoạn 6) | Dựng từ chính network.json/basemap.json đã kiểm; three.js InstancedMesh nạp lười (bản 2D +4,5 kB); mở 3D 87 ms (ngưỡng 3 s, bản cũ 29–35 s); 29,9–30,3 FPS với > 3.000 xe trên SwiftShader (ngưỡng 20); 0 request ngoài | fe31318 |
| Sửa sau test thực tế lần 1 | Lỗi trang "Could not compile fragment shader" (clippingMask của MapLibre trên SwiftShader cũ, tự khôi phục) được bắt + e2e; tự nạp kịch bản khi mở; cảnh 4/5 cuộn tới tab; bảng vi phạm; cột So sánh; nhãn Gating; bản đồ mobile ≥ 50%; xe 3D phóng to dễ nhìn | f3dde9d |
| Sửa sau test thực tế lần 2 | Giữ thời hạn ép pha khi panel dựng lại; gợi ý khi cứu thương Từ = Đến; cuộn mobile qua dải thời gian | b558e46 |

**Test thực tế (Haiku, Playwright headless trên bản build tĩnh, chụp ảnh và xem từng ảnh):** lần 2 đạt 27/28 bước (bước còn lại do script chờ sai, chức năng ép pha đúng), 0 lỗi console, 0 pageerror, 0 request ngoài origin; các lỗi vừa của lần 1 đã hết. Báo cáo: `SMTF_REFACTOR-wt/_dieuphoi/haiku-test/`, `haiku-test2/` (ngoài repo).

**Cổng kiểm cuối trên main (b558e46):** `CI=1 pnpm check` exit 0 — 71 tệp / 474 test, bench:check ĐẠT 3/3, build xanh, Playwright 23/23 (gồm 3D, SwiftShader, mobile).

**Còn mở:** tiêu chí PI (cần chọn tiếp: điều tiết cả lối vào không đèn, hoặc đổi tiêu chí); deploy Vercel do người dùng tự làm.
