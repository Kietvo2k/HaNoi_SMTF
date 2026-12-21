// Ba chế độ ánh sáng: ngày, giờ vàng, đêm. Chỉ là bảng số; scene.ts áp vào đèn, sương, bầu trời, độ sáng cửa sổ/đèn.
export type TimeOfDay = 'ngay' | 'gio-vang' | 'dem';

export interface LightingPreset {
  label: string;
  /** Hướng tới mặt trời (hoặc mặt trăng ban đêm), toạ độ cảnh: x Đông, y lên, z = −Bắc. */
  sunDir: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambient: number;
  fog: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunGlow: string;
  exposure: number;
  /** 0 ngày … 1 đêm: cửa sổ sáng, đèn đường, đèn xe, bóng đèn tín hiệu rực hơn. */
  night: number;
  envIntensity: number;
  bloomLike: number;
}

export const TIMES: Record<TimeOfDay, LightingPreset> = {
  ngay: {
    label: 'Ngày', sunDir: [-0.3, 0.82, 0.48], sunColor: '#fff2dc', sunIntensity: 3.1, hemiSky: '#cfe3f8', hemiGround: '#8e8a7b',
    hemiIntensity: 0.85, ambient: 0.05, fog: '#d2dee8', skyTop: '#4b8bd4', skyMid: '#9ec3e8', skyHorizon: '#d2dee8', sunGlow: '#fff1cf',
    exposure: 1.0, night: 0, envIntensity: 0.5, bloomLike: 0,
  },
  'gio-vang': {
    label: 'Giờ vàng', sunDir: [-0.62, 0.36, 0.7], sunColor: '#ffc98a', sunIntensity: 3.4, hemiSky: '#a9c4e6', hemiGround: '#8a7455',
    hemiIntensity: 0.7, ambient: 0.05, fog: '#e9c59a', skyTop: '#3f78c4', skyMid: '#a3b9d2', skyHorizon: '#e9c59a', sunGlow: '#ffd9a0',
    exposure: 1.05, night: 0, envIntensity: 0.45, bloomLike: 0,
  },
  dem: {
    label: 'Đêm', sunDir: [0.35, 0.62, -0.5], sunColor: '#a9c0ff', sunIntensity: 0.9, hemiSky: '#3a4f8a', hemiGround: '#1c1f2c',
    hemiIntensity: 1.1, ambient: 0.12, fog: '#18243f', skyTop: '#050a1c', skyMid: '#0f1c3c', skyHorizon: '#18243f', sunGlow: '#b8c8ff',
    exposure: 1.3, night: 1, envIntensity: 0.3, bloomLike: 1,
  },
};

export const TIME_ORDER: readonly TimeOfDay[] = ['ngay', 'gio-vang', 'dem'];
export const DEFAULT_TIME: TimeOfDay = 'gio-vang';

export function parseTime(v: string | null | undefined): TimeOfDay {
  return v === 'ngay' || v === 'dem' || v === 'gio-vang' ? v : DEFAULT_TIME;
}
