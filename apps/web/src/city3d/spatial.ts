// Chỉ mục không gian đơn giản (lưới) cho điểm-trong-đa-giác và mặt nạ lòng đường.
type Rings = readonly (readonly number[])[];

export function inRing(x: number, y: number, r: readonly number[]): boolean {
  let inside = false;
  const n = r.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = r[i * 2]!, ay = r[i * 2 + 1]!, bx = r[j * 2]!, by = r[j * 2 + 1]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export class PolyIndex {
  private readonly cells = new Map<string, Rings[]>();
  private readonly cell: number;
  constructor(polys: readonly Rings[], cell = 64) {
    this.cell = cell;
    for (const poly of polys) {
      const o = poly[0]!;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < o.length; k += 2) {
        x0 = Math.min(x0, o[k]!); x1 = Math.max(x1, o[k]!);
        y0 = Math.min(y0, o[k + 1]!); y1 = Math.max(y1, o[k + 1]!);
      }
      for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) {
        for (let gy = Math.floor(y0 / cell); gy <= Math.floor(y1 / cell); gy++) {
          const key = `${gx},${gy}`;
          const list = this.cells.get(key);
          if (list) list.push(poly);
          else this.cells.set(key, [poly]);
        }
      }
    }
  }

  has(x: number, y: number): boolean {
    for (const poly of this.cells.get(`${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`) ?? []) {
      if (!inRing(x, y, poly[0]!)) continue;
      let inHole = false;
      for (let h = 1; h < poly.length; h++) if (inRing(x, y, poly[h]!)) { inHole = true; break; }
      if (!inHole) return true;
    }
    return false;
  }
}

/** Mặt nạ lòng đường: lưới ô vuông `cell` m; `stamp` đánh dấu mọi ô cách đường ≤ halfW. */
export class RoadMask {
  private readonly w: number;
  private readonly h: number;
  private readonly bits: Uint8Array;
  private readonly x0: number;
  private readonly y0: number;
  private readonly cell: number;
  constructor(x0: number, y0: number, x1: number, y1: number, cell = 2) {
    this.x0 = x0;
    this.y0 = y0;
    this.cell = cell;
    this.w = Math.ceil((x1 - x0) / cell) + 1;
    this.h = Math.ceil((y1 - y0) / cell) + 1;
    this.bits = new Uint8Array(this.w * this.h);
  }

  stamp(flat: readonly number[], halfW: number): void {
    const step = this.cell * 0.7;
    const r = Math.ceil(halfW / this.cell);
    for (let i = 0; i + 3 < flat.length; i += 2) {
      const ax = flat[i]!, ay = flat[i + 1]!, bx = flat[i + 2]!, by = flat[i + 3]!;
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
      for (let s = 0; s <= n; s++) {
        const px = ax + ((bx - ax) * s) / n;
        const py = ay + ((by - ay) * s) / n;
        const cx = Math.floor((px - this.x0) / this.cell);
        const cy = Math.floor((py - this.y0) / this.cell);
        for (let dx = -r; dx <= r; dx++) {
          for (let dy = -r; dy <= r; dy++) {
            const gx = cx + dx, gy = cy + dy;
            if (gx < 0 || gy < 0 || gx >= this.w || gy >= this.h) continue;
            const qx = this.x0 + (gx + 0.5) * this.cell - px;
            const qy = this.y0 + (gy + 0.5) * this.cell - py;
            if (qx * qx + qy * qy <= halfW * halfW) this.bits[gy * this.w + gx] = 1;
          }
        }
      }
    }
  }

  has(x: number, y: number): boolean {
    const gx = Math.floor((x - this.x0) / this.cell);
    const gy = Math.floor((y - this.y0) / this.cell);
    return gx >= 0 && gy >= 0 && gx < this.w && gy < this.h && this.bits[gy * this.w + gx] === 1;
  }
}
