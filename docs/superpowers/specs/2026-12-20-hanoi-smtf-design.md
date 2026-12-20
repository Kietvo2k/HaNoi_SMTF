# SMTF Hà Nội — Thiết kế tổng thể

Ngày: 20/12/2026. Trạng thái: đã duyệt thiết kế, chờ duyệt văn bản spec.
Thay cho bản Sài Gòn (`F:\File\FileLapTrinhF\SaiGon_SMTF`, dừng ở commit `5095015`). Bản này xây lại từ đầu, không chép mã cũ.

## 1. Mục tiêu

Một hệ thống giao thông thông minh cho khu **Hồ Gươm (Hoàn Kiếm, Hà Nội)**. Lõi là mô phỏng giao thông chạy trong trình duyệt, và **phải hiện ra được thuật toán cốt lõi**:

- xe dò đường thế nào;
- đoạn nào kẹt, kẹt lan ra sao;
- hệ thống giảm kẹt thế nào: đổi đường cho xe, điều chỉnh đèn, hạn chế xe vào vùng kẹt.

Ba nhóm việc phải làm được, gồm so sánh đèn thông minh với đèn cố định, phát hiện vi phạm, và cho người dùng điều khiển trực tiếp. Sau đó các web công dân, cán bộ, phân tích camera và trợ lý AI cắm vào cùng lõi đó.

**Ràng buộc demo:** demo được ở bất kỳ đâu mà không cần máy chủ riêng. Chỉ dùng Vercel, Supabase và Firebase (chỉ để thông báo đẩy). Không cấu hình cloud thì vẫn chạy được bằng dữ liệu mẫu.

## 2. Bài học từ bản Sài Gòn (bắt buộc tránh)

| Lỗi cũ | Nguyên nhân | Cách tránh ở bản này |
|---|---|---|
| Đường 3D cắt cụt, nổi lơ lửng, cầu gãy | Hình học dựng thủ tục từ OSM, không có test hình học | Mạng đường xử lý offline một lần; test liên thông, không có cạnh cụt, golden test hình học. 3D để cuối cùng và dùng chính đồ thị đã qua test. |
| Lệnh đèn bị trạm từ chối (`COMMAND_UNSUPPORTED`) | Hợp đồng giữa các khối lệch nhau, chỉ test từng khối riêng | Hợp đồng có kiểu dùng chung trong `packages/shared`; test xuyên lớp cho mọi luồng lệnh |
| Quota Firebase vượt 2–2,4 lần | Mô phỏng ghi lên cloud mỗi 2–5 giây; bản đồ nghe cả nhánh dữ liệu nặng | Mô phỏng chạy trong trình duyệt, không đồng bộ liên tục; chỉ gửi sự kiện có ý nghĩa, gom lô; có bài đo quota trong cổng kiểm |
| 3D mở lần đầu 29–35 giây, tự hạ về Lite | Pipeline đồ hoạ nặng, ngưỡng giám sát tính sai | Giai đoạn 1 không có 3D; mục tiêu hiệu năng đo bằng benchmark tự động |
| Năm khối làm song song, khối nào cũng dở | Phạm vi quá rộng ngay từ đầu | Sáu giai đoạn tuần tự; mỗi mốc có kết quả xem được và tiêu chí xong rõ |
| Tệp khổng lồ, quy trình nặng (hàng chục tệp quy trình) | Tích luỹ không dọn | Mỗi tệp một việc, dưới khoảng 300 dòng; quy trình chỉ có `AGENTS.md` và `PLAN.md` |

## 3. Kiến trúc

### 3.1 Cấu trúc repo (monorepo pnpm)

```
SMTF_REFACTOR/
├─ data/hoan-kiem/        # OSM thô, đồ thị đã xử lý, luật giao thông, kịch bản OD, nền GeoJSON
├─ packages/
│  ├─ shared/             # kiểu dữ liệu, hợp đồng lệnh/sự kiện, hằng số
│  ├─ network/            # OSM → đồ thị làn, nút giao, pha đèn, luật; chạy offline
│  └─ sim/                # lõi mô phỏng TS thuần, không DOM
│      ├─ engine/         # bước thời gian cố định dt = 0,5 s, RNG theo seed
│      ├─ vehicles/       # sinh xe theo OD, mô hình xe máy/ô tô/buýt
│      ├─ routing/        # A*, BPR, dự báo, Yen k=3, chống bầy đàn
│      ├─ signals/        # Webster, cảm ứng, max-pressure, làn sóng xanh, tay, ưu tiên khẩn cấp
│      ├─ control/        # gating vùng theo MFD + bộ điều khiển PI
│      ├─ violations/     # vượt đỏ, sai chiều, rẽ cấm
│      ├─ explain/        # nhật ký quyết định "vì sao"
│      └─ metrics/        # KPI, MFD
├─ apps/
│  ├─ web/                # React + Vite + MapLibre + lớp canvas/WebGL; mọi app theo route
│  └─ bench/              # CLI benchmark headless
├─ api/                   # Vercel Functions (từ giai đoạn 2)
├─ supabase/              # migration, RLS, seed (từ giai đoạn 2)
└─ docs/                  # spec, quyết định, kế hoạch
```

**Chiều phụ thuộc:** `shared` ← `network` ← `sim` ← `apps/*`. `sim` không import DOM, React hay mạng.

### 3.2 Hai cổng mở rộng của lõi

- **`DemandSource`** (nguồn lưu lượng):
  - `SyntheticOD`: OD giả định theo kịch bản, dùng mặc định;
  - `CameraCounts`: số đếm từ camera, dùng để hiệu chỉnh lưu lượng ở cửa vào (giai đoạn 4).
- **`EventSink`** (nơi nhận sự kiện):
  - `MemorySink`: giữ trong bộ nhớ, dùng mặc định;
  - `SupabaseSink`: gom lô rồi đẩy vi phạm, sự cố, quyết định lên cloud (giai đoạn 2).

### 3.3 Luồng dữ liệu trong trình duyệt

```
UI ──lệnh có kiểu──▶ sim.worker ──ảnh chụp 10 Hz (Float32Array, transferable)──▶ lớp vẽ (nội suy 60 FPS)
                          └──sự kiện (vi phạm, quyết định, KPI)──▶ store UI (Zustand)
```

- **Lệnh:** `setScenario`, `setSignalMode`, `setPhase`, `closeEdge`, `openEdge`, `spawnEmergency`, `setGuidanceShare`, `setAntiHerding`, `setGating`, `play`, `pause`, `step`, `setSpeed`.
- **Phản hồi:** Worker trả `ack` hoặc `error` có mã cho mọi lệnh. Không lệnh nào bị bỏ qua im lặng.

## 4. Mô hình giao thông Hà Nội

- **Phương tiện:** xe máy khoảng 75%, ô tô khoảng 22%, xe buýt khoảng 3% (tỷ lệ chỉnh được theo kịch bản). Quy đổi PCU: xe máy 0,3; ô tô 1; buýt 2. Sức chứa và lưu lượng tính bằng PCU.
- **Chuyển động:** ô tô và buýt bám xe theo IDM. Xe máy chen ngang trong làn và dồn lên đầu vạch dừng, mô hình hoá bằng hàng đợi có mật độ cao hơn và khe chen.
- **Luật:** đường một chiều, cấm rẽ trái theo nút, phố đi bộ quanh hồ tối thứ Sáu đến Chủ nhật, cấm xe tải giờ cao điểm. Luật là dữ liệu trong `data/hoan-kiem/rules.json`, có test.
- **Kịch bản OD:** sáng cao điểm, trưa, tối cuối tuần (phố đi bộ). OD giữa các cửa vào của khu, là số giả định có ghi nguồn ước lượng.

## 5. Thuật toán cốt lõi

### 5.1 Dò đường có dự báo và chống bầy đàn

**Cách tính:**
- A* trên đồ thị làn, có phạt rẽ và tôn trọng luật cấm rẽ và đường một chiều. Heuristic là khoảng cách chim bay chia vận tốc tối đa, đảm bảo không đánh giá quá chi phí.
- Chi phí cạnh theo BPR: `t = t₀ · (1 + 0,15 · (v/c)⁴)`, với `v` là mật độ **dự báo** 3–5 phút tới. Dự báo bằng làm mượt hàm mũ cộng xu hướng (Holt) trên chuỗi mật độ của từng cạnh.
- Chỉ một phần xe "dùng app dẫn đường", mặc định 30%, chỉnh được. Xe đó lấy 3 đường ngắn nhất (Yen) rồi chọn theo xác suất logit: `P_i ∝ exp(−θ · cost_i)`.
- Mỗi 30 giây mô phỏng xe xét đổi đường. Chỉ đổi khi đường mới rẻ hơn ít nhất 15%. Mỗi chu kỳ đổi tối đa 10% số xe có app.

**Hiển thị:**
- nút A* đã duyệt, tô theo thứ tự;
- 3 đường ứng viên kèm chi phí và xác suất;
- đường cũ nét đứt, đường mới nét liền;
- bộ đếm "xe đã né kẹt";
- công tắc chống bầy đàn để thấy hiệu ứng đường thay thế cũng kẹt khi tắt.

### 5.2 Đèn tín hiệu

**Bốn chế độ:**
- **Cố định Webster (đường cơ sở):** `C₀ = (1,5L + 5) / (1 − Y)`, chia thời gian xanh theo tỷ lệ lưu lượng tới hạn. Tính từ OD của kịch bản, để so với một đèn cố định được chỉnh tốt.
- **Cảm ứng:** kéo dài pha xanh mỗi lần có xe đến trong khe 3 giây, trần 60 giây.
- **Max-pressure:** áp lực pha = Σ (hàng chờ vào − hàng chờ ra) theo các chuyển động của pha. Chọn pha áp lực lớn nhất, có hai ràng buộc: xanh tối thiểu 7 giây, và không hướng nào chờ quá 90 giây (chống bỏ đói).
- **Làn sóng xanh:** tối ưu độ lệch pha (offset) dọc trục Đinh Tiên Hoàng – Tràng Tiền theo vận tốc mục tiêu. Áp dụng cho chế độ cố định và cảm ứng.

**Điều khiển tay và ưu tiên:** điều khiển tay ghi đè pha có thời hạn. Ưu tiên khẩn cấp xem ở 5.4.

**Hiển thị:** vòng pha mỗi nút; khi hover hiện áp lực từng pha; biểu đồ thời gian – quãng đường của làn sóng xanh.

### 5.3 Điều tiết vùng kẹt bằng MFD

- **Đo:** liên tục tính mật độ trung bình và lưu lượng trung bình của vùng quanh hồ, theo PCU/km/làn. Điểm tới hạn `k_c` ước lượng từ dữ liệu benchmark của chính khu.
- **Điều khiển:** bộ PI tính tổng lưu lượng cho phép vào vùng: `u(t) = u(t−1) + K_P·(k(t−1) − k(t)) + K_I·(k_c − k(t))`. Lưu lượng đó chia cho các nút cửa ngõ bằng cách rút ngắn hoặc kéo dài pha xanh của hướng đi vào.
- **Kích hoạt:** khi mật độ vượt 70% `k_c`. Tắt khi xuống dưới 60%, để không bật tắt liên tục.
- **Hiển thị:** đồ thị MFD trực tiếp với chấm trạng thái hiện tại; viền vùng; biểu tượng ở nút đang gating; so sánh có và không có gating.

### 5.4 Ưu tiên xe khẩn cấp

- Xe cứu thương dùng A* không phạt kẹt quá mức.
- Đèn trên tuyến chuyển xanh trước khi xe tới 1–2 nút, đồng thời xả hàng chờ phía trước.
- **Hiển thị:** thời gian đến nơi khi có và không có ưu tiên.

### 5.5 Vi phạm

- **Loại vi phạm:**
  - vượt vạch dừng khi đèn đã đỏ quá 0,5 giây;
  - đi sai chiều đường một chiều;
  - rẽ trái ở nút cấm.
- **Xe vi phạm:** tỷ lệ "xe liều" nhỏ, cố định theo seed, chỉnh được.
- **Bản ghi:** `{id, loại, nút/cạnh, thời điểm sim, biển số giả, loại xe}`. Biển số giả không trùng mẫu biển thật đã cấp.

### 5.6 Giải thích và kiểm chứng

- **Nhật ký "vì sao":** mọi quyết định của đèn, đổi đường, gating và ưu tiên đều ghi kèm lý do bằng số, ví dụ "Nút Tràng Tiền chọn pha B: áp lực 14,2 > 9,8".
- **Chạy từng bước:** tạm dừng rồi `step` từng bước dt.
- **Benchmark CLI** (`apps/bench`):
  - chạy mỗi chế độ trên 10 seed × 3 kịch bản;
  - in KPI trung bình kèm khoảng tin cậy 95%;
  - KPI gồm: thời gian chờ trung bình, hàng đợi dài nhất, thông lượng (PCU/phút), thời gian chuyến trung bình, số xe né kẹt.

## 6. Giao diện Trung tâm mô phỏng

- **Bố cục:**
  - thanh trên: kịch bản, chế độ đèn, chạy/dừng/bước, tốc độ 1×/5×/10×, So sánh;
  - bản đồ ở giữa;
  - bảng bên có các tab KPI, MFD, Vì sao, Vi phạm, Lớp hiển thị;
  - dòng thời gian ở dưới.
- **Tương tác trên bản đồ:**
  - bấm xe để xem đường;
  - bấm nút giao để xem và đổi pha;
  - chuột phải vào cạnh để chặn hoặc mở đường.
- **Lớp hiển thị** bật/tắt được: xe, nhiệt kẹt, A* đã duyệt, đường ứng viên, gating, làn sóng xanh, vi phạm. Mặc định chỉ bật xe, nhiệt kẹt và vi phạm.
- **Nhiệt kẹt:** màu cạnh theo `v/c`, làm mượt trên 10 giây, thang xanh lá → vàng → đỏ.
- **So sánh:** chia đôi bản đồ, hai Worker cùng seed; KPI đặt cạnh nhau kèm chênh lệch %.
- **Thuyết trình:** 6 cảnh theo thứ tự bình thường → cao điểm → tai nạn chặn đường → né kẹt → gating → cứu thương. Mỗi cảnh có một câu chú thích và nút "Tiếp".
- **Nền bản đồ:** GeoJSON trích từ OSM (mặt nước, đường) cho khu Hồ Gươm, nằm trong repo; không gọi máy chủ bản đồ ngoài. Nếu cần nền chi tiết hơn thì thêm PMTiles ở M6.
- **Hiển thị chung:** giao diện tiếng Việt, số theo định dạng Việt Nam. Desktop trước; mobile xem được.

## 7. Hạ tầng

| Thành phần | Nơi chạy |
|---|---|
| Mô phỏng và thuật toán | Trình duyệt (Web Worker) |
| Web | Vercel, SPA tĩnh, route theo vai trò |
| Đăng nhập, dữ liệu, thời gian thực, ảnh vi phạm | Supabase: Postgres, Auth, Realtime, Storage, quyền bằng RLS |
| API nhạy cảm (duyệt, nộp phạt giả lập, trợ lý AI) | Vercel Functions, giữ khoá dịch vụ và khoá LLM |
| Thông báo đẩy | Firebase Cloud Messaging (chỉ phần này của Firebase) |
| YOLO đếm xe | Trình duyệt (ONNX Runtime Web) trên clip quay sẵn; `edge-agent` của bạn đẩy số đếm lên Supabase khi có máy |
| Trợ lý AI | Vercel Function gọi API LLM; công cụ đọc trạng thái sim do trình duyệt gửi, cùng dữ liệu Supabase |

**Quy tắc quota:**
- Sim không đồng bộ liên tục lên cloud. Chỉ đẩy sự kiện có ý nghĩa, gom lô theo cửa sổ ≥ 15 giây.
- Ngân sách gói free của Supabase, Vercel và Firebase ghi vào `docs/QUOTA.md` ở giai đoạn 2, sau khi tra giới hạn hiện hành. Cổng kiểm có bài đo một ngày demo (8 giờ, 20 người xem) phải ≤ 70% ngân sách.
- Thiếu biến môi trường Supabase thì web tự chạy chế độ "Dữ liệu mẫu" có nhãn rõ.

## 8. Năm ứng dụng và sáu giai đoạn

| Giai đoạn | Nội dung | Xong khi |
|---|---|---|
| **1. Trung tâm mô phỏng** | Mục 3–6, mốc M0–M6 (mục 9) | Benchmark thắng; 6 cảnh thuyết trình chạy trên bản Vercel tĩnh |
| **2. Backend và đăng nhập** | Supabase (schema, RLS, Auth theo vai trò công dân/cán bộ/admin), `SupabaseSink`, Vercel Functions, `QUOTA.md` | Test hợp đồng API xanh; bài đo quota đạt |
| **3. Cán bộ và Công dân** | Công dân: tra biển, vi phạm, VietQR giả lập, biên lai, khiếu nại, thông báo, **dẫn đường né kẹt bằng A* của sim**, cảnh báo theo tuyến đã lưu. Cán bộ: duyệt vi phạm (ảnh/clip), điều khiển đèn, xử lý sự cố, khiếu nại, SOS, thống kê, nhật ký. Admin: duyệt cán bộ, phân quyền, cấu hình kịch bản. | Playwright: công dân nộp phạt end-to-end; cán bộ duyệt thì công dân thấy đổi trong ≤ 2 giây |
| **4. Camera và phân tích** | `CameraCounts` từ YOLO + ByteTrack (trình duyệt hoặc `edge-agent`); dashboard lưu lượng và tốc độ theo tuyến; danh sách camera và thiết bị biên | Số đếm từ clip mẫu hiệu chỉnh OD; dashboard khớp số đếm |
| **5. Trợ lý AI** | Agent hỏi đáp tiếng Việt, công cụ đọc trạng thái sim, nhật ký "vì sao", KPI, Supabase | Bộ câu hỏi chuẩn: trả đúng số liệu, không bịa |
| **6. 3D (tuỳ chọn)** | Cảnh 3D dựng từ chính đồ thị `network` đã qua test hình học | Chỉ bắt đầu khi giai đoạn 1–3 ổn định |

Mỗi giai đoạn từ 2 trở đi có spec riêng trước khi làm. Spec này chỉ chốt chi tiết giai đoạn 1.

## 9. Giai đoạn 1: các mốc

| Mốc | Nội dung | Tiêu chí xong |
|---|---|---|
| **M0 Nền** | Monorepo pnpm, TS strict, ESLint, Vitest, Playwright, `pnpm check`, CI GitHub Actions, `AGENTS.md`, `PLAN.md` | `pnpm check` xanh trên repo rỗng có 1 test mẫu |
| **M1 Mạng đường** | Trích OSM khu Hồ Gươm, dựng đồ thị làn, nút giao, pha đèn mặc định, luật; nền GeoJSON; trang xem đồ thị trên MapLibre | Test liên thông, không cạnh cụt, luật khớp bảng; golden hình học; xem được trên web |
| **M2 Lõi mô phỏng** | Engine, RNG seed, sinh xe theo OD, xe máy/ô tô/buýt, đèn Webster, Worker, lớp vẽ xe | Bảo toàn số xe; hash trạng thái cố định sau 3.600 bước cùng seed; 3.000 xe ở 10× thời gian thật |
| **M3 Dò đường** | A*, BPR, dự báo Holt, Yen k=3, logit, chống bầy đàn, đổi đường; các lớp hiển thị tương ứng | A* khớp Dijkstra (kiểm theo thuộc tính); bật chống bầy đàn giảm thời gian chuyến so với tắt trong benchmark |
| **M4 Đèn thông minh** | Cảm ứng, max-pressure, làn sóng xanh, điều khiển tay; chế độ So sánh; `apps/bench` | Max-pressure không vi phạm trần chờ 90 giây; chế độ thông minh thắng Webster về thời gian chờ ở cả 3 kịch bản, khoảng tin cậy 95% không chồng nhau |
| **M5 Điều tiết, khẩn cấp, vi phạm** | Gating MFD + PI, ưu tiên cứu thương, 3 loại vi phạm, nhật ký "vì sao", chạy từng bước | PI giữ mật độ quanh `k_c` trong kịch bản cao điểm; cứu thương đến nhanh hơn khi có ưu tiên; vi phạm chỉ sinh từ xe liều |
| **M6 Thuyết trình và phát hành** | 6 cảnh, chỉnh giao diện, kiểm a11y cơ bản, triển khai Vercel tĩnh | Playwright chạy hết 6 cảnh không lỗi console; bản Vercel mở được, không request ra ngoài origin |

**Mục tiêu hiệu năng:**
- 3.000 phương tiện, sim chạy ≥ 10× thời gian thật trong Worker;
- giao diện ≥ 50 FPS trên laptop có GPU tích hợp;
- mở trang lần đầu < 5 giây.

## 10. Kiểm thử

| Lớp | Kiểm gì | Công cụ |
|---|---|---|
| `network` | Liên thông, không cạnh cụt, nút nào cũng có pha, luật một chiều và cấm rẽ, golden hình học | Vitest |
| `sim` từng thuật toán | A* so với Dijkstra trên đồ thị ngẫu nhiên; BPR; Webster khớp ví dụ tính tay; max-pressure tôn trọng xanh tối thiểu và trần chờ; PI hội tụ; xe không xuyên nhau; chỉ xe liều vượt đỏ | Vitest + fast-check |
| `sim` toàn cục | Hash hồi quy theo seed; bảo toàn số xe | Vitest |
| Benchmark | Chế độ thông minh thắng Webster (mục 9, M4); chạy bản rút gọn trong `pnpm check`, bản đủ trong CI hằng đêm | `apps/bench` |
| Web | Lệnh Worker có `ack`/`error`; lớp vẽ; kịch bản thuyết trình end-to-end | Vitest + Playwright headless |

**Cổng kiểm duy nhất:** `pnpm check` chạy typecheck, lint, test, benchmark rút gọn và build. Xanh mới được gộp.

## 11. Xử lý lỗi

- Lệnh sai thì Worker trả `error` có mã.
- Worker chết thì UI hiện thông báo và nút "Chạy lại từ seed".
- Dữ liệu mạng đường hỏng thì build thất bại, không để lọt ra lúc chạy.
- Không nuốt lỗi.

## 12. Ngoài phạm vi giai đoạn 1

Backend, đăng nhập, web công dân/cán bộ/admin, camera thật, trợ lý AI, 3D, mobile đầy đủ, dữ liệu lưu lượng đo thật.
