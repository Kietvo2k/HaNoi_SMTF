import type { CityRoad } from './city-types.ts';

// Chỗ cầu vượt qua đường hoặc đường ray trên mặt đất: để nâng mặt cầu đủ tĩnh không và mở gầm cầu.
const UNDER = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'rail']);
const CELL = 60;

export interface Crossing { way: number; x: number; y: number }

type Seg = readonly [number, number, number, number, number]; // ax, ay, bx, by, nửa bề rộng

export class GroundRoads {
  private readonly cells = new Map<string, Seg[]>();

  constructor(roads: readonly CityRoad[]) {
    for (const r of roads) {
      if (r.b === 1 || !UNDER.has(r.k)) continue;
      const half = r.k === 'rail' ? 1.5 : r.w / 2;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const s: Seg = [r.p[i]!, r.p[i + 1]!, r.p[i + 2]!, r.p[i + 3]!, half];
        this.each(s[0], s[1], s[2], s[3], 12, (k) => {
          const list = this.cells.get(k);
          if (list) list.push(s);
          else this.cells.set(k, [s]);
        });
      }
    }
  }

  private each(ax: number, ay: number, bx: number, by: number, pad: number, visit: (k: string) => void): void {
    const c = (v: number): number => Math.floor(v / CELL);
    for (let gx = c(Math.min(ax, bx) - pad); gx <= c(Math.max(ax, bx) + pad); gx++) {
      for (let gy = c(Math.min(ay, by) - pad); gy <= c(Math.max(ay, by) + pad); gy++) visit(`${gx},${gy}`);
    }
  }

  /** Điểm nằm trên lòng đường mặt đất (nới thêm `pad` m). */
  covers(x: number, y: number, pad: number): boolean {
    for (const [ax, ay, bx, by, half] of this.cells.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? []) {
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= half + pad) return true;
    }
    return false;
  }

  /** Mọi giao điểm thật giữa tim cầu và tim đường bên dưới; chạm nhau ở đầu mút thì không tính. */
  crossings(bridge: CityRoad): Crossing[] {
    const out: Crossing[] = [];
    const p = bridge.p;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const [ax, ay, bx, by] = [p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!];
      const near = new Set<Seg>();
      this.each(ax, ay, bx, by, 0, (k) => { for (const s of this.cells.get(k) ?? []) near.add(s); });
      for (const [cx, cy, dx, dy] of near) {
        const det = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
        if (det === 0) continue;
        const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / det;
        const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / det;
        if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) continue;
        out.push({ way: bridge.i, x: ax + (bx - ax) * t, y: ay + (by - ay) * t });
      }
    }
    return out;
  }
}
