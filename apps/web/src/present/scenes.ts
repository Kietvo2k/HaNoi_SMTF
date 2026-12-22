import type { NetworkData, SignalMode, SimCommand } from '@smtf/shared';
import { defaultEmergencyPair } from '../sim/emergency-pair.ts';

// 6 cảnh thuyết trình (spec mục 6): thứ tự bình thường → cao điểm → tai nạn chặn đường → né kẹt → gating → cứu thương.
// Mỗi cảnh cấu hình sim tất định chỉ bằng các lệnh Worker sẵn có.
export type FocusTab = 'kpi' | 'mfd' | 'explain' | 'violations' | 'layers';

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
  focusTab: FocusTab;
  layers: SceneLayers;
  advanceSteps?: number; // số bước chạy nhanh khi đang tạm dừng trước khi phát (cảnh cần thời điểm muộn)
}

const ADVANCE_CHUNK = 50;
const EDGE_TRANG_TIEN = '9965723:0:f';

export const SCENES: readonly SceneDef[] = Object.freeze([
  {
    id: 'binh-thuong', title: 'Bình thường',
    caption: 'Buổi trưa ngày thường: dòng xe đều quanh Hồ Gươm, đèn cố định Webster chạy ổn định.',
    scenarioId: 'trua', seed: 1, signalMode: 'fixed', closedEdgeIds: [], gating: false,
    guidanceShare: 0.3, antiHerding: true, emergency: false, focusTab: 'kpi', layers: {},
  },
  {
    id: 'cao-diem', title: 'Cao điểm',
    caption: 'Sáng cao điểm: lưu lượng tăng mạnh, xe xếp hàng dài ở các cửa ngõ vào khu trung tâm.',
    scenarioId: 'sang-cao-diem', seed: 7, signalMode: 'fixed', closedEdgeIds: [], gating: false,
    guidanceShare: 0.3, antiHerding: true, emergency: false, focusTab: 'kpi', layers: {},
  },
  {
    id: 'tai-nan', title: 'Tai nạn chặn đường',
    caption: 'Một đoạn Phố Tràng Tiền bị chặn do tai nạn, xe buộc phải vòng sang đường khác.',
    scenarioId: 'sang-cao-diem', seed: 7, signalMode: 'fixed', closedEdgeIds: [EDGE_TRANG_TIEN], gating: false,
    guidanceShare: 0.3, antiHerding: true, emergency: false, focusTab: 'layers', layers: {},
  },
  {
    id: 'ne-ket', title: 'Né kẹt',
    caption: 'Bật dẫn đường cho 60% xe và chống bầy đàn: xe có app đổi tuyến, bộ đếm xe né kẹt tăng.',
    scenarioId: 'sang-cao-diem', seed: 7, signalMode: 'fixed', closedEdgeIds: [EDGE_TRANG_TIEN], gating: false,
    guidanceShare: 0.6, antiHerding: true, emergency: false, focusTab: 'explain', layers: { astar: true, candidates: true },
  },
  {
    id: 'gating', title: 'Gating vùng',
    caption: 'Cao điểm tải tăng dần: khi trung tâm bắt đầu đông, điều phối rút ngắn đèn xanh ở 15 lối vào để trung tâm bớt kẹt; đổi lại xe phải chờ lâu hơn ở vòng ngoài.',
    scenarioId: 'cao-diem-tang-dan', seed: 7, signalMode: 'max-pressure', closedEdgeIds: [], gating: true,
    guidanceShare: 0.3, antiHerding: true, emergency: false, focusTab: 'mfd', layers: { gating: true },
    // Tua sẵn 1.800 s (3.600 bước) khi tạm dừng: đến lúc đó tải tăng dần đã kích hoạt PI thật (seed 7).
    advanceSteps: 3600,
  },
  {
    id: 'cuu-thuong', title: 'Cứu thương',
    caption: 'Xe cứu thương băng qua khu: đèn trên tuyến chuyển xanh trước và thời gian đến ngắn hơn khi không ưu tiên.',
    scenarioId: 'sang-cao-diem', seed: 7, signalMode: 'max-pressure', closedEdgeIds: [], gating: true,
    guidanceShare: 0.3, antiHerding: true, emergency: true, focusTab: 'kpi', layers: {},
  },
]);

/** Chuỗi lệnh Worker tất định để dựng một cảnh rồi chạy 10×. */
export function sceneCommands(scene: SceneDef, network: NetworkData): SimCommand[] {
  const cmds: SimCommand[] = [
    { type: 'pause' },
    { type: 'setScenario', scenarioId: scene.scenarioId, seed: scene.seed },
    { type: 'setGuidanceShare', share: scene.guidanceShare },
    { type: 'setAntiHerding', enabled: scene.antiHerding },
    { type: 'setSignalMode', mode: scene.signalMode },
    { type: 'setGating', enabled: scene.gating },
  ];
  for (const edgeId of scene.closedEdgeIds) cmds.push({ type: 'closeEdge', edgeId });
  if (scene.advanceSteps && scene.advanceSteps > 0) {
    // Chia nhỏ lệnh: client bỏ cuộc sau 5 s/lệnh; lúc đông xe 200 bước mất ~1,2 s trên máy rảnh, máy bận dễ quá hạn.
    let left = scene.advanceSteps;
    while (left > 0) {
      const count = Math.min(ADVANCE_CHUNK, left);
      cmds.push({ type: 'step', count });
      left -= count;
    }
  }
  if (scene.emergency) {
    const [fromNode, toNode] = defaultEmergencyPair(network);
    cmds.push({ type: 'spawnEmergency', fromNode, toNode });
  }
  cmds.push({ type: 'setSpeed', speed: 10 }, { type: 'play' });
  return cmds;
}
