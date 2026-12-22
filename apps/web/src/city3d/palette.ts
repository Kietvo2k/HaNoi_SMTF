// Bảng màu mặt đất/đường dùng chung (thuần số, có test): vỉa hè đá lát xám ấm, bó vỉa sáng hơn,
// đất/sân trong khối nhà màu be nhạt khác hẳn vỉa hè, mặt đường nhựa xám trung tính.
export const LAYER_COLORS = {
  green: '#6d8d49',
  sidewalk: '#c8c2b4',
  curb: '#ece6d8',
  asphalt: '#4b4b4d',
  marking: '#f0ede0',
  path: '#d4cab4',
  rail: '#5d5851',
  deck: '#a9a598',
  truss: '#6a4a3a',
  pier: '#a39d90',
  railing: '#8c9196',
  redwood: '#a42d19',
  ground: '#d8c49a',
} as const;

// Mặt nước: hồ Gươm xanh ngọc; sông Hồng phù sa đỏ nâu sáng (không đen sẫm), ánh nắng và trời phản chiếu trong shader.
export const WATER_COLORS = {
  lake: '#2e7a58',
  river: '#9a5f36',
} as const;
