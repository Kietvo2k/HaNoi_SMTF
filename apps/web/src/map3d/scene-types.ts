import type { SignalView } from '@smtf/shared';

/** Trạng thái sống của UI mà lớp 3D đọc lại mỗi khung (không cần dựng lại lớp khi đổi lớp hiển thị). */
export interface Live3DState {
  showVehicles: boolean;
  showHeat: boolean;
  signals: SignalView | null;
}
