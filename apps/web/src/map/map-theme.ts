// Bảng màu bản đồ 2D: nền sáng trung tính để màu chỉ còn dành cho thứ có nghĩa (đèn, mức kẹt, chỗ đang chọn).
// Giữ đồng bộ với các biến --map-* trong theme.css (có test kiểm).
export const MAP_THEME = {
  background: '#e4e8e7',
  waterFill: '#b5ccd8',
  waterOutline: '#93b1c0',
  waterLabel: '#2f5569',
  parkFill: '#c5d3c0',
  parkOutline: '#a3b69d',
  roadCasing: '#c3cbcb',
  roadMain: '#ffffff',
  roadMinor: '#f7f9f8',
  bridgeCasing: '#8d9899',
  bridgeFoot: '#b3473a',
  bridgeOther: '#ffffff',
  pedestrian: '#5a6b2f',
  signalDot: '#4d5a60',
  signalDotStroke: '#ffffff',
  label: '#2b363b',
  labelHalo: '#ffffff',
} as const;
