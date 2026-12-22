import { MODEL_LENGTH_M, type VehicleKind } from './vehicle-pose.ts';

// Tách / giãn cách xe khi vẽ:
// - Trong cùng làn (bề rộng thân chồng lên nhau, hướng gần song song): giữ khoảng hở tối thiểu
//   giữa đuôi xe trước và mũi xe sau (1,0 m; có xe máy thì 0,5 m), đẩy lùi xe sau theo chiều dài thật.
// - Xe xếp chồng / giao nhau khác làn hoặc khác hướng: đẩy tách theo trục tách nhỏ nhất.
// Toạ độ (x, north) là TÂM xe. Xử lý tuần tự theo id tất định (id nhỏ đặt trước, id lớn nhường);
// kết quả không phụ thuộc thứ tự đầu vào.
export interface SpacingItem { id: number; kind: VehicleKind; x: number; north: number; heading: number; scale: number }

/** Bề rộng mô hình (m) — chặn trên theo hộp rộng nhất của xe. */
export const VEHICLE_WIDTH_M: Readonly<Record<VehicleKind, number>> = {
  moto: 0.65, car: 1.8, bus: 2.55, truck: 2.1, ambulance: 2.05,
};

/** Khoảng hở tối thiểu giữa đuôi xe trước và mũi xe sau khi đứng trong cùng làn. */
export const MIN_GAP_M = 1.0;
export const MIN_GAP_MOTO_M = 0.5;
const EPS = 1e-4;
const MAX_PASSES = 64;
const CELL = 20;
const MARGIN = 0.05;

export function requiredGap(a: VehicleKind, b: VehicleKind): number {
  return a === 'moto' || b === 'moto' ? MIN_GAP_MOTO_M : MIN_GAP_M;
}

interface Ctx {
  items: SpacingItem[];
  cos: Float64Array;
  sin: Float64Array;
  hl: Float64Array;
  hw: Float64Array;
}

/** Đẩy tâm xe `i` đặt tại (ax, an) ra khỏi xe `j` theo trục tách nhỏ nhất (SAT) + lề. */
function pushObb(c: Ctx, i: number, j: number, ax: number, an: number): [number, number] | null {
  const b = c.items[j]!;
  const dx = b.x - ax;
  const dy = b.north - an;
  const ta: [number, number] = [c.cos[i]!, c.sin[i]!];
  const na: [number, number] = [-ta[1], ta[0]];
  const tb: [number, number] = [c.cos[j]!, c.sin[j]!];
  const nb: [number, number] = [-tb[1], tb[0]];
  const la = c.hl[i]!, wa = c.hw[i]!, lb = c.hl[j]!, wb = c.hw[j]!;
  let bestP = Infinity;
  let bx = 0;
  let by = 0;
  for (const [x, y] of [ta, na, tb, nb]) {
    const ra = la * Math.abs(ta[0] * x + ta[1] * y) + wa * Math.abs(na[0] * x + na[1] * y);
    const rb = lb * Math.abs(tb[0] * x + tb[1] * y) + wb * Math.abs(nb[0] * x + nb[1] * y);
    const d = dx * x + dy * y;
    const p = ra + rb - Math.abs(d);
    if (p <= 0) return null;
    if (p < bestP - 1e-9) {
      bestP = p;
      const sign = d >= 0 ? -1 : 1;
      bx = x * sign;
      by = y * sign;
    }
  }
  const d = bestP + MARGIN;
  return [ax + bx * d, an + by * d];
}

/** Xe `i` (đặt tại ax, an) có vi phạm khoảng hở hàng chờ / chồng hình với xe `j` không. */
function conflict(c: Ctx, i: number, j: number, ax: number, an: number): boolean {
  const b = c.items[j]!;
  const ca = c.cos[i]!, sa = c.sin[i]!, cb = c.cos[j]!, sb = c.sin[j]!;
  if (ca * cb + sa * sb > 0.85) {
    const dx = b.x - ax;
    const dy = b.north - an;
    const lat = -dx * sa + dy * ca;
    if (Math.abs(lat) < c.hw[i]! + c.hw[j]! - 1e-6) {
      const fwd = dx * ca + dy * sa;
      const need = c.hl[i]! + c.hl[j]! + requiredGap(c.items[i]!.kind, b.kind);
      if (Math.abs(fwd) < need - EPS) return true;
    }
  }
  return pushObb(c, i, j, ax, an) !== null;
}

/** Đẩy xe `i` khỏi xe `j`: ưu tiên khoảng hở hàng chờ trong làn; trả vị trí mới hoặc null nếu đã đủ. */
function resolvePair(c: Ctx, i: number, j: number): [number, number] | null {
  const a = c.items[i]!;
  const b = c.items[j]!;
  const ca = c.cos[i]!, sa = c.sin[i]!, cb = c.cos[j]!, sb = c.sin[j]!;
  const dx = b.x - a.x;
  const dy = b.north - a.north;
  if (ca * cb + sa * sb > 0.85) {
    const lat = -dx * sa + dy * ca;
    if (Math.abs(lat) < c.hw[i]! + c.hw[j]! - 1e-6) {
      const fwd = dx * ca + dy * sa;
      const need = c.hl[i]! + c.hl[j]! + requiredGap(a.kind, b.kind);
      if (fwd > 0.02) {
        // j ở trước, i ở sau: lùi i lại.
        const deficit = need - fwd;
        if (deficit > EPS) return [a.x - ca * deficit, a.north - sa * deficit];
      } else if (fwd < -0.02) {
        // j ở sau, i ở trước: tiến i lên.
        const deficit = need + fwd;
        if (deficit > EPS) return [a.x + ca * deficit, a.north + sa * deficit];
      } else if (need > EPS) {
        // Trùng vị trí: j có id nhỏ hơn đứng trước, i lùi lại.
        return [a.x - ca * need, a.north - sa * need];
      }
    }
  }
  return pushObb(c, i, j, a.x, a.north);
}

const cellKey = (x: number, north: number): number =>
  (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(north / CELL) + 4096);

/**
 * Sửa tại chỗ (x, north) của các xe để vẽ không chồng và đủ khoảng hở hàng chờ. Không đổi thứ tự mảng gốc;
 * kết quả chỉ phụ thuộc (id, vị trí, hướng, loại, tỉ lệ), không phụ thuộc thứ tự đầu vào.
 */
export function resolveSpacing(items: SpacingItem[]): void {
  const n = items.length;
  if (n < 2) return;
  const c: Ctx = {
    items,
    cos: new Float64Array(n), sin: new Float64Array(n), hl: new Float64Array(n), hw: new Float64Array(n),
  };
  for (let i = 0; i < n; i++) {
    const it = items[i]!;
    const h = Number.isFinite(it.heading) ? it.heading : 0;
    c.cos[i] = Math.cos(h);
    c.sin[i] = Math.sin(h);
    c.hl[i] = (MODEL_LENGTH_M[it.kind] * it.scale) / 2;
    c.hw[i] = (VEHICLE_WIDTH_M[it.kind] * it.scale) / 2;
  }
  const finite = (i: number): boolean => Number.isFinite(items[i]!.x) && Number.isFinite(items[i]!.north);
  const order = items.map((_, i) => i).filter(finite).sort((a, b) => items[a]!.id - items[b]!.id || a - b);
  if (order.length < 2) return;

  const grid = new Map<number, number[]>();
  const insert = (i: number): void => {
    const k = cellKey(items[i]!.x, items[i]!.north);
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  };
  const neighbors = (x: number, north: number): number[] => {
    const out: number[] = [];
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(north / CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const list = grid.get((gx + ox + 4096) * 8192 + (gy + oy + 4096));
        if (list) for (const j of list) out.push(j);
      }
    }
    return out;
  };
  const freeAt = (i: number, x: number, north: number): boolean => {
    for (const j of neighbors(x, north)) if (conflict(c, i, j, x, north)) return false;
    return true;
  };

  for (const i of order) {
    let settled = false;
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const a = items[i]!;
      let moved = false;
      for (const j of neighbors(a.x, a.north)) {
        const p = resolvePair(c, i, j);
        if (p) {
          a.x = p[0];
          a.north = p[1];
          moved = true;
        }
      }
      if (!moved) { settled = true; break; }
    }
    if (!settled) {
      // Kẹp giữa nhiều xe: dò vị trí trống gần nhất theo vòng tròn tất định.
      const a = items[i]!;
      const x0 = a.x;
      const n0 = a.north;
      const STEP = 1.5;
      const RINGS = 120;
      search: for (let ring = 1; ring <= RINGS; ring++) {
        const count = 16;
        for (let k = 0; k < count; k++) {
          const ang = (2 * Math.PI * k) / count + (ring % 2) * (Math.PI / count);
          const x = x0 + Math.cos(ang) * STEP * ring;
          const nn = n0 + Math.sin(ang) * STEP * ring;
          if (freeAt(i, x, nn)) { a.x = x; a.north = nn; break search; }
        }
      }
    }
    insert(i);
  }
}
