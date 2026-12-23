# Hướng dẫn tích hợp

Dành cho người nhận dự án để ghép vào sản phẩm khác. Chạy được web theo [README](../README.md) trước đã.

## Chọn cách ghép

| Bạn cần | Cách |
|---|---|
| Có nguyên trang web trong sản phẩm của mình | [1. Nhúng web tĩnh](#1-nhúng-web-tĩnh) |
| Giao diện riêng, chỉ lấy phần mô phỏng | [2. Chạy mô phỏng trong Worker](#2-chạy-mô-phỏng-trong-worker) |
| Tính toán trên máy chủ hoặc viết script | [3. Gọi thẳng lõi mô phỏng](#3-gọi-thẳng-lõi-mô-phỏng) |

Các gói `@smtf/*` là gói nội bộ, chưa phát hành lên npm và xuất thẳng tệp `.ts`. Cách đơn giản nhất là làm việc ngay trong kho này. Muốn chép sang kho khác thì chép `packages/shared`, `packages/network`, `packages/sim` cùng `tsconfig.base.json`, khai báo trong `pnpm-workspace.yaml`, và dùng công cụ dựng đọc được TypeScript (Vite, hoặc Node 24).

## 1. Nhúng web tĩnh

```bash
pnpm install
pnpm build
```

Đưa `apps/web/dist` lên nơi chứa web tĩnh bất kỳ, hoặc nhúng bằng `<iframe>`. Kho có sẵn `vercel.json` cho Vercel, nhưng chưa được triển khai thật lần nào.

- Bản dựng giả định nằm ở gốc tên miền. Đặt trong thư mục con thì dựng với `pnpm --filter @smtf/web exec vite build --base=/thu-muc-con/` rồi thử lại cả cảnh 3D.
- Trang không gọi ra ngoài tên miền của nó; kiểm thử `m6-tinh.spec.ts` canh điều này.
- Hiện chưa có cách điều khiển trang nhúng từ trang cha. Cần thì dùng cách 2.

## 2. Chạy mô phỏng trong Worker

Giao diện nói chuyện với mô phỏng qua thông điệp. Mẫu đầy đủ:

- Phía Worker: [`sim.worker.ts`](../apps/web/src/sim/sim.worker.ts), nạp dữ liệu rồi gọi `createSimHost`.
- Phía giao diện: [`sim-client.ts`](../apps/web/src/sim/sim-client.ts), biến mỗi lệnh thành một Promise.
- Hợp đồng: [`sim-protocol.ts`](../packages/shared/src/sim-protocol.ts), kiểu của mọi lệnh và sự kiện.

```ts
import { createSimClient, workerPort } from './sim-client.ts';

const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
const client = createSimClient(workerPort(worker), {
  onEvent: (ev) => { if (ev.type === 'stats') console.log(ev.stats.active); },
  onCrash: (message) => console.error(message),
});
await client.send({ type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 1 });
await client.send({ type: 'setSignalMode', mode: 'max-pressure' });
await client.send({ type: 'play' });
```

### Lệnh gửi vào

Gửi dạng `{ reqId, cmd }`. Mỗi lệnh có đúng một phản hồi `ack` hoặc `error` kèm mã lỗi.

| Lệnh | Tham số | Việc |
|---|---|---|
| `setScenario` | `scenarioId`, `seed` | Nạp kịch bản; phải gửi trước các lệnh điều khiển |
| `play`, `pause` | | Chạy, dừng |
| `step` | `count` | Tính nhanh `count` bước; chỉ dùng khi đang dừng |
| `setSpeed` | `speed`: 1, 5 hoặc 10 | Tốc độ chạy |
| `setSignalMode` | `mode`: `fixed`, `actuated`, `max-pressure` | Hẹn giờ, cảm ứng, AI |
| `setPhase` | `node`, `phaseId`, `durationS` | Ép một pha đèn bằng tay |
| `closeEdge`, `openEdge` | `edgeId` | Chặn, mở một đoạn đường |
| `spawnEmergency` | `fromNode`, `toNode` | Gọi xe cứu thương |
| `setGuidanceShare` | `share`: 0 đến 1 | Tỉ lệ xe nghe AI dẫn đường |
| `setAntiHerding` | `enabled` | Tránh dồn mọi xe sang cùng một đường |
| `setGating` | `enabled` | Giữ xe ở cửa ngõ |

`sim-client` bỏ cuộc sau 5 giây mỗi lệnh. Khi tua xa, chia `step` thành nhiều lệnh 50 bước như `scenes.ts` đang làm.

### Sự kiện nhận về

| Sự kiện | Nội dung |
|---|---|
| `ready` | Danh sách kịch bản |
| `scenarioLoaded` | Thông tin kịch bản, gồm gốc toạ độ `origin` |
| `snapshot` | Vị trí mọi xe, tối đa 10 lần mỗi giây |
| `stats` | Số xe, thời gian chờ, hàng xe dài nhất |
| `signals` | Trạng thái và áp lực từng nút đèn |
| `routing`, `explain`, `violations`, `mfd`, `emergency` | Đổi đường, lý do quyết định, vi phạm, mật độ vùng, cứu thương |
| `ack`, `error` | Phản hồi của lệnh |

### Đọc `snapshot`

`buf` là `Float32Array`, mỗi xe 6 số liền nhau (`SNAPSHOT_STRIDE`):

| Vị trí | Nghĩa |
|---|---|
| 0 | Mã xe |
| 1, 2 | x về phía đông, y về phía bắc, tính bằng mét từ `origin` |
| 3 | Hướng, radian; 0 là đông, tăng ngược chiều kim đồng hồ |
| 4 | Loại: 0 xe máy, 1 ô tô, 2 buýt |
| 5 | Tốc độ, m/s |

`path` mỗi xe 3 số: chỉ số đoạn đường trong `network.edges`, số mét đã đi trên đoạn, chỉ số đoạn kế tiếp hoặc −1. Chỉ số bằng hoặc lớn hơn số đoạn là đoạn bóng dành cho xe đi ngược chiều.

Đổi mét sang kinh độ, vĩ độ bằng các hàm trong [`local-frame.ts`](../packages/shared/src/local-frame.ts).

Mô phỏng coi giao lộ là một điểm, nên vẽ thẳng `buf` sẽ thấy xe rẽ gập và dừng giữa nút. Muốn xe chạy mượt, dùng `displayedVehicles` trong [`display.ts`](../apps/web/src/sim/display.ts): hàm này trả về cùng bố cục 6 số.

## 3. Gọi thẳng lõi mô phỏng

Ví dụ chạy được ngay, không cần trình duyệt:

```bash
node packages/sim/scripts/vi-du-tich-hop.ts
```

Script so đèn hẹn giờ với AI trong 10 phút mô phỏng và in vị trí một xe. Phần cốt lõi:

```ts
const network = loadNetwork(networkJson);
const scenario = parseScenario(scenarioJson);
const sim = createSim({ network, scenario, seed: 1, signalMode: 'max-pressure' });
sim.step(1200);                               // mỗi bước 0,5 giây
const { active, arrived, kpi } = sim.counters();
const vehicles = writeSnapshot(sim.net, sim.state);
```

Cùng kịch bản, seed, cấu hình và chuỗi lệnh thì luôn ra cùng kết quả. `sim.hash()` cho mã để kiểm điều đó.

## Thêm một kịch bản

1. Chép `data/hoan-kiem/scenarios/trua.json`, đổi `id`, `name`, số xe mỗi giờ giữa bốn cửa `bac`, `dong`, `nam`, `tay`. `mix` phải có tổng bằng 1. Ghi nguồn số liệu vào `source`.
2. Nạp tệp trong [`sim.worker.ts`](../apps/web/src/sim/sim.worker.ts).
3. Muốn hiện trên thanh thời gian thì thêm vào `SLOTS` trong [`timeline-run.ts`](../apps/web/src/sim/timeline-run.ts).
4. Muốn có trong trang So sánh thì thêm vào danh sách trong [`CompareView.tsx`](../apps/web/src/compare/CompareView.tsx).

Tình huống bấm là chạy nằm trong [`scenes.ts`](../apps/web/src/present/scenes.ts).

Có số đếm xe thật thì thay `vehPerHour` ở bước 1. Mọi số hiện nay đều là giả định.

## Đổi sang khu vực khác

Dự án mới chạy với quanh Hồ Gươm. Đổi khu vực là việc lớn:

1. Sửa `bbox` trong `data/hoan-kiem/area.json`, rồi `pnpm --filter @smtf/network fetch-osm` (cần mạng) và `pnpm --filter @smtf/network build-network`.
2. Cảnh 3D có vùng riêng, ghi cứng trong `fetch-city-osm.ts`. Sửa rồi chạy `fetch-city` và `build-city`. Tệp thô rất lớn nên không nằm trong kho.
3. Chỉnh lại những thứ gắn với Hồ Gươm: `rules.json`, `gating-region.json`, `mfd.json`, mã đoạn đường trong `scenes.ts`, và các mô hình đền, cầu trong `apps/web/src/city3d`.
4. Nhiều test ghim số liệu Hồ Gươm và sẽ đỏ; xem từng cái, đừng sửa số cho qua.

## Trước khi gộp mã

- `pnpm check` phải đạt. Đóng các chương trình nặng trước khi chạy, vì có bài đo tốc độ.
- Đổi cách xe chạy thì mã băm chuẩn trong `sim.test.ts` đổi theo. Chỉ cập nhật khi đổi có chủ ý, và ghi lý do vào `docs/decisions.md`.
- Đổi lệnh hoặc sự kiện thì sửa cả `sim-protocol.ts`, `sim-protocol-parse.ts` và bản thiết kế.
- `packages/sim` không được dùng DOM, React hay gọi mạng. Mỗi tệp mã dưới 300 dòng.

## Hay gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `Unknown file extension ".ts"` | Node cũ; cần bản 24 trở lên |
| Kiểm thử trình duyệt báo thiếu Chromium | `pnpm --filter @smtf/web exec playwright install chromium` |
| Cổng 4173 đang bận | Tắt bản `preview` đang mở rồi chạy lại |
| Kiểm thử trình duyệt chạy theo mã cũ | Chạy `pnpm build` trước `pnpm test:e2e` |
| Bài "M7 3D hiệu năng" đỏ trên GitHub Actions | Máy không có card đồ hoạ; xem phần giới hạn trong README |
| Test hết giờ 5 giây | Máy đang bận; chạy riêng tệp đó để kiểm lại |
