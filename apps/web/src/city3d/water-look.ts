import { TIMES, type TimeOfDay } from './lighting.ts';

// Vẻ ngoài mép nước và độ rực của nắng/trăng trên mặt nước (thuần số, có test).
export type WaterKind = 'lake' | 'river';

export interface BankStyle {
  /** Mức trộn màu cát phù sa ở mép (0 = không cát). */
  sand: number;
  /** Bề rộng vùng chuyển cát (m), theo trường khoảng cách tới bờ. */
  widthM: number;
  /** Bề rộng dải kè đá dựng bằng hình học (m); 0 = không có kè. */
  kerbWidthM: number;
  /** Mức tối đi của nước sát bờ (0–1), tạo bóng sẫm sát kè. */
  darken: number;
}

/** Sông Hồng: bãi cát phù sa chuyển dần. Hồ (Hồ Gươm…): kè đá xám hẹp, nước sẫm sát kè, không cát. */
export function bankStyle(kind: WaterKind): BankStyle {
  return kind === 'river'
    ? { sand: 0.82, widthM: 14, kerbWidthM: 0, darken: 0 }
    : { sand: 0, widthM: 4, kerbWidthM: 1.2, darken: 0.28 };
}

/** Hệ số nhân cho specular/nắng trên mặt nước: ngày 1, giờ vàng thấp hơn, đêm gần 0 (trăng chỉ còn một vệt rất mờ). */
const SUN_ON_WATER: Readonly<Record<TimeOfDay, number>> = { ngay: 1, 'gio-vang': 0.8, dem: 0.02 };

export const waterSunFactor = (t: TimeOfDay): number => SUN_ON_WATER[t];

/** Độ rực của tia lấp lánh trên nước = cường độ đèn trời của thời điểm × hệ số trên. */
export const waterSunGlow = (t: TimeOfDay): number => TIMES[t].sunIntensity * SUN_ON_WATER[t];

/** Hệ số nhân phản xạ môi trường (bầu trời, đĩa trăng) trên nước: đêm chỉ còn ánh phản chiếu mờ, không vệt trắng. */
const ENV_ON_WATER: Readonly<Record<TimeOfDay, number>> = { ngay: 1, 'gio-vang': 1, dem: 0.01 };

export const waterEnvFactor = (t: TimeOfDay): number => ENV_ON_WATER[t];
