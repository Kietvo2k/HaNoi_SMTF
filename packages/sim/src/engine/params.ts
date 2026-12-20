import type { Turn } from '@smtf/shared';

// Bước thời gian cố định (spec mục 3.1). Thời gian sim = số bước × DT (0,5 là luỹ thừa của 2 nên đúng tuyệt đối).
export const DT = 0.5;

// Mã loại xe: khớp VEHICLE_CLASSES của @smtf/shared (xe máy, ô tô, buýt).
export const CLS_MOTORBIKE = 0;
export const CLS_CAR = 1;
export const CLS_BUS = 2;

export interface ClassParams {
  lengthM: number;     // chiều dài thân xe
  s0: number;          // khoảng cách tối thiểu khi đứng yên (IDM)
  headwayS: number;    // khoảng thời gian an toàn T (IDM)
  accel: number;       // gia tốc tối đa a (m/s²)
  decel: number;       // giảm tốc thoải mái b (m/s²)
  speedFactor: number; // vận tốc mong muốn = tốc độ cạnh × hệ số này × hệ số riêng từng xe
  fullWidth: boolean;  // chiếm cả bề rộng làn; xe máy chỉ chiếm nửa làn (2 xe máy đi song song)
}

// Thứ tự theo mã loại xe. Tham số là giả định ban đầu, hiệu chỉnh sau bằng benchmark (xem mục Giả định).
export const CLASS_PARAMS: readonly ClassParams[] = Object.freeze([
  Object.freeze({ lengthM: 1.9, s0: 0.8, headwayS: 0.9, accel: 1.6, decel: 2.5, speedFactor: 0.9, fullWidth: false }),
  Object.freeze({ lengthM: 4.5, s0: 2, headwayS: 1.4, accel: 1.2, decel: 2, speedFactor: 1, fullWidth: true }),
  Object.freeze({ lengthM: 12, s0: 2.5, headwayS: 1.8, accel: 0.8, decel: 1.5, speedFactor: 0.85, fullWidth: true }),
]);

export const MAX_DECEL = 9;          // chặn dưới gia tốc IDM (phanh gấp)
export const STOP_EPS_M = 0.05;      // xe dừng trước vạch cuối cạnh một đoạn này
export const MIN_GAP_M = 0.1;        // khe vật lý tối thiểu sau khi kẹp vị trí

// Đèn: trạng thái của từng chuyển động.
export const LIGHT_RED = 0;
export const LIGHT_YELLOW = 1;
export const LIGHT_GREEN = 2;
export const LIGHT_CLOSED = 3; // chặn vào cạnh đóng (chỉ trong bước, không phải đèn đỏ thật; xe liều cũng không vượt)
export const YELLOW_S = 3;
export const ALL_RED_S = 1;          // vàng + đỏ toàn phần = 4 s = thời gian mất mát mỗi pha của Webster
export const SAT_FLOW_PCU_PER_LANE_H = 1800;

// Xe máy chen ngang: đổi nửa làn/làn khi khoảng trống phía trước lớn hơn ít nhất MIN_GAIN.
export const KHE_CHEN_MIN_GAIN_M = 2;
export const KHE_CHEN_COOLDOWN_S = 2;
export const KHE_CHEN_LOOK_M = 15;   // phía trước trống hơn mức này thì không cần chen

export const LANE_WIDTH_M = 3.2;

// Phạt rẽ khi tìm đường tĩnh, cùng giá trị đề xuất của M3 (ref-m3-routing mục 0).
export const TURN_PENALTY_S: Readonly<Record<Turn, number>> = Object.freeze({ straight: 0, right: 2, left: 5, uturn: 30 });
