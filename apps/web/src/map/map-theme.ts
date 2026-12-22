// Bảng màu bản đồ 2D (nền tối xanh than đồng bộ giao diện kính mờ).
// Giữ đồng bộ với các biến --map-* trong theme.css (có test kiểm).
export const MAP_THEME = {
  background: '#0c242a',
  waterFill: '#12424c',
  waterOutline: '#2f8792',
  parkFill: '#1c3a2b',
  parkOutline: '#3f6e4f',
  roadPrimary: '#c96d5d',
  roadSecondary: '#c69155',
  roadTertiary: '#b4a868',
  roadDefault: '#8fa3a3',
  bridgeCasing: '#07191d',
  bridgeFoot: '#de7d70',
  bridgeOther: '#a9b9b8',
  pedestrian: '#b59cf5',
  signalDot: '#38c172',
  signalDotStroke: '#eef6f3',
} as const;
