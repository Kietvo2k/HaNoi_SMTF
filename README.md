# SMTF Hà Nội

Mô phỏng giao thông quanh Hồ Gươm, chạy hoàn toàn trong trình duyệt. AI điều khiển đèn, dẫn xe né kẹt, giữ bớt xe ở cửa ngõ khi trung tâm quá đông và mở đường cho xe cứu thương. Người xem bấm vào từng giao lộ để thấy tình hình và lý do AI quyết định.

Không cần máy chủ, cơ sở dữ liệu hay khoá API. Bản dựng ra là web tĩnh.

> Lưu lượng xe là số giả định của nhóm dự án, không phải số đo. Khung nhìn "camera" ở giao lộ dựng từ vị trí xe trong mô phỏng, không chạy mô hình nhận diện hình ảnh.

## Chạy thử

Cần [Node.js](https://nodejs.org) 24 trở lên và pnpm 11 (`npm install -g pnpm@11.28.5`).

```bash
git clone https://github.com/Kietvo2k/HaNoi_SMTF.git
cd HaNoi_SMTF
pnpm install
pnpm --filter @smtf/web dev
```

Mở địa chỉ hiện ra trong terminal, thường là `http://localhost:5173`. Mô phỏng tự chạy ngay.

## Dùng thế nào

| Muốn | Bấm |
|---|---|
| Đổi cách xem | Bản đồ, Thành phố 3D, So sánh (góc trên trái) |
| So AI với đèn hẹn giờ | So sánh; hoặc đổi "Đèn giao thông" giữa "AI điều khiển" và "Hẹn giờ" |
| Xem một giao lộ | Bấm vòng tròn trên bản đồ, đọc bảng Giao lộ |
| Theo dõi một xe | Bấm xe trong danh sách "Xe đang chạy vào" |
| Xem cả khu | Bảng Toàn khu; số liệu kỹ thuật nằm trong các mục gập |
| Thử tai nạn, quá đông, xe cứu thương | Bảng Tình huống |
| Đổi giờ | Chọn buổi và kéo thanh thời gian ở dưới cùng |

Thêm `?debug=1` vào địa chỉ để có bảng kỹ thuật: chạy, dừng, từng bước, tốc độ, seed và chế độ đèn cảm ứng.

## Cấu trúc

| Thư mục | Việc |
|---|---|
| `apps/web` | Giao diện: React, MapLibre (2D), three.js (3D) |
| `apps/bench` | Bộ đo chuẩn so các chế độ đèn |
| `packages/sim` | Lõi mô phỏng, không dùng DOM, React hay mạng |
| `packages/network` | Dựng mạng đường và dữ liệu thành phố từ OpenStreetMap |
| `packages/shared` | Kiểu dữ liệu và hợp đồng lệnh, sự kiện dùng chung |
| `data/hoan-kiem` | Mạng đường, kịch bản, dữ liệu thành phố đã dựng sẵn |
| `docs` | Tài liệu |

## Lệnh

| Lệnh | Việc |
|---|---|
| `pnpm --filter @smtf/web dev` | Chạy web để phát triển |
| `pnpm build` | Dựng web tĩnh ra `apps/web/dist` |
| `pnpm --filter @smtf/web preview` | Mở bản đã dựng ở cổng 4173 |
| `pnpm typecheck`, `pnpm lint`, `pnpm test` | Kiểm kiểu, kiểm quy tắc mã, test đơn vị |
| `pnpm test:e2e` | Kiểm thử bằng trình duyệt; phải chạy `pnpm build` trước |
| `pnpm bench` | Đo AI so với đèn hẹn giờ |
| `pnpm check` | Chạy tất cả, khoảng 8–9 phút; chỉ gộp mã khi lệnh này đạt |

Lần đầu chạy kiểm thử trình duyệt cần tải Chromium: `pnpm --filter @smtf/web exec playwright install chromium`.

## Tài liệu

- [Hướng dẫn tích hợp](docs/TICH-HOP.md): nhúng web, dùng riêng lõi mô phỏng, gửi lệnh, thêm kịch bản, đổi khu vực. **Người mới nhận dự án nên đọc tệp này.**
- [Bản thiết kế](docs/superpowers/specs/2026-12-20-hanoi-smtf-design.md): mục tiêu và thuật toán.
- [Nhật ký quyết định](docs/decisions.md): vì sao mã như hiện nay. Chỗ nào khác bản thiết kế thì theo nhật ký.
- [Kế hoạch và việc còn nợ](PLAN.md).
- [Quy tắc viết mã](AGENTS.md).

## Giới hạn đã biết

- Xe chưa biết nhường nhau ở ngã không đèn, nên đôi lúc đi xuyên qua nhau. Hàng chờ ở nút lớn còn vài cặp xe chạm nhau.
- Giữ xe ở cửa ngõ làm trung tâm bớt đông nhưng chưa giữ được mật độ sát mức tối ưu ±10% như mục tiêu ban đầu.
- Cầu Long Biên và Chương Dương trong cảnh 3D không có xe, vì nằm ngoài vùng mô phỏng.
- Cảnh 3D nặng nếu máy không có card đồ hoạ.
- GitHub Actions có thể báo đỏ ở một bài: "M7 3D hiệu năng". Máy của GitHub không có card đồ hoạ, hai lần chạy ngày 22/12/2026 đạt 16–17 khung/giây so với ngưỡng 20. Hai lần đó các bài khác đều qua.

## Dữ liệu và giấy phép

Dữ liệu bản đồ © những người đóng góp OpenStreetMap, theo giấy phép [ODbL](https://www.openstreetmap.org/copyright). Phải giữ dòng ghi nguồn này trên bản đồ khi dùng lại.

Mã nguồn chưa chọn giấy phép. Hỏi chủ kho trước khi phát hành lại.
