import { bearingDeg, type NetworkData, type VehicleClass } from '@smtf/shared';

// Kịch bản OD giữa 4 cửa của khu (spec mục 4). Cửa xác định theo hướng của nút biên so với tâm bbox,
// nên không phụ thuộc id OSM: dựng lại network.json không làm hỏng kịch bản.
export type Gate = 'bac' | 'dong' | 'nam' | 'tay';
export const GATES: readonly Gate[] = Object.freeze(['bac', 'dong', 'nam', 'tay']);

export interface OdRow { from: Gate; to: Gate; vehPerHour: number }

/** Hồ sơ tải theo thời gian mô phỏng: hệ số nhân cường độ đến (nội suy tuyến tính từng đoạn). */
export interface ProfilePoint { tS: number; factor: number }

export interface Scenario {
  id: string;
  name: string;
  description: string;
  source: string;                       // nguồn ước lượng số liệu
  mix: Record<VehicleClass, number>;    // tỉ lệ loại xe, tổng = 1
  od: OdRow[];
  closedStreets: string[];              // tên phố đóng cho xe (phố đi bộ), so sau chuẩn hoá NFC
  warmStartVehicles: number;            // số xe đặt sẵn trên mạng lúc bắt đầu
  profile?: ProfilePoint[];             // hệ số tải theo tS (giây); không có ⇒ hệ số 1
}

function fail(msg: string): never {
  throw new Error(`Kịch bản sai định dạng: ${msg}`);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isGate = (v: unknown): v is Gate => GATES.includes(v as Gate);

export function parseScenario(json: unknown): Scenario {
  if (!isObj(json)) fail('cần một object');
  for (const k of ['id', 'name', 'description', 'source']) {
    if (typeof json[k] !== 'string' || json[k] === '') fail(`thiếu trường chữ "${k}"`);
  }
  const id = json.id as string;
  if (!/^[a-z0-9-]+$/.test(id)) fail(`id "${id}" chỉ được gồm a-z, 0-9 và dấu gạch ngang`);
  const mixRaw = json.mix;
  if (!isObj(mixRaw)) fail('thiếu mix');
  const mix = { motorbike: mixRaw.motorbike, car: mixRaw.car, bus: mixRaw.bus };
  for (const [k, v] of Object.entries(mix)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) fail(`mix.${k} phải là số ≥ 0`);
  }
  const m = mix as Record<VehicleClass, number>;
  if (Math.abs(m.motorbike + m.car + m.bus - 1) > 1e-6) fail('tổng mix phải bằng 1');
  if (!Array.isArray(json.od) || json.od.length === 0) fail('od phải là mảng khác rỗng');
  const od = json.od.map((row: unknown, i: number): OdRow => {
    if (!isObj(row) || !isGate(row.from) || !isGate(row.to)) fail(`od[${i}] cần from/to thuộc ${GATES.join(', ')}`);
    if (row.from === row.to) fail(`od[${i}] có from trùng to`);
    if (typeof row.vehPerHour !== 'number' || !Number.isFinite(row.vehPerHour) || row.vehPerHour < 0) fail(`od[${i}].vehPerHour phải ≥ 0`);
    return { from: row.from, to: row.to, vehPerHour: row.vehPerHour };
  });
  const closed = json.closedStreets;
  if (!Array.isArray(closed) || !closed.every((s) => typeof s === 'string' && s !== '')) fail('closedStreets phải là mảng tên phố');
  const warm = json.warmStartVehicles;
  if (!Number.isInteger(warm) || (warm as number) < 0 || (warm as number) > 5000) fail('warmStartVehicles phải nguyên 0..5000');
  let profile: ProfilePoint[] | undefined;
  if (json.profile !== undefined) {
    if (!Array.isArray(json.profile)) fail('profile phải là mảng');
    if (json.profile.length === 0) fail('profile phải là mảng khác rỗng');
    const raw = json.profile;
    const out: ProfilePoint[] = [];
    raw.forEach((pt: unknown, i: number) => {
      if (!isObj(pt)) fail(`profile[${i}] phải là object { tS, factor }`);
      const tS = pt.tS;
      const factor = pt.factor;
      if (typeof tS !== 'number' || !Number.isFinite(tS)) fail(`profile[${i}].tS phải là số hữu hạn`);
      if (typeof factor !== 'number' || !Number.isFinite(factor) || factor < 0) fail(`profile[${i}].factor phải là số hữu hạn ≥ 0`);
      if (i === 0 && tS !== 0) fail('profile: tS đầu tiên phải bằng 0');
      if (i > 0 && tS <= out[i - 1]!.tS) fail(`profile: tS phải tăng dần (điểm thứ ${i})`);
      out.push({ tS, factor });
    });
    profile = out;
  }
  return {
    id, name: json.name as string, description: json.description as string, source: json.source as string,
    mix: m, od, closedStreets: (closed as string[]).map((s) => s.normalize('NFC')), warmStartVehicles: warm as number,
    ...(profile ? { profile } : {}),
  };
}

/** Hệ số tải tại thời điểm `tS`: nội suy tuyến tính từng đoạn, giữ giá trị cuối sau điểm cuối; không có profile ⇒ 1. */
export function profileFactor(profile: readonly ProfilePoint[] | undefined, tS: number): number {
  if (!profile || profile.length === 0) return 1;
  const first = profile[0]!;
  if (tS <= first.tS) return first.factor;
  const last = profile[profile.length - 1]!;
  if (tS >= last.tS) return last.factor;
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i]!;
    const b = profile[i + 1]!;
    if (tS <= b.tS) {
      const w = (tS - a.tS) / (b.tS - a.tS);
      return a.factor + (b.factor - a.factor) * w;
    }
  }
  return last.factor;
}

export function totalVehPerHour(s: Scenario): number {
  return s.od.reduce((sum, r) => sum + r.vehPerHour, 0);
}

/** Cửa của một điểm theo hướng từ tâm bbox: Bắc [315°, 45°), Đông [45°, 135°), Nam [135°, 225°), Tây [225°, 315°). */
export function gateOf(net: NetworkData, lon: number, lat: number): Gate {
  const [w, s, e, n] = net.bbox;
  const b = bearingDeg([(w + e) / 2, (s + n) / 2], [lon, lat]);
  if (b >= 315 || b < 45) return 'bac';
  if (b < 135) return 'dong';
  if (b < 225) return 'nam';
  return 'tay';
}

export interface GateEdges { entries: Record<Gate, string[]>; exits: Record<Gate, string[]> }

/** Cạnh vào (từ nút biên) và cạnh ra (tới nút biên) của từng cửa, theo thứ tự trong mạng. */
export function resolveGates(net: NetworkData): GateEdges {
  const byId = new Map(net.nodes.map((n) => [n.id, n]));
  const empty = (): Record<Gate, string[]> => ({ bac: [], dong: [], nam: [], tay: [] });
  const out: GateEdges = { entries: empty(), exits: empty() };
  for (const e of net.edges) {
    const f = byId.get(e.from);
    const t = byId.get(e.to);
    if (!f || !t) throw new Error(`Cạnh ${e.id} trỏ tới nút không có`);
    if (f.boundary && !t.boundary) out.entries[gateOf(net, f.lon, f.lat)].push(e.id);
    if (t.boundary && !f.boundary) out.exits[gateOf(net, t.lon, t.lat)].push(e.id);
  }
  return out;
}
