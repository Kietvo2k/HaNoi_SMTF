import { SNAPSHOT_STRIDE } from '@smtf/shared';
import type { FramePair } from '../sim/frames.ts';
import { shiftToDisplay, type RoadMap } from './road-map.ts';

// Vị trí vẽ của xe: lấy từ ảnh chụp sim, ánh xạ qua bản đồ nút giao (xe dừng sau vạch, qua nút mượt) rồi nội suy
// giữa ảnh trước và ảnh mới nhất như lớp 2D; toàn bộ là hàm thuần để kiểm thử.
const MIN_PERIOD_MS = 100;
const MAX_PERIOD_MS = 600;

const lerpAngle = (a: number, b: number, t: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

interface Mapped { x: number; north: number; edge?: string }

function mapOne(map: RoadMap | null, x: number, north: number, heading: number, prefer?: string): Mapped {
  if (!map) return { x, north };
  const hit = map.locate(x, north, heading, prefer);
  if (!hit) return { x, north };
  const p = shiftToDisplay(hit.edge, hit.s, x, north);
  return { x: p.x, north: p.north, edge: hit.edge.id };
}

/**
 * Ghi vị trí vẽ của mọi xe trong ảnh mới nhất vào `out` (cùng bố cục SNAPSHOT_STRIDE với ảnh chụp sim);
 * `cache` nhớ cạnh gần nhất theo id xe để ưu tiên đúng cạnh khi xe ở gần nút.
 */
export function sampleVehicles(
  frames: FramePair, now: number, map: RoadMap | null, cache: Map<number, string>, out: Float32Array,
): number {
  const curr = frames.curr;
  if (!curr) return 0;
  const prev = frames.prev;
  const measured = prev ? curr.receivedAt - prev.receivedAt : MIN_PERIOD_MS;
  const periodMs = Math.min(MAX_PERIOD_MS, Math.max(MIN_PERIOD_MS, measured));
  const t = Math.min(1, Math.max(0, (now - curr.receivedAt) / periodMs));
  if (cache.size > 12000) cache.clear();
  for (let k = 0; k < curr.count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    for (let f = 0; f < SNAPSHOT_STRIDE; f++) out[o + f] = curr.buf[o + f]!;
    const id = curr.buf[o]!;
    const x = curr.buf[o + 1]!;
    const north = curr.buf[o + 2]!;
    const heading = Number.isFinite(curr.buf[o + 3]!) ? curr.buf[o + 3]! : 0;
    if (!Number.isFinite(x) || !Number.isFinite(north)) { out[o + 3] = heading; continue; }
    const prefer = cache.get(id);
    const cur = mapOne(map, x, north, heading, prefer);
    if (cur.edge) cache.set(id, cur.edge);
    else if (prefer !== undefined) cache.delete(id);
    let ox = cur.x;
    let on = cur.north;
    let oh = heading;
    const j = prev?.index.get(id);
    if (prev && j !== undefined) {
      const q = j * SNAPSHOT_STRIDE;
      const px = prev.buf[q + 1]!;
      const py = prev.buf[q + 2]!;
      const ph = Number.isFinite(prev.buf[q + 3]!) ? prev.buf[q + 3]! : 0;
      if (Number.isFinite(px) && Number.isFinite(py) && Math.hypot(x - px, north - py) <= 80) {
        const pm = mapOne(map, px, py, ph, prefer);
        ox = pm.x + (cur.x - pm.x) * t;
        on = pm.north + (cur.north - pm.north) * t;
        oh = lerpAngle(ph, heading, t);
      }
    }
    out[o + 1] = ox;
    out[o + 2] = on;
    out[o + 3] = oh;
  }
  return curr.count;
}
