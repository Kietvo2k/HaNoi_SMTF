export interface CameraPreset {
  id: string;
  label: string;
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  { id: 'overview', label: 'Toàn cảnh', center: [105.85225, 21.0290], zoom: 15.2, pitch: 58, bearing: 0 },
  { id: 'the-huc', label: 'Hồ Gươm – Cầu Thê Húc', center: [105.8527, 21.0306], zoom: 17.5, pitch: 60, bearing: -25 },
  { id: 'trang-tien', label: 'Tràng Tiền – Hàng Khay', center: [105.8532, 21.0259], zoom: 17.6, pitch: 58, bearing: 15 },
  { id: 'chuong-duong', label: 'Trần Quang Khải – Chương Dương', center: [105.8552, 21.0338], zoom: 16.9, pitch: 58, bearing: -15 },
];
