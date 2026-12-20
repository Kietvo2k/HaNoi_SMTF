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
