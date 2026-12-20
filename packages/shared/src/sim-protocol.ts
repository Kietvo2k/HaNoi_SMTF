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
  | { type: 'snapshot'; simTimeS: number; count: number; buf: Float32Array }
  | { type: 'stats'; stats: SimStats }
  | { type: 'routing'; report: RoutingReport };
