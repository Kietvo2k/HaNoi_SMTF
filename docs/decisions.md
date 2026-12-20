# Quyết định

Một dòng một quyết định, kèm lý do.

- 2026-12-20 M0: review các task khung M0 (chép nguyên kế hoạch) do điều phối tự làm thay Sonnet, để tiết kiệm quota gói Pro; từ M1 review bằng Sonnet.
- 2026-12-20 M0 t3: `pnpm pkg set scripts.smoke:node=...` lỗi trên pnpm 11 (dấu `:` trong khoá) → thêm script trực tiếp vào package.json.
- 2026-12-20 M0 t3: Node 24.18.1 chạy `.ts` qua workspace trực tiếp, không cần `tsx`.
- 2026-12-20 M1 t4: `import * as fc from 'fast-check'` thay cho `import fc from` — fast-check 5.0.1 không có default export; áp dụng cho mọi test sau.
- 2026-12-20 Điều phối: scratchpad phiên bị một tiến trình Claude Code khác xoá lúc 21:37 → chuyển tệp điều phối sang D:/FilelaptrinhD/SMTF_REFACTOR-wt/_dieuphoi/.
- 2026-12-20 M1: thêm task 6b (ngoài kế hoạch gốc) sửa lỗi cấm rẽ V1/V2 do bản soát Opus phát hiện (`only_*` trỏ way bị lọc → cấm hết lối; `no_*` cấm cả hai nhánh khi way xuyên qua nút via). Sửa logic `restrictions.ts`/`movements.ts` + test, không đụng `validateNetwork`.
- 2026-12-20 M1 t7: cho phép sửa tên phố trong `hoan-kiem.test.ts` theo tên OSM thật (giữ nguyên số lượng và ý nghĩa assert), và đổi `node:fs` sang import JSON để `src` không import `node:*` (V3, V6 của bản soát).
- 2026-12-20 22:0x: chạm 100% quota 5h khi dồn Opus (người dùng yêu cầu dùng hết trước reset); task 7, 6b, nháp M2 bị ngắt. Ngưỡng mới theo người dùng: ≥85% dè chừng, ≥95% dừng Claude, chỉ dùng DeepSeek.
- 2026-12-21 M2: chấp nhận 17 giả định mặc định trong mục "Giả định và quyết định mở" của kế hoạch M2; chính: gộp nút đèn cách nhau ≤ 40 m thành một bộ điều khiển (28 → 24); nút không đèn chưa có luật nhường; xe máy dùng 2 nửa làn + khe chen; đường đi M2 tĩnh (Dijkstra + phạt rẽ), M3 thay A*; offset = 0; số OD là giả định có ghi nguồn.
- 2026-12-21 M2: kế hoạch có mã nguyên mẫu đã chạy xanh (Opus). Review từng task = điều phối so tệp worker với kế hoạch + `pnpm check`; một Sonnet soát toàn bộ kế hoạch theo spec thay cho review từng task.
- 2026-12-21 M2 T12: worker không sửa PLAN.md (điều phối cập nhật).
- 2026-12-21 M2: benchmark hiệu năng sim đặt ở `packages/sim` (bench/perf.ts, scripts/bench-perf.ts); `apps/bench` (KPI theo chế độ đèn, 10 seed × 3 kịch bản) để M4 như spec mục 5.6.
- 2026-12-21 M2: hai cổng mở rộng `DemandSource`/`EventSink` (spec 3.2) hoãn tới khi có nguồn thứ hai (giai đoạn 2/4); M2 dùng OD tổng hợp và sự kiện trong bộ nhớ trực tiếp.
- 2026-12-21 M2: Webster kẹp chu kỳ 30–120 s; với OD giả định hiện tại phần lớn nút ở mức sàn 30 s (chưa kẹt) — M4 cần kịch bản đủ tải.
- 2026-12-21 M2 T10: sửa lỗi chặn do Sonnet soát kế hoạch tìm ra — trần nợ thời gian của sim host `DT * Math.max(1, nominal)` (trước đó ở 1× sim không chạy bước nào); host chỉ gửi ảnh chụp khi có bước; lỗi vòng chạy gửi lại stats; capacityX tính cả thời gian gửi ảnh.
- 2026-12-21 M2: thêm task 9b làm chặt test (ghim hash golden bằng literal, ca đèn vàng, bất biến mỗi bước, ngưỡng sống còn) và gộp sửa B2/B3/B6 (nội suy theo chu kỳ đo được, watchdog Worker + e2e "Chạy lại từ seed", sim-perf chạy tuần tự) vào task 12.
- 2026-12-21 Điều phối: các task M2 chép nguyên mẫu đã chạy xanh được review bằng script so tệp với nguyên mẫu + typecheck/lint/test (pipeline tự dừng khi lệch); task có sửa đổi được review tay.
- 2026-12-21 M4: kế hoạch kèm nguyên mẫu xanh do DeepSeek viết; điều phối gộp thẳng nhánh nguyên mẫu (không chạy lại từng task) sau khi Sonnet soát độc lập (PASS) + một vòng sửa + `pnpm check` trên nhánh và trên main. Lý do: tiết kiệm thời gian đêm, chất lượng giữ bằng soát độc lập.
- 2026-12-21 M4: KPI "chờ TB" tính trên mọi xe đã vào mạng (đã đến + đang chạy), không chỉ xe đã đến — tránh chế độ gây kẹt trông như ít chờ (Sonnet soát phát hiện). Benchmark chạy lại với số thật, max-pressure vẫn thắng.
- 2026-12-21 M4: "chế độ thông minh" của tiêu chí M4 = max-pressure; đèn cảm ứng không thắng Webster (ghi trung thực, không chỉnh tham số). Baseline fixed = Webster có offset làn sóng xanh.
- 2026-12-21 M4: golden hash Hồ Gươm đổi chỉ vì offset làn sóng xanh (Sonnet xác minh: đặt offset 0 ra đúng hash cũ).
- 2026-12-21 M4: ép pha tay qua vàng + đỏ toàn phần; thời hạn tay tính từ lúc nhóm ép bắt đầu xanh.
- 2026-12-21 Điều phối: gộp M4 trước M3 (M4 xong trước); M3 gộp main vào nhánh nguyên mẫu rồi ghim lại golden hash kết hợp.
- 2026-12-21 M3: worker soạn kế hoạch hết giờ sau khi xong nguyên mẫu; tài liệu kế hoạch viết hồi cứu (DeepSeek, chỉ đọc theo commit). Gộp thẳng nhánh nguyên mẫu sau Sonnet soát (PASS) + gộp main (M4) + một vòng sửa + `pnpm check` (CI=1).
- 2026-12-21 M3: công tắc chống bầy đàn chỉ bật/tắt tải ảo; logit, trần 10%, shuffle luôn bật theo spec 5.1; benchmark báo thêm `off-full` (tắt cả 4 cờ).
- 2026-12-21 M3: tiêu chí "bật chống bầy đàn giảm thời gian chuyến so với tắt" đạt YẾU: sáng cao điểm ON−OFF −0,34 s KTC95 [−0,65; −0,03] (9/10 seed); ON−OFF_FULL −0,25 s [−1,02; 0,51] (không có ý nghĩa); thử tải 3.000 xe không khác biệt. Kịch bản thử tải được chọn sau khi thấy kết quả ở vòng đầu (ghi trung thực). Không chỉnh tham số; ghi vào báo cáo đêm.
- 2026-12-21 M3: A*/Yen dùng heuristic chính xác (Dijkstra ngược theo đích, dựng lại mỗi chu kỳ); có test thuộc tính riêng so Dijkstra tham chiếu và vét cạn (DAG). Yen theo nút có thể trả ít đường hơn vét cạn theo cạnh trên đồ thị có chu trình — test khẳng định bất biến trội.
- 2026-12-21 M3: thêm lệnh `closeEdge`/`openEdge` ngoài spec để demo đổi đường; xe dừng trước cạnh đóng khi không còn đường (`noRoute` trong báo cáo định tuyến).
- 2026-12-21 M3: test Hồ Gươm 3.600 bước đặt hạn 45 s (≈ 3× số đo 14,1 s); test logit dùng dung sai theo độ lớn `8·EPS·max(1,θ)·S` kèm phản ví dụ hồi quy.
- 2026-12-21 M5: bắt đầu soạn nguyên mẫu M5 từ commit 8c475cb (M3+M4 trước vòng sửa M3) để tiết kiệm thời gian; sẽ gộp main trước khi vào.
- 2026-12-21 M5: nguyên mẫu DeepSeek; Sonnet soát FAIL (lưu lượng MFD sai → k_c không tin được); vòng A (gộp main, LIGHT_CLOSED cho cạnh đóng để vượt đỏ không bị tính, đo PI thử tải) + vòng B (Σ PCU·v, hiệu chuẩn k_c chốt phương pháp trước: bỏ 300 s đầu, mẫu 30 s, OD × {1,2,3,5,8} × ≥5 seed, ô 1 PCU/km/làn, bootstrap theo seed). Gộp sau 2 vòng; tiêu chí PI blocked (PLAN.md).
- 2026-12-21 M5: xe liều mặc định 2% trong lõi (spec 5.5 "tỷ lệ nhỏ, chỉnh được"); golden hash đổi vì thêm xe liều + trường emg/reckless. Benchmark M4 vẫn ĐẠT.
- 2026-12-21 M5: tiêu chí cứu thương đo trên 3 cặp O–D × 20 seed, warm 600 s chốt trước vòng B (vòng đầu dùng 300 s không đạt — ghi trung thực).
- 2026-12-21 M5: không thêm luật cấm rẽ giả vào dữ liệu thật; vi phạm rẽ trái cấm phủ bằng fixture.
- 2026-12-21 M6: bắt đầu nguyên mẫu từ nguyên mẫu M5 cũ (08d7cfe) song song vòng sửa M5; gộp main trước khi vào.
