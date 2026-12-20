# Kế hoạch đang chạy

Lộ trình: `docs/superpowers/plans/2026-12-20-gd1-roadmap.md`. Quyết định: `docs/decisions.md`.

| Mốc | Trạng thái | Ghi chú |
|---|---|---|
| M0 Nền | Xong (db8ed7b) | `pnpm check` xanh |
| M1 Mạng đường | Xong (4bf5c51): task 1–8 + 6b; ảnh docs/screens/m1-mang-duong.png | `docs/superpowers/plans/2026-12-20-m1-mang-duong.md` |
| M2 Lõi mô phỏng | Xong (831866a): 12 task + 9b; Worker 3.315 xe, 207× khả năng, 10× thực chạy; ảnh docs/screens/m2-*.png | `docs/superpowers/plans/2026-12-21-m2-loi-mo-phong.md` |
| M3 Dò đường | Xong nguyên mẫu (b08200b): 10 task; `pnpm check` xanh; benchmark thử tải 10 seed ON−OFF = −5,81 s KTC95 [−9,62; −2,00], thắng 8/10 seed; ảnh `docs/screens/m3-do-duong.png` | Kế hoạch: `D:/FilelaptrinhD/SMTF_REFACTOR-wt/_dieuphoi/2026-12-21-m3-do-duong.md` |
| M4 Đèn thông minh | Đang soạn kế hoạch | |

## Giới hạn đã biết (để M2 quyết định)
- Đường đôi có giải phân cách tạo nhiều nút sát nhau ở một ngã tư → một ngã tư có thể có nhiều nút có đèn (dữ liệu thật: 28 nút đèn, 54 pha).
- Restriction OSM có `via` là way bị bỏ qua.

## Nợ kỹ thuật
- M1 t5 movements.ts:25-26: khi mọi lối không quay đầu bị cấm, mã sinh quay đầu mà không kiểm cấm rẽ (kể cả no_u_turn). Lỗi từ kế hoạch; sửa trước M5 (vi phạm rẽ cấm).
- M1 t5 movements.ts:16: `banned` chỉ so osmWayId, không so hướng → no_u_turn cùng một way có thể cấm nhầm lối đi thẳng. Lỗi từ kế hoạch.
- M1 t6 validate.ts: không kiểm chuyển động trỏ cạnh không tồn tại; test hỏng thiếu ca không liên thông, pha ở nút không đèn, cấm rẽ sai tên. Chỉ được thắt chặt, không nới.
- M1 t6b movements.ts:25-27: way `from` xuyên qua via, hai chiều đều có cạnh vào → `turn` chỉ chọn cạnh ra, cấm nhầm cạnh vào phía kia. Hiếm (OSM yêu cầu from kết thúc tại via). Dữ liệu thật hiện không bị ảnh hưởng (network.json không đổi byte nào sau 6b).
- M1 t6b: `only_*` không cạnh nào khớp `turn` theo hình học → rơi về quay đầu. Hiếm.
- M1 t7: network.json/basemap.json chưa có trường ghi nguồn ODbL (chỉ osm-raw.json có); ghi nguồn hiển thị trên bản đồ ở task 8.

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
```
