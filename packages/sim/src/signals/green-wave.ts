import { bearingDeg, haversineM, type NetworkData } from '@smtf/shared';
import { axisDiff, axisOf, type SignalController } from './cluster.ts';
import type { FixedPlan } from './fixed-plan.ts';

// Làn sóng xanh (spec mục 5.2): chọn các bộ điều khiển đèn nằm trên trục Đinh Tiên Hoàng – Tràng Tiền,
// xếp theo thứ tự dọc trục và đặt độ lệch pha (offset) sao cho đoàn xe chạy với vận tốc mục tiêu
// tới mỗi nút đúng lúc nhóm pha dọc trục bắt đầu xanh. Áp dụng cho chế độ cố định và cảm ứng.
export const GREEN_WAVE_STREETS: readonly string[] = Object.freeze(['Phố Đinh Tiên Hoàng', 'Phố Tràng Tiền']);
export const GREEN_WAVE_TARGET_KMH = 30;

export interface GreenWaveEntry {
  controllerId: string;
  distanceM: number; // quãng đường dọc trục tính từ bộ điều khiển đầu
  axisGroup: number; // nhóm pha phục vụ hướng dọc trục
  offsetS: number;   // offset đưa vào FixedPlan (đơn vị giây, trong [0, cycleS))
}

export interface GreenWaveAxis {
  targetSpeedMs: number;
  controllers: GreenWaveEntry[];
}

const arrivalBearingOf = (net: NetworkData, edgeId: string): number => {
  const e = net.edges.find((x) => x.id === edgeId);
  if (!e) throw new Error(`Làn sóng xanh: không có cạnh ${edgeId}`);
  return bearingDeg(e.coords[e.coords.length - 2]!, e.coords[e.coords.length - 1]!);
};

// Trục hướng vào (0–180°) của một nhóm pha.
function groupAxis(net: NetworkData, ctrl: SignalController, group: number): number {
  const phaseById = new Map(net.phases.map((p) => [p.id, p]));
  const moveById = new Map(net.movements.map((m) => [m.id, m]));
  const bearings: number[] = [];
  for (const pid of ctrl.groups[group]!) {
    const phase = phaseById.get(pid);
    if (!phase) throw new Error(`Làn sóng xanh: bộ điều khiển ${ctrl.id} nhắc pha không có ${pid}`);
    for (const mid of phase.movements) {
      const m = moveById.get(mid);
      if (!m) throw new Error(`Làn sóng xanh: pha ${pid} nhắc chuyển động không có ${mid}`);
      bearings.push(arrivalBearingOf(net, m.fromEdge));
    }
  }
  return bearings.length > 0 ? axisOf(bearings) : 0;
}

function centerOf(net: NetworkData, ctrl: SignalController): [number, number] {
  const byId = new Map(net.nodes.map((n) => [n.id, n]));
  let lon = 0;
  let lat = 0;
  for (const id of ctrl.nodes) {
    const n = byId.get(id);
    if (!n) throw new Error(`Làn sóng xanh: bộ điều khiển ${ctrl.id} nhắc nút không có ${id}`);
    lon += n.lon;
    lat += n.lat;
  }
  return [lon / ctrl.nodes.length, lat / ctrl.nodes.length];
}

const norm = (s: string): string => s.normalize('NFC');
const mod = (x: number, m: number): number => ((x % m) + m) % m;

function touchesStreet(net: NetworkData, ctrl: SignalController, streets: ReadonlySet<string>): boolean {
  const nodes = new Set(ctrl.nodes);
  return net.edges.some((e) => streets.has(norm(e.name)) && (nodes.has(e.from) || nodes.has(e.to)));
}

// Thứ tự dọc trục: bắt đầu ở bộ điều khiển gắn nhiều nhất với phố đầu danh sách (Đinh Tiên Hoàng),
// rồi lần lượt chọn bộ điều khiển chưa thăm gần nhất.
function orderAlongAxis(net: NetworkData, picked: SignalController[]): { ctrl: SignalController; pos: [number, number] }[] {
  if (picked.length === 0) return [];
  const centers = picked.map((c) => ({ ctrl: c, pos: centerOf(net, c) }));
  const startStreet = norm(GREEN_WAVE_STREETS[0]!);
  const score = (ctrl: SignalController): number => {
    const nodes = new Set(ctrl.nodes);
    return net.edges.filter((e) => norm(e.name) === startStreet && (nodes.has(e.from) || nodes.has(e.to))).length;
  };
  const remaining = [...centers];
  let startIdx = 0;
  remaining.forEach((x, i) => {
    if (score(x.ctrl) > score(remaining[startIdx]!.ctrl)) startIdx = i;
  });
  const ordered = [remaining.splice(startIdx, 1)[0]!];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1]!.pos;
    let best = 0;
    remaining.forEach((x, i) => {
      if (haversineM(last, x.pos) < haversineM(last, remaining[best]!.pos)) best = i;
    });
    ordered.push(remaining.splice(best, 1)[0]!);
  }
  return ordered;
}

/** Tính trục làn sóng xanh và offset cho từng bộ điều khiển; không sửa `plans`. */
export function computeGreenWave(
  net: NetworkData, controllers: readonly SignalController[], plans: readonly FixedPlan[], targetKmh = GREEN_WAVE_TARGET_KMH,
): GreenWaveAxis {
  if (!(targetKmh > 0)) throw new Error(`Làn sóng xanh: vận tốc mục tiêu phải > 0, nhận ${targetKmh}`);
  const targetSpeedMs = targetKmh / 3.6;
  const streets = new Set(GREEN_WAVE_STREETS.map(norm));
  const picked = controllers.filter((c) => touchesStreet(net, c, streets));
  const ordered = orderAlongAxis(net, picked);
  if (ordered.length === 0) return { targetSpeedMs, controllers: [] };

  let distanceM = 0;
  const entries: GreenWaveEntry[] = ordered.map((x, i) => {
    if (i > 0) distanceM += haversineM(ordered[i - 1]!.pos, x.pos);
    const ci = controllers.findIndex((c) => c.id === x.ctrl.id);
    const plan = plans[ci];
    if (!plan) throw new Error(`Làn sóng xanh: thiếu kế hoạch cho bộ điều khiển ${x.ctrl.id}`);
    const bearing = ordered.length < 2
      ? 0
      : i + 1 < ordered.length ? bearingDeg(x.pos, ordered[i + 1]!.pos) : bearingDeg(ordered[i - 1]!.pos, x.pos);
    const heading = axisOf([bearing]);
    let axisGroup = 0;
    if (x.ctrl.groups.length > 1 && ordered.length > 1) {
      let best = Infinity;
      x.ctrl.groups.forEach((_, g) => {
        const d = axisDiff(groupAxis(net, x.ctrl, g), heading);
        if (d < best) {
          best = d;
          axisGroup = g;
        }
      });
    }
    let startLocal = 0;
    for (let g = 0; g < axisGroup; g++) startLocal += plan.greensS[g]! + plan.yellowS + plan.allRedS;
    const offsetS = ordered.length < 2 || plan.cycleS <= 0
      ? 0
      : mod(startLocal - distanceM / targetSpeedMs, plan.cycleS);
    return { controllerId: x.ctrl.id, distanceM, axisGroup, offsetS };
  });
  return { targetSpeedMs, controllers: entries };
}

/** Ghi offset của trục làn sóng xanh vào các kế hoạch cố định (cùng thứ tự với `controllers`). */
export function applyGreenWave(plans: FixedPlan[], axis: GreenWaveAxis): void {
  for (const e of axis.controllers) {
    const plan = plans.find((p) => p.controllerId === e.controllerId);
    if (plan) plan.offsetS = e.offsetS;
  }
}
