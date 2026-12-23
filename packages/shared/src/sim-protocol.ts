import type { VehicleClass } from './pcu.ts';

// Hợp đồng giữa UI và sim.worker (spec mục 3.3). Đổi tệp này phải sửa cả spec.

/** Mã loại xe trong ảnh chụp = chỉ số trong mảng này. */
export const VEHICLE_CLASSES: readonly VehicleClass[] = Object.freeze(['motorbike', 'car', 'bus']);
/** Mỗi xe trong ảnh chụp chiếm 6 số Float32: id, x (m), y (m), hướng (rad, 0 = Đông, ngược chiều kim đồng hồ), mã loại xe, tốc độ (m/s). */
export const SNAPSHOT_STRIDE = 6;
export const SNAPSHOT_HZ = 10;

export type SimSpeed = 1 | 5 | 10;
export type SignalMode = 'fixed' | 'actuated' | 'max-pressure';

export type SimCommand =
  | { type: 'setScenario'; scenarioId: string; seed: number }
  | { type: 'setSignalMode'; mode: SignalMode }
  | { type: 'setPhase'; node: string; phaseId: string; durationS: number }
  | { type: 'closeEdge'; edgeId: string }
  | { type: 'openEdge'; edgeId: string }
  | { type: 'spawnEmergency'; fromNode: string; toNode: string }
  | { type: 'setGuidanceShare'; share: number }
  | { type: 'setAntiHerding'; enabled: boolean }
  | { type: 'setGating'; enabled: boolean }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'step'; count: number }
  | { type: 'setSpeed'; speed: SimSpeed };

export type SimCommandType = SimCommand['type'];

/** Đủ 13 lệnh của spec mục 3.3, đúng thứ tự spec. */
export const SIM_COMMAND_TYPES: readonly SimCommandType[] = Object.freeze([
  'setScenario', 'setSignalMode', 'setPhase', 'closeEdge', 'openEdge', 'spawnEmergency',
  'setGuidanceShare', 'setAntiHerding', 'setGating', 'play', 'pause', 'step', 'setSpeed',
]);

export interface CommandEnvelope { reqId: number; cmd: SimCommand }

export type SimErrorCode =
  | 'BAD_MESSAGE'      // thông điệp không đúng dạng { reqId, cmd } hoặc lệnh lạ
  | 'BAD_ARGUMENT'     // đúng lệnh nhưng tham số sai
  | 'UNKNOWN_SCENARIO' // không có kịch bản này
  | 'NO_SCENARIO'      // chưa nạp kịch bản
  | 'NOT_IMPLEMENTED'  // lệnh có trong hợp đồng nhưng thuộc mốc sau
  | 'NOT_PAUSED'       // M5: step khi đang chạy (phải pause trước)
  | 'INTERNAL';        // lỗi trong sim; luôn kèm thông báo

export interface ScenarioSummary { id: string; name: string }

export interface ScenarioInfo {
  id: string;
  name: string;
  seed: number;
  vehiclesPerHour: number;
  signalControllers: number;
  origin: [number, number]; // gốc khung toạ độ cục bộ của ảnh chụp [lon, lat]
}

/** KPI cho benchmark và chế độ So sánh (spec mục 5.6, 6). Thêm ở M4; host từ M4 luôn gửi kèm. */
export interface SimKpi {
  avgWaitS: number | null;     // thời gian chờ trung bình mọi xe đã vào mạng (đã đến + còn đang chạy), giây
  maxQueue: number;            // số xe đang chờ lớn nhất tại một thời điểm
  throughputPcuPerMin: number; // PCU/phút ra khỏi khu
  avoidedJams: number;         // số xe né kẹt; chưa có M3 nên luôn 0
  pendingVehicles?: number;    // M4: số xe đang chờ vào mạng tại cửa vào lúc đo (KPI phụ, không phải tiêu chí)
}

export interface SimStats {
  simTimeS: number;
  steps: number;
  active: number;          // xe đang trên mạng
  pending: number;         // xe đã sinh, đang chờ vào cửa
  spawned: number;
  arrived: number;
  avgTripS: number | null;
  capacityX: number | null; // bội số thời gian thật tối đa đo được (thời gian sim / thời gian tính)
  achievedX: number | null; // bội số thời gian thật đang chạy thực tế
  speed: SimSpeed;
  running: boolean;
  hash: string;             // FNV-1a trạng thái, để kiểm xác định
  kpi?: SimKpi;             // M4: KPI mới nhất
}

/** Trạng thái một nhóm pha để hiển thị vòng pha và áp lực (M4). `state` theo LIGHT_* của sim: 0 đỏ, 1 vàng, 2 xanh. */
export interface SignalGroupView {
  phaseIds: string[];
  state: number;
  pressure: number; // đã làm mượt như bộ chọn pha dùng: Σ (hàng chờ PCU cạnh vào − PCU cạnh ra) theo chuyển động của nhóm
  waitS: number;    // thời gian nhóm đang có xe chờ mà chưa được xanh
}

export interface SignalControllerView {
  id: string;
  nodes: string[];
  groups: SignalGroupView[];
  cycleS: number;
  offsetS: number;
  greensS: number[];
  activeGroup: number;
  manualRemainingS: number | null; // còn bao lâu điều khiển tay hết hạn; null nếu không có
}

export interface SignalWaveView {
  targetSpeedMs: number;
  controllers: Array<{ controllerId: string; distanceM: number; axisGroup: number; offsetS: number }>;
}

/** Ảnh chụp trạng thái đèn cả mạng cho UI (vòng pha, áp lực khi hover, biểu đồ làn sóng xanh). */
export interface SignalView {
  mode: SignalMode;
  controllers: SignalControllerView[];
  wave: SignalWaveView;
}

/** Một đường ứng viên trong lớp hiển thị M3 (spec 5.1): chi phí dự báo và xác suất logit. */
export interface RouteCandidateView {
  edgeIds: string[];
  costS: number;
  probability: number;
  picked: boolean;
}

/** Quyết định đổi đường đại diện để vẽ "A* đã duyệt", 3 đường ứng viên, đường cũ/mới. */
export interface RoutingDecisionView {
  vehicleId: number;
  oldEdgeIds: string[];
  newEdgeIds: string[];
  candidates: RouteCandidateView[];
  expandedEdgeIds: string[]; // các cạnh A* đã đóng, theo thứ tự duyệt
  costOldS: number;
  costNewS: number;
  gain: number;
  reason: string;            // nhật ký "vì sao" bằng số (spec 5.6)
}

/** Báo cáo định tuyến gửi web mỗi chu kỳ 30 s mô phỏng (M3). */
export interface RoutingReport {
  simTimeS: number;
  avoided: number;           // bộ đếm "xe đã né kẹt" (cộng dồn)
  noRoute: number;           // số lượt xe không tìm được đường tới đích (cộng dồn; xe dừng trước cạnh đóng)
  guidedActive: number;      // số xe có app đang chạy
  guidanceShare: number;
  antiHerding: boolean;
  cycle: number;
  decisionsThisCycle: number;
  decision: RoutingDecisionView | null;
}

export type SimEvent =
  | { type: 'ack'; reqId: number; cmd: SimCommandType }
  | { type: 'error'; reqId: number | null; cmd: SimCommandType | null; code: SimErrorCode; message: string }
  | { type: 'ready'; scenarios: ScenarioSummary[] }
  | { type: 'scenarioLoaded'; info: ScenarioInfo }
  | { type: 'snapshot'; simTimeS: number; count: number; buf: Float32Array; path: Float32Array } // path: mỗi xe [chỉ số cạnh, mét dọc cạnh, cạnh kế tiếp hoặc −1]
  | { type: 'stats'; stats: SimStats }
  | { type: 'routing'; report: RoutingReport }
  | { type: 'signals'; view: SignalView } // M4: trạng thái đèn, gửi kèm mỗi lần gửi stats
  | { type: 'violations'; items: ViolationRecord[] } // M5: bản ghi vi phạm mới
  | { type: 'explain'; decisions: DecisionRecord[]; nextSeq: number; dropped: number; suppressed: number } // M5: quyết định mới
  | { type: 'mfd'; view: MfdView | null } // M5: MFD vùng + trạng thái gating (null nếu không cấu hình)
  | { type: 'emergency'; view: EmergencyView }; // M5: xe cứu thương gần nhất/các yêu cầu ưu tiên

// M5: MFD vùng và gating (spec mục 5.3).
export interface MfdHistoryPoint { t: number; k: number; q: number }
export interface MfdView {
  k: number; q: number; kc: number; active: boolean; enabled: boolean;
  u: number; uMin: number; uMax: number; areaKm: number; method: string;
  gatewayNodeIds: string[]; greenByNode: Record<string, number> | null;
  meterNodeIds: string[]; meterGreenS: Record<string, number> | null; meterOpen: Record<string, boolean> | null; // M8: đèn điều tiết lối không đèn
  history: MfdHistoryPoint[];
}

// M5: xe cứu thương (spec mục 5.4).
export interface EmergencyRecord {
  vehicleId: number; fromNode: string; toNode: string;
  spawnTimeS: number; placedTimeS: number | null;
  arrivalS: number | null; travelS: number | null;
  estNoPriorityS: number; estPriorityS: number;
  stoppedAtRed: boolean;
}
export interface EmergencyPreemption { controllerId: string; nodeId: string; vehicleId: number; etaS: number; tauS: number }
export interface EmergencyView {
  priorityEnabled: boolean; activeIds: number[]; preemptions: EmergencyPreemption[];
  latest: EmergencyRecord | null; records: EmergencyRecord[];
}

// M5: bản ghi vi phạm (spec mục 5.5). vehicleId phục vụ test/kiểm chứng; biển số là biển giả.
export type ViolationKind = 'red_light' | 'wrong_way' | 'banned_left_turn';
export interface ViolationRecord {
  id: string; kind: ViolationKind; nodeId?: string; edgeId?: string; simTime: number;
  plate: string; vehicleClass: VehicleClass; vehicleId: number;
}

// M5: nhật ký quyết định "vì sao" (spec mục 5.6). Văn bản không lưu trong bộ đệm; dựng khi hiển thị từ factors.
export type DecisionKind = 'signal_phase' | 'signal_override' | 'reroute' | 'gating' | 'emergency';
export interface DecisionRecord {
  seq: number; simTime: number; kind: DecisionKind; nodeId?: string; edgeId?: string; vehicleId?: number;
  choice: string; factors: Record<string, number>; code: string;
}
