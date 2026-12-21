import type { Turn } from './geo.ts';

export interface NetNode {
  id: string;          // `n${osmId}`
  osmId: number;
  lon: number;
  lat: number;
  signal: boolean;     // nút có đèn tín hiệu
  boundary: boolean;   // nằm ngoài bbox: cửa vào/ra của khu
}

export interface NetEdge {
  id: string;          // `${osmWayId}:${chỉ số đoạn}:${'f' | 'b'}`
  from: string;
  to: string;
  osmWayId: number;
  name: string;
  highway: string;
  lanes: number;       // số làn theo hướng của cạnh
  speedKmh: number;
  lengthM: number;
  coords: Array<[number, number]>; // theo hướng đi
}

export interface Movement {
  id: string;          // `${fromEdge}>${toEdge}`
  node: string;
  fromEdge: string;
  toEdge: string;
  turn: Turn;          // 'uturn' chỉ xuất hiện khi cạnh vào không còn lối nào khác
}

export interface Phase {
  id: string;          // `${node}:A` hoặc `${node}:B`
  node: string;
  movements: string[];
}

export interface NetworkData {
  version: 1;
  area: string;
  bbox: [number, number, number, number];
  nodes: NetNode[];
  edges: NetEdge[];
  movements: Movement[];
  phases: Phase[];
}

export interface BannedTurnRule {
  fromName: string;
  toName: string;
  turn: 'left' | 'straight' | 'right';
}

export interface Rules {
  area: string;
  pedestrianWeekend: string[]; // tên phố đóng cho xe tối thứ Sáu đến Chủ nhật
  bannedTurns: BannedTurnRule[];
  truckBanPeak: boolean;
}

export interface WaterFeature {
  type: 'Feature';
  properties: { kind: 'water'; name: string };
  geometry: { type: 'Polygon'; coordinates: Array<Array<[number, number]>> };
}

export interface Basemap {
  type: 'FeatureCollection';
  features: WaterFeature[];
}

export interface IslandLandmark {
  id: string;
  name: string;
  kind: 'island';
  towerName?: string;
  center: [number, number];
  ring: Array<[number, number]>;
}

export interface BridgeLandmark {
  id: string;
  name: string;
  kind: 'footbridge' | 'ramp';
  lanes: number;
  startZ: number;
  endZ: number;
  archHeightM?: number;
  coords: Array<[number, number]>;
}

export interface LandmarksData {
  version: 1;
  area: string;
  islands: IslandLandmark[];
  bridges: BridgeLandmark[];
}
