# Kế hoạch đang chạy

Lộ trình: `docs/superpowers/plans/2026-12-20-gd1-roadmap.md`. Quyết định: `docs/decisions.md`.

| Mốc | Trạng thái | Ghi chú |
|---|---|---|
| M0 Nền | Xong (db8ed7b) | `pnpm check` xanh |
| M1 Mạng đường | Xong (4bf5c51): task 1–8 + 6b; ảnh docs/screens/m1-mang-duong.png | `docs/superpowers/plans/2026-12-20-m1-mang-duong.md` |
| M2 Lõi mô phỏng | Xong (831866a): 12 task + 9b; Worker 3.315 xe, 207× khả năng, 10× thực chạy; ảnh docs/screens/m2-*.png | `docs/superpowers/plans/2026-12-21-m2-loi-mo-phong.md` |
| M3 Dò đường | Xong (79494cc): A*, BPR, Holt, Yen k=3, logit, chống bầy đàn, đổi đường 30 s, lớp vẽ; A* khớp Dijkstra (thuộc tính); chống bầy đàn ON−OFF −0,34 s KTC95 [−0,65; −0,03] (đạt yếu, xem quyết định); 76,55× có định tuyến; ảnh docs/screens/m3-do-duong.png | `docs/superpowers/plans/2026-12-21-m3-do-duong.md` (hồi cứu) |
| M4 Đèn thông minh | Xong (592fcb4): cảm ứng, max-pressure, làn sóng xanh, tay, So sánh, apps/bench; max-pressure thắng Webster cả 3 kịch bản (KTC 95% không chồng nhau); ảnh docs/screens/m4-*.png | `docs/superpowers/plans/2026-12-21-m4-den-thong-minh.md` |
| M5 Điều tiết, khẩn cấp, vi phạm | Xong một phần (gộp, xem SHA ở nhật ký): MFD (k_c 7,5, KTC bootstrap [7,5; 14,5]), PI gating, cứu thương (nhanh hơn 8,45 s, KTC95 [5,74; 11,16], 3 O–D × 20 seed), 3 loại vi phạm chỉ từ xe liều, nhật ký vì sao, chạy từng bước; điều tiết thêm 12 lối không đèn làm mật độ trung tâm giảm 44% (10 seed); **blocked: tiêu chí PI giữ mật độ quanh k_c ±10%** | `docs/superpowers/plans/2026-12-21-m5-dieu-tiet.md` |
| M6 Thuyết trình và phát hành | Xong (3fd044c): 6 cảnh (e2e không lỗi console, 0 request ngoài origin), lớp hiển thị, nhiệt kẹt, tương tác bản đồ, axe 0 vi phạm, `vercel.json` + build tĩnh — **chưa deploy (người dùng tự làm)**; cảnh gating không bật PI (theo blocked M5); ảnh docs/screens/m6-canh-1..6.png | `docs/superpowers/plans/2026-12-21-m6-thuyet-trinh.md` |
| M7 3D (ngoài lộ trình, theo yêu cầu người dùng 21/12) | Xong: dựng từ đồ thị đã kiểm, three.js InstancedMesh nạp lười (+4,5 kB bản 2D), mở 3D 87 ms (ngưỡng 3 s), 29,9 FPS với > 3.000 xe (ngưỡng 20), 0 request ngoài; ảnh docs/screens/m7-3d.png | — |
| M9 Giao diện tối kính mờ | Xong (35d625c): token màu `theme.css`, Be Vietnam Pro, bản đồ 2D tối, tên nút giao không trùng, mobile 360 px; ảnh docs/screens/m9-*.png | — |
| M8 Thành phố 3D (three.js, ~20 km²) | Gộp (eb23129, 6c08ea3), **mặc định** từ M8.1 (cảnh cũ `?map3d=old`): 31.354 nhà, 7.693 đoạn đường, cầu Long Biên/Chương Dương/Thê Húc, nước, ngày/giờ vàng/đêm; 216 draw call, 1,66 triệu tam giác ở nấc Nhẹ; **blocked sau 2 vòng sửa** (xem Blocked) | `docs/superpowers/plans/2026-12-21-m8-thanh-pho-3d.md` |
| Giao diện mới và xe chạy mượt (22–23/12) | Xong, gộp vào `main`: ba cách xem, bốn tình huống, xe phanh trước khi rẽ; README và `docs/TICH-HOP.md` để bàn giao | `docs/decisions.md` mục 22–23/12 |

## Giới hạn đã biết (để M2 quyết định)
- Đường đôi có giải phân cách tạo nhiều nút sát nhau ở một ngã tư → một ngã tư có thể có nhiều nút có đèn (dữ liệu thật: 28 nút đèn, 54 pha).
- Restriction OSM có `via` là way bị bỏ qua.

## Blocked
- **M5 tiêu chí PI giữ mật độ quanh k_c (sau 2 vòng sửa).** Số đo (5 seed × 1800 s, max-pressure, k_c = 7,5, ngưỡng sai lệch 10% chốt trước): sáng cao điểm max k 3,89 < ngưỡng bật 5,25 → gating không bật, sai lệch 62,5%; thử tải 3.000 xe gating bật 295/300 mẫu nhưng max k ≈ 41 (≈ 5,5·k_c), sai lệch 406% [277; 535], chuyến TB không khác biệt. Chẩn đoán: (1) OD kịch bản thật không đủ tải để chạm 70% k_c; (2) thử tải nạp sẵn 3.600 xe trong mạng nên mật độ vượt k_c ngay từ đầu — PI chỉ giảm dòng vào, không rút được xe đã ở trong; (3) vùng 400 m chỉ có 3 cửa ngõ có đèn, các lối vào không đèn không bị điều tiết. Người dùng chọn "tải tăng dần" (21/12 06:13): kịch bản `cao-diem-tang-dan` (OD sáng × tăng tuyến tính tới F = 2 tại 1.800 s, F chọn theo quy tắc chốt trước) làm gating bật thật 5/5 seed, nhưng sai lệch vẫn 371% [246; 496] (mật độ ~35, ~5.800 xe chờ vào) → gating chặn dòng vào nhưng không hạ mật độ trong vùng: còn nhiều lối vào không đèn. Hướng còn lại: kịch bản cao điểm có tải tăng dần (không nạp sẵn quá k_c), mở rộng cửa ngõ gating sang lối vào không đèn (đèn ảo/metering), hoặc chỉnh tiêu chí thành "gating giảm mật độ đỉnh so với không gating". **Cập nhật 22/12:** gỡ khoá chết ở nút giao + 12 đèn điều tiết lối không đèn (đóng hẳn được): mật độ 600 s cuối 34,9 → 19,7 (10 seed, hiệu −15,2 [−21,1; −9,2]), đổi lại xe tới đích −8%; sai lệch so với k_c còn 163%, vẫn chưa đạt 10%. Đã hết 2 vòng. Chi tiết: `docs/superpowers/plans/2026-12-21-m8-dieu-tiet-loi-khong-den.md` mục 3.

- **M8 cảnh 3D chưa đạt soi thực tế (sau 2 vòng sửa DeepSeek, 21/12).** Haiku soi headless (`SMTF_REFACTOR-wt/_dieuphoi/haiku-soi-m8/bao-cao.md`): 28 mục, 12 đạt, 11 trượt, 5 thiếu bằng chứng. Điều phối viên xem lại ảnh và xác nhận: (1) Đền Ngọc Sơn dựng thành khối nhà 4 tầng + nhà mái dốc (nhà OSM ước lượng chiều cao, không có mô hình đền); (2) bờ Hồ Gươm có dải cát trắng — mép bờ cát 14 m áp cả cho hồ, hồ thật là kè đá; (3) đêm có mảng loá trắng trên mặt hồ không nguồn sáng (specular nắng vẫn bật ban đêm); (4) nhãn Đền Ngọc Sơn/Cầu Thê Húc lệch ~300 px khỏi đối tượng; (5) xe máy dừng chạm vạch dừng/vạch đi bộ và có lúc vẽ chồng xe trước (sim45, sim70); (6) tòa kính đêm thành mảng be sáng trơn; tán cây chìa ra lòng đường. Hiệu năng: cảnh mới 4–7 FPS trên SwiftShader (ngưỡng 20) nên giữ cờ, cảnh `map3d/` cũ vẫn mặc định (25,8 FPS). Hướng: nhà đặc biệt (đền, tháp) dùng mô hình riêng thay nhà OSM; mép bờ theo loại nước; tắt specular theo giờ; neo nhãn vào tâm đối tượng; lùi xe thêm theo nửa dài xe + khoảng cách hàng chờ tối thiểu.
- **M8.1 (đã gộp).** Đã sửa 7 lỗi trên: xe dừng sau vạch + giãn hàng chờ (`1c114ad`), đền Ngọc Sơn/Tháp Bút/Đài Nghiên dựng tay và ẩn khối OSM sai, bờ hồ là kè đá (sông giữ cát), đêm hết loá trắng trên nước, nhãn neo đúng tâm đối tượng, toà kính đêm tối (kèm sửa nhiễu hạt trong ô cửa), tán cây không chìa ra lòng đường. `CI=1 pnpm check` xanh (698 test, e2e 25/25). Còn lại: FPS cảnh mới vẫn ~6,6 trên SwiftShader (ngưỡng 20) ; người dùng vẫn duyệt cho làm mặc định (cảnh cũ `?map3d=old`). Đêm còn mảng lấp lánh nhẹ trên hồ chưa rõ nguồn; tán cây (mục 7) mới có test, chưa có ảnh đối chứng.
- **M8.1 soi lại (Haiku + điều phối viên, 22/12, `_dieuphoi/haiku-soi-m8-1/bao-cao.md`).** Hết hẳn: nhãn, dải cát, khối nhà trên đảo. "Xe máy đè vạch / chồng xe van" là phối cảnh (đầu người lái che vạch khi camera chéo); mũi xe cách vạch ≥ 0,5 m theo test. Lấp lánh đêm nhiều khả năng là ánh trăng (đèn hướng `dem` trong `lighting.ts`). Còn nợ: cầu Long Biên/Chương Dương luôn trống xe vì `network.json` không có cạnh cầu; mép bãi cát sông Hồng thẳng, góc nhọn; Nhà thờ Lớn chưa có mô hình riêng (khối OSM 6,3 m); đảo Ngọc ít cây; chưa đo FPS trên GPU thật.

## Nợ kỹ thuật
- Xe chạy (22/12): mô phỏng chưa có luật nhường đường ở nút không đèn, nên thỉnh thoảng xe cắt nhau vẫn đi xuyên qua nhau (khoảng 1 cặp mỗi khung trên 525 xe); hàng chờ ở nút nhiều đoạn ngắn còn khoảng 8 cặp chạm nhau. `mfd.json` chưa hiệu chuẩn lại theo luật giảm tốc khi rẽ.
- M6: Playwright giới hạn 4 tiến trình vì e2e So sánh (hai Worker chạy nhịp riêng) lệch > 2 s khi máy tải nặng; nên đồng bộ hai Worker theo bước. a11y chưa quét menu chuột phải, cảnh 2–6, mobile 360 px. Bấm xe chưa hiện lộ trình đầy đủ; làn sóng xanh chưa là lớp bản đồ. "v/c" của nhiệt kẹt là proxy mật độ (0,14 PCU/m/làn).
- M5: rẽ trái cấm 0 bản ghi trên mạng thật vì rules.json `bannedTurns: []` (phủ bằng fixture). Sai chiều dùng cạnh bóng (xe sai chiều không tương tác với xe chiều đúng). Cứu thương cặp O–D thứ 2 không có tín hiệu (d = 0). Cảnh báo chunk > 500 kB khi build.
- M1 t5 movements.ts:25-26: khi mọi lối không quay đầu bị cấm, mã sinh quay đầu mà không kiểm cấm rẽ (kể cả no_u_turn). Lỗi từ kế hoạch; sửa trước M5 (vi phạm rẽ cấm).
- M1 t5 movements.ts:16: `banned` chỉ so osmWayId, không so hướng → no_u_turn cùng một way có thể cấm nhầm lối đi thẳng. Lỗi từ kế hoạch.
- M1 t6 validate.ts: không kiểm chuyển động trỏ cạnh không tồn tại; test hỏng thiếu ca không liên thông, pha ở nút không đèn, cấm rẽ sai tên. Chỉ được thắt chặt, không nới.
- M1 t6b movements.ts:25-27: way `from` xuyên qua via, hai chiều đều có cạnh vào → `turn` chỉ chọn cạnh ra, cấm nhầm cạnh vào phía kia. Hiếm (OSM yêu cầu from kết thúc tại via). Dữ liệu thật hiện không bị ảnh hưởng (network.json không đổi byte nào sau 6b).
- M1 t6b: `only_*` không cạnh nào khớp `turn` theo hình học → rơi về quay đầu. Hiếm.
- M4 pressure.ts: trần chờ 90 s chỉ bảo đảm khi bộ điều khiển ≤ 2 nhóm pha (hai nhóm cùng sắp đói thì nhóm thứ hai có thể quá 90 s). Mạng thật hiện mọi bộ điều khiển ≤ 2 nhóm (đo: chờ lớn nhất đúng 90,0 s ở cả 3 kịch bản).
- M4: làn sóng xanh với đèn cảm ứng chỉ dùng offset để khởi động pha; sau chu kỳ đầu máy cảm ứng chạy tự do (spec 5.2 nói áp cho cả cảm ứng). Trục chỉ có 2 bộ điều khiển.
- M4: `SimKpi.pendingVehicles` để tùy chọn; KPI chờ chưa tính xe chưa vào được mạng (in cột phụ trong bench). Chế độ So sánh: hai Worker chạy nhịp riêng, chỉ hiện % chênh khi lệch ≤ 2 s.
- M4 stats.ts: bảng t-Student df 31–60 làm tròn (df = 9 của 10 seed chính xác).
- M3: cạnh đóng chặn bằng đèn đỏ giả cho chuyển động vào cạnh (sim.ts) — M5 vi phạm vượt đỏ phải loại trừ đèn đỏ giả này; mỗi bước có cạnh đóng cấp phát một bản sao moveState.
- M3: công tắc chống bầy đàn OFF chỉ tắt tải ảo (logit, trần 10%, shuffle vẫn bật); benchmark có thêm `off-full`. Đồ thị dò đường theo cạnh, chưa theo làn (spec 5.1 nói "đồ thị làn").
- M3: bộ đếm "xe đã né kẹt" đếm cả quyết định buộc đổi do đóng cạnh và xe không app.
- M1 t7: network.json/basemap.json chưa có trường ghi nguồn ODbL (chỉ osm-raw.json có); ghi nguồn hiển thị trên bản đồ ở task 8.

- 3D: 16 chỗ cầu vượt còn thấp hơn 5 m (đường ray ngang phố dài dưới 30 m; đầu đông Chương Dương, đầu tây Long Biên, vài cầu đi bộ hết sát đường). Muốn hết phải dựng thêm đường dẫn đắp cao ngoài dữ liệu cầu.
- 3D: chưa bám theo xe được chọn trong cảnh 3D, chỉ bản đồ 2D bám.

## Nhật ký đêm

| Giờ | Task | Worker (review) | SHA gộp | Quota |
|---|---|---|---|---|
| 21:22 | M0 task 1 | DeepSeek (điều phối) | 2defe4f | 5h 39%, tuần 48% |
| 21:26 | M0 task 2 | DeepSeek (điều phối) | b5e1a14 | — |
| 21:28 | M0 task 3 | DeepSeek (điều phối) | db8ed7b | — |
| 21:29 | M1 task 1 | Opus (Sonnet) | 573a382 | 5h 51%, tuần 49% |
| 21:31 | M1 task 2 | Opus (Sonnet) | 27f900d | 5h 51% |
| 21:32 | M1 task 3 | Sonnet (Sonnet khác) | (gộp trước 64d83f6) | 5h 55% |
| 21:33 | M1 task 4 | Sonnet (Sonnet khác) | 64d83f6 | 5h 65% |
| 21:35 | M1 task 5 | Opus (Sonnet) | 0384013 | 5h 67% |
| 21:37 | M1 task 6 | Opus (Sonnet) | f8ea122 | 5h 72% |
| 00:20 | M1 task 6b | DeepSeek (Sonnet) | ac08d38 | 5h ~10% |
| 00:20 | M1 task 7 | Opus→DeepSeek (Sonnet) | 07d6fa1 | 5h ~10% |
| 00:52 | M2 task 1 | DeepSeek (điều phối so nguyên mẫu) | ad6ea4f | — |
| 00:52 | M2 task 2 | DeepSeek (điều phối so nguyên mẫu) | 1e30189 | — |
| 00:54 | M2 task 4 | DeepSeek (điều phối so nguyên mẫu) | 5a3f41d | — |
| 00:55 | M2 task 3 | DeepSeek (điều phối so nguyên mẫu) | 782548a | — |
| 00:55 | M2 task 11 | DeepSeek (điều phối so nguyên mẫu) | e0bb9fa | — |
| 00:55 | M2 task 5 | DeepSeek (điều phối so nguyên mẫu) | be9e713 | — |
| 00:56 | M2 task 6 | DeepSeek (điều phối so nguyên mẫu) | 266b34c | — |
| 00:58 | M2 task 7 | DeepSeek (pipeline so nguyên mẫu) | e5cc46e | — |
| 01:00 | M2 task 8 | DeepSeek (pipeline so nguyên mẫu) | 13ebf6a | — |
| 01:02 | M2 task 9 | DeepSeek (pipeline so nguyên mẫu) | c505d45 | — |
| 01:06 | M2 task 10 | DeepSeek, kèm sửa A1/B1/B2/B6 (điều phối review tay) | b156bd8 | — |
| 01:11 | M2 task 9b (làm chặt test) | DeepSeek (điều phối review tay) | 920ac28 | — |
| 01:13 | M2 task 12 (kèm B2/B3/B6) | DeepSeek (điều phối review tay) | 831866a | — |
| 02:50 | M4 (nguyên mẫu 5 commit + 1 vòng sửa) | DeepSeek (Sonnet PASS, điều phối đo trần 90 s) | 592fcb4 | 5h 75%+, tuần 66% |
| 03:52 | M3 (nguyên mẫu 10 commit + gộp main + 1 vòng sửa) | DeepSeek (Sonnet PASS, điều phối review tay) | 79494cc | 5h 2% (cửa sổ mới), tuần 67% |
| 05:00 | M5 (9 commit + vòng A + vòng B) | DeepSeek (Sonnet FAIL→sửa 2 vòng, điều phối review tay) | 8486c61 | 5h ~12%, tuần 69% |
| 05:30 | M6 (7 commit + gộp main + 1 vòng sửa) | DeepSeek (Sonnet PASS, điều phối review tay + xem ảnh) | 3fd044c | 5h 16%, tuần 69% |

Quota (gói Pro):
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
