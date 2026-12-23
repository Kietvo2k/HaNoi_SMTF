import type { NetworkData, SignalMode, SimCommand, SimSpeed } from '@smtf/shared';
import { defaultEmergencyPair } from '../sim/emergency-pair.ts';

// Tình huống giả định: mỗi cảnh cấu hình sim tất định chỉ bằng các lệnh Worker sẵn có, tua sẵn tới lúc có chuyện để xem.
export interface SceneLayers {
  gating?: boolean;
  astar?: boolean;
  candidates?: boolean;
}

export interface SceneDef {
  id: string;
  title: string;
  caption: string;
  scenarioId: string;
  seed: number;
  signalMode: SignalMode;
  closedEdgeIds: readonly string[];
  gating: boolean;
  guidanceShare: number;
  antiHerding: boolean;
  emergency: boolean;
  layers: SceneLayers;
  advanceSteps: number; // số bước chạy nhanh khi đang tạm dừng trước khi phát
}

const ADVANCE_CHUNK = 50;
const EDGE_TRANG_TIEN = '9965723:0:f';

export const SCENES: readonly SceneDef[] = Object.freeze([
  {
    id: 'tai-nan', title: 'Tai nạn chặn phố Tràng Tiền',
    caption: 'Một đoạn phố bị chặn giữa giờ cao điểm. Xem xe dồn về đâu.',
    scenarioId: 'sang-cao-diem', seed: 7, signalMode: 'max-pressure', closedEdgeIds: [EDGE_TRANG_TIEN], gating: false,
    guidanceShare: 0.3, antiHerding: true, emergency: false, layers: {}, advanceSteps: 360,
  },
  {
    id: 'ne-ket', title: 'Tai nạn, AI chỉ đường vòng',
    caption: 'Cùng chỗ chặn đó, nhưng 60% xe được AI dẫn sang đường khác.',
    scenarioId: 'sang-cao-diem', seed: 7, signalMode: 'max-pressure', closedEdgeIds: [EDGE_TRANG_TIEN], gating: false,
    guidanceShare: 0.6, antiHerding: true, emergency: false, layers: { astar: true, candidates: true }, advanceSteps: 360,
  },
  {
    id: 'gating', title: 'Quá đông, AI giữ xe ở cửa ngõ',
    caption: 'Đèn xanh ở 15 lối vào ngắn lại để trung tâm bớt kẹt. Đổi lại, xe ở vòng ngoài chờ lâu hơn.',
    scenarioId: 'cao-diem-tang-dan', seed: 3, signalMode: 'max-pressure', closedEdgeIds: [], gating: true,
    guidanceShare: 0.3, antiHerding: true, emergency: false, layers: { gating: true },
    // Seed 3 là lượt đông sớm nhất trong 12 seed đã dò: AI bắt đầu giữ xe quanh bước 2.400, nên phải tua ít nhất.
    advanceSteps: 2450,
  },
  {
    id: 'cuu-thuong', title: 'Xe cứu thương chạy qua',
    caption: 'Đèn trên tuyến chuyển xanh trước khi xe tới. Bản đồ bám theo xe.',
    scenarioId: 'sang-cao-diem', seed: 7, signalMode: 'max-pressure', closedEdgeIds: [], gating: true,
    guidanceShare: 0.3, antiHerding: true, emergency: true, layers: {}, advanceSteps: 120,
  },
]);

/** Chuỗi lệnh Worker tất định để dựng một cảnh rồi chạy ở tốc độ đã cho. */
export function sceneCommands(scene: SceneDef, network: NetworkData, speed: SimSpeed): SimCommand[] {
  const cmds: SimCommand[] = [
    { type: 'pause' },
    { type: 'setScenario', scenarioId: scene.scenarioId, seed: scene.seed },
    { type: 'setGuidanceShare', share: scene.guidanceShare },
    { type: 'setAntiHerding', enabled: scene.antiHerding },
    { type: 'setSignalMode', mode: scene.signalMode },
    { type: 'setGating', enabled: scene.gating },
  ];
  for (const edgeId of scene.closedEdgeIds) cmds.push({ type: 'closeEdge', edgeId });
  // Chia nhỏ lệnh: client bỏ cuộc sau 5 s/lệnh; lúc đông xe 200 bước mất ~1,2 s trên máy rảnh, máy bận dễ quá hạn.
  for (let left = scene.advanceSteps; left > 0; left -= ADVANCE_CHUNK) cmds.push({ type: 'step', count: Math.min(ADVANCE_CHUNK, left) });
  if (scene.emergency) {
    const [fromNode, toNode] = defaultEmergencyPair(network);
    cmds.push({ type: 'spawnEmergency', fromNode, toNode });
  }
  cmds.push({ type: 'setSpeed', speed }, { type: 'play' });
  return cmds;
}
