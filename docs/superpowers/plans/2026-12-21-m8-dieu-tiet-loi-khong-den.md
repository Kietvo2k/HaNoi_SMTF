# M8 — Điều tiết lối vào không đèn ("meter") cho gating PI

Nhánh `gd1/m8-pi-metering`. Mục tiêu: xử lý khoản "Blocked" của M5 — gating PI chỉ điều tiết 3 cửa ngõ có
đèn nên không giữ được mật độ vùng 400 m quanh `k_c` (kịch bản `cao-diem-tang-dan`, sai lệch 371%).

## 1. Chẩn đoán trước khi viết mã (bước 0)

Script `packages/sim/scripts/m8-inflow-diag.ts` (không sửa mã sim; so cạnh của từng xe giữa hai bước liên tiếp).
Kịch bản `cao-diem-tang-dan`, max-pressure, có gating (PI hiện hành, chưa có meter), seed 1–2, 3.600 s.

PCU đi vào vùng trong 600 s cuối (3.000–3.600 s):

| Seed | (a) 3 cửa ngõ có đèn | (b) lối vào không đèn | (c) sinh ngay trong vùng | (d) đường khác |
|---|---|---|---|---|
| 1 | 28,6 (21%) | 107,7 (79%) | 0 | 0 |
| 2 | 82,5 (52,4%) | 74,9 (47,6%) | 0 | 0 |

PCU vào vùng trong cửa sổ ngay sau khi gating bật (1.800–2.400 s; mật độ cuối cửa sổ ≈ 22):

| Seed | (a) cửa ngõ có đèn | (b) lối vào không đèn | (c) sinh trong vùng | khác |
|---|---|---|---|---|
| 1 | 161,6 (42,5%) | 217,7 (57,2%) | 0 | 1 |
| 2 | 138,9 (31,7%) | 298,5 (68,2%) | 0 | 0,3 |

Nghẽn ngược (trung bình 60 mẫu/600 s cuối, xe tốc độ < 0,5 m/s coi là đứng):
seed 1: PCU TB trong vùng 414,6 với 98,9% đứng; các cạnh lối ra (cạnh ngoài vùng bắt đầu từ nút vùng, 15,17
làn·km) 33,7 PCU, 97,6% đứng; seed 2: 422,6 PCU, 98,3% đứng; lối ra 38,3 PCU, 95,8% đứng. Cửa sổ 1.800–2.400 s:
vùng 83–91% đứng, lối ra 89–94% đứng.

Kết luận chẩn đoán: (1) đúng như giả thuyết, 48–79% PCU vào vùng đi qua lối không đèn (57–68% ngay sau khi
bật gating); không có xe sinh ngay trong vùng. (2) Nhưng ở 600 s cuối vùng đã tắc cứng (≈ 99% PCU đứng, lối ra
cũng đứng) và dòng vào chỉ ~140 PCU/600 s: ở đó dòng vào không còn là nguyên nhân duy nhất của mật độ cao —
xe trong vùng không thoát ra được. Meter chỉ chặn được phần dòng vào; kết quả đo (mục 5) sẽ cho biết
đủ hay không, và phải ghi trung thực nếu không đủ.

## 2. Thiết kế và hằng số CHỐT TRƯỚC (không đổi sau khi thấy kết quả đo)

- **Dữ liệu.** `gating-region.json` thêm `meters: [{ nodeId, inboundEdgeIds }]`, sinh bằng
  `packages/sim/scripts/m8-gen-meters.ts` (logic ở `m8-meter-data.ts`; `--check` kiểm khớp). Phương pháp: nút
  "trong vùng" = nút đầu/cuối của một cạnh vùng; meter = nút trong vùng không có đèn và không phải cửa ngõ,
  có cạnh vào (không thuộc vùng, nút đầu ngoài vùng, nút cuối = meter, có chuyển động vào cạnh vùng); sắp xếp
  theo id. Kết quả: 12 meter. Không sửa `network.json`, không sửa `validateNetwork`.
- **Mã.** `packages/sim/src/control/metering.ts` (`MeterSet`): mỗi meter là đèn 2 trạng thái (xanh/đỏ, không
  vàng) trên các chuyển động đi từ cạnh vào của meter sang cạnh trong vùng (chuyển động khác không bị chặn).
  Chỉ hoạt động khi gating `enabled` và `active`; ngược lại luôn xanh và `MeterSet` không đụng vào
  `moveState`, nên hash golden `sim.test.ts` và benchmark M4 (không có gating) giữ nguyên.
- **Phân bổ.** u của PI chia cho cả 3 cửa ngõ lẫn 12 meter theo λ đo được (`allocateInflow`; meter đếm λ qua
  `observeCross` như cửa ngõ). Meter đổi `u_i` sang thời lượng xanh bằng `inflowToGreen`:
  chu kỳ meter cố định **30 s**, `gMin` = **3 s**, `gCap` = **30 s** (xanh liên tục), `lanes` = tổng số làn các
  cạnh vào của meter, s = 0,5 PCU/s/làn, T_c = 60 s như cửa ngõ. Xanh ở đầu chu kỳ (t mod 30 < g), đỏ phần còn
  lại; lô xanh mới áp ở ranh giới chu kỳ 30 s kế (bật lần đầu thì áp ngay); tắt gating thì trả xanh ngay.
- **Hệ quả lên cấu hình PI (không phải đổi hằng số).** `uMin`, `uMax` vẫn tính theo công thức cũ nhưng cộng
  thêm phần của meter (tổng theo mọi nút điều tiết): `uMin += s·lanes·gMin·T_c/c`, `uMax += s·lanes·gCap·T_c/c`.
  `K_P`, `K_I` (0,5·A, 0,05·A), ngưỡng bật/tắt 0,7/0,6, `k_c` = 7,5, ngưỡng 10%, OD, F = 2, kịch bản: không đổi.
- **Xe liều và đỏ meter.** Đỏ meter là đèn thật (giả định thiết kế: lắp thêm đèn điều tiết): xe phải dừng trước
  vạch như đèn đỏ thường (`LIGHT_RED`), xe liều kiểu "vượt đỏ" vẫn có thể vượt. Vượt đỏ meter KHÔNG tính là vi phạm
  trong nhật ký vi phạm: bộ phát hiện vi phạm đọc trạng thái đèn trước khi phủ lớp meter, vì meter là giả định
  thiết kế thêm chứ không phải đèn có thật ở Hà Nội nên không có cơ sở "xe đi sai luật" để phạt; số liệu vi phạm M5
  vì vậy giữ nguyên ý nghĩa.
- **Nối vào sim.** `GatingController` giữ `MeterSet` và đưa hình học meter vào `config.gateways`; `sim.ts` phủ
  trạng thái đỏ lên bản sao `moveState` (cùng chỗ với chặn cạnh đóng) sau `monitor.beforeStep`.
  `MfdView` thêm `meterNodeIds`, `meterGreenS`, `meterOpen` (web vẽ điểm meter đỏ/xanh).
  `greenByNode` giữ nguyên chỉ chứa 3 cửa ngõ.
- **Cách đo.** Lệnh cũ: `node packages/sim/scripts/bench-m5.ts pi --scenario=cao-diem-tang-dan
  --seeds=1,2,3,4,5 --seconds=3600` (định nghĩa đo giữ nguyên; `region` đọc từ `gating-region.json` nên tự có
  meter). Đạt khi sai lệch TB có gating ≤ 10%. Không tinh chỉnh hằng số meter sau khi thấy số.
