import { MODEL_LENGTH_M, type VehicleKind } from './vehicle-pose.ts';
import { rand01 } from './rand.ts';

// Tách xe bị chồng hình khi vẽ (do ánh xạ co ngắn cạnh ở nút hoặc phóng đại theo khoảng cách camera):
// xử lý theo thứ tự id tất định; xe sau bị đẩy khỏi xe trước. Cùng làn đẩy dọc theo hướng đi để khoảng cách
// tâm ≥ nửa tổng hai chiều dài; xe máy song song lệch ngang trong làn tất định theo id.
export interface SpacingItem { id: number; kind: VehicleKind; x: number; north: number; heading: number; scale: number }

/** Bề rộng mô hình (m) — chặn trên theo hộp rộng nhất của xe. */
export const VEHICLE_WIDTH_M: Readonly<Record<VehicleKind, number>> = {
  moto: 0.65, car: 1.8, bus: 2.55, truck: 2.1, ambulance: 2.05,
};

const CELL = 20;
const MAX_PASSES = 32;
const MAX_ROUNDS = 8;
const MARGIN = 0.05;

interface Hit { ovT: number; ovN: number; fwd: number; lat: number }

interface Ctx {
  items: SpacingItem[];
  cos: Float64Array;
  sin: Float64Array;
  hl: Float64Array;
  hw: Float64Array;
}

function hitOf(c: Ctx, i: number, j: number): Hit | null {
  const a = c.items[i]!;
  const b = c.items[j]!;
  const ca = c.cos[i]!, sa = c.sin[i]!, cb = c.cos[j]!, sb = c.sin[j]!;
  // ta=(ca,sa), na=(-sa,ca), tb=(cb,sb), nb=(-sb,cb)
  const dotTT = ca * cb + sa * sb;
  const dotNT = -sa * cb + ca * sb;
  const la = c.hl[i]!, wa = c.hw[i]!, lb = c.hl[j]!, wb = c.hw[j]!;
  const dx = b.x - a.x;
  const dy = b.north - a.north;
  const fwd = dx * ca + dy * sa;
  const lat = -dx * sa + dy * ca;
  const ovT = la + lb * Math.abs(dotTT) + wb * Math.abs(dotNT) - Math.abs(fwd);
  if (ovT <= 0) return null;
  const ovN = wa + lb * Math.abs(dotNT) + wb * Math.abs(dotTT) - Math.abs(lat);
  if (ovN <= 0) return null;
  const fwdB = dx * cb + dy * sb;
  const ovTb = lb + la * Math.abs(dotTT) + wa * Math.abs(dotNT) - Math.abs(fwdB);
  if (ovTb <= 0) return null;
  const ovNb = wb + la * Math.abs(dotNT) + wa * Math.abs(dotTT) - Math.abs(-dx * sb + dy * cb);
  if (ovNb <= 0) return null;
  return { ovT, ovN, fwd, lat };
}

function push(c: Ctx, i: number, j: number, h: Hit, allowLateral = true): void {
  const a = c.items[i]!;
  const ta: [number, number] = [c.cos[i]!, c.sin[i]!];
  const na: [number, number] = [-ta[1], ta[0]];
  const bothMoto = a.kind === 'moto' && c.items[j]!.kind === 'moto';
  const lenSum = c.hl[i]! + c.hl[j]!;
  const widMax = Math.max(c.hw[i]!, c.hw[j]!) * 2;
  const lateral = allowLateral && ((bothMoto && Math.abs(h.fwd) < Math.max(lenSum * 0.25, 0.3))
    || (Math.abs(h.fwd) < lenSum * 0.5 && h.ovN <= h.ovT && Math.abs(h.fwd) < widMax * 1.6));
  if (lateral) {
    let side: number;
    if (Math.abs(h.lat) > 0.05) side = h.lat > 0 ? -1 : 1;
    else side = rand01(a.id, 71) < 0.5 ? -1 : 1;
    const d = side * (h.ovN + MARGIN);
    a.x += na[0] * d;
    a.north += na[1] * d;
  } else {
    const side = h.fwd > 0.02 ? -1 : h.fwd < -0.02 ? 1 : -1;
    const d = side * (h.ovT + MARGIN);
    a.x += ta[0] * d;
    a.north += ta[1] * d;
  }
}

const cellKey = (x: number, north: number): number =>
  (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(north / CELL) + 4096);

/**
 * Sửa tại chỗ (x, north) của các xe để không cặp nào vẽ chồng hình. Không đổi thứ tự mảng gốc; kết quả chỉ
 * phụ thuộc (id, vị trí, hướng, loại, tỉ lệ), không phụ thuộc thứ tự đầu vào.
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
    c.cos[i] = Math.cos(it.heading);
    c.sin[i] = Math.sin(it.heading);
    c.hl[i] = (MODEL_LENGTH_M[it.kind] * it.scale) / 2;
    c.hw[i] = (VEHICLE_WIDTH_M[it.kind] * it.scale) / 2;
  }
  const order = items.map((_, i) => i).sort((a, b) => items[a]!.id - items[b]!.id || a - b);
  const grid = new Map<number, number[]>();
  const cellOf = new Int32Array(n);
  const insert = (i: number): void => {
    const k = cellKey(items[i]!.x, items[i]!.north);
    cellOf[i] = k;
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  };
  const move = (i: number): void => {
    const k = cellKey(items[i]!.x, items[i]!.north);
    if (k === cellOf[i]) return;
    const old = grid.get(cellOf[i]!);
    if (old) {
      const at = old.indexOf(i);
      if (at >= 0) old.splice(at, 1);
    }
    cellOf[i] = k;
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  };
  for (const i of order) {
    const a = items[i]!;
    if (Number.isFinite(a.x) && Number.isFinite(a.north)) insert(i);
    else cellOf[i] = -1;
  }
  const resolveOne = (i: number): boolean => {
    const a = items[i]!;
    if (cellOf[i] === -1) return true;
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const gx = Math.floor(a.x / CELL);
      const gy = Math.floor(a.north / CELL);
      let bestJ = -1;
      let bestH: Hit | null = null;
      let bestPen = 0;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const list = grid.get((gx + dx + 4096) * 8192 + (gy + dy + 4096));
          if (!list) continue;
          for (const j of list) {
            if (j === i) continue;
            const h = hitOf(c, i, j);
            if (!h) continue;
            const pen = Math.min(h.ovT, h.ovN);
            if (pen > bestPen) { bestPen = pen; bestJ = j; bestH = h; }
          }
        }
      }
      if (bestJ < 0 || !bestH) return true;
      push(c, i, bestJ, bestH, pass < 6);
      move(i);
      if (!Number.isFinite(a.x) || !Number.isFinite(a.north)) return false;
    }
    return false;
  };
  let pending: number[] = order.filter((i) => !resolveOne(i));
  for (let round = 0; round < MAX_ROUNDS && pending.length > 0; round++) {
    pending = pending.filter((i) => !resolveOne(i));
  }
}
