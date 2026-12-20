import { ALL_RED_S, YELLOW_S } from '../engine/params.ts';

// Hằng số điều khiển đèn thông minh (spec mục 5.2). Đặt riêng để không đụng params.ts của lõi xe.
export const ACTUATED_MIN_GREEN_S = 7;    // xanh tối thiểu của đèn cảm ứng (cùng mức xanh tối thiểu Webster)
export const ACTUATED_GAP_S = 3;          // khe hụt: không có xe đến trong 3 s thì kết thúc xanh
export const ACTUATED_MAX_GREEN_S = 60;   // trần kéo dài pha xanh của đèn cảm ứng
export const MAX_PRESSURE_MIN_GREEN_S = 7; // xanh tối thiểu của max-pressure
export const MAX_WAIT_S = 90;             // không hướng nào chờ quá 90 s (chống bỏ đói)
export const PRESSURE_SMOOTHING = 0.1;    // làm mượt mũ áp lực mỗi bước dt = 0,5 s (hằng số thời gian ~5 s) để tránh rung pha
export const TRANSITION_S = YELLOW_S + ALL_RED_S; // thời gian chuyển pha vàng + đỏ toàn phần
export const DETECT_M = 40;               // vùng phát hiện xe trước vạch dừng của đèn cảm ứng
