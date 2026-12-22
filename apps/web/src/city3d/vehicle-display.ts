import { SNAPSHOT_STRIDE } from '@smtf/shared';
import { framesAt, type Frame, type FramePair } from '../sim/frames.ts';
import { shiftToDisplay, type RoadMap } from './road-map.ts';

// Vị trí vẽ của xe: lấy từ ảnh chụp sim, ánh xạ qua bản đồ nút giao (xe dừng sau vạch, qua nút mượt) rồi nội suy
// giữa ảnh trước và ảnh mới nhất như lớp 2D; toàn bộ là hàm thuần để kiểm thử.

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

// Mỗi ảnh chụp chỉ ánh xạ sang vị trí vẽ một lần rồi dùng lại cho mọi khung hình (và cho cả bản đồ 2D, 3D, camera nút).
const mappedOf = new WeakMap<Frame, { map: RoadMap | null; pos: Float64Array }>();

function mappedFrame(f: Frame, map: RoadMap | null, cache: Map<number, string>): Float64Array {
  const hit = mappedOf.get(f);
  if (hit && hit.map === map) return hit.pos;
  const pos = new Float64Array(f.count * 2);
  for (let k = 0; k < f.count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    const id = f.buf[o]!;
    const x = f.buf[o + 1]!;
    const north = f.buf[o + 2]!;
    const heading = Number.isFinite(f.buf[o + 3]!) ? f.buf[o + 3]! : 0;
    const prefer = cache.get(id);
    const m = Number.isFinite(x) && Number.isFinite(north) ? mapOne(map, x, north, heading, prefer) : { x, north };
    if (m.edge) cache.set(id, m.edge);
    else if (prefer !== undefined) cache.delete(id);
    pos[k * 2] = m.x;
    pos[k * 2 + 1] = m.north;
  }
  mappedOf.set(f, { map, pos });
  return pos;
}

/**
 * Ghi vị trí vẽ của mọi xe trong ảnh mới nhất vào `out` (cùng bố cục SNAPSHOT_STRIDE với ảnh chụp sim);
 * `cache` nhớ cạnh gần nhất theo id xe để ưu tiên đúng cạnh khi xe ở gần nút.
 */
export function sampleVehicles(
  frames: FramePair, now: number, map: RoadMap | null, cache: Map<number, string>, out: Float32Array,
): number {
  const at = framesAt(frames, now);
  if (!at) return 0;
  const { prev, curr, t } = at;
  if (cache.size > 12000) cache.clear();
  const before = prev ? mappedFrame(prev, map, cache) : null;
  const after = mappedFrame(curr, map, cache);
  for (let k = 0; k < curr.count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    for (let f = 0; f < SNAPSHOT_STRIDE; f++) out[o + f] = curr.buf[o + f]!;
    const x = curr.buf[o + 1]!;
    const north = curr.buf[o + 2]!;
    const heading = Number.isFinite(curr.buf[o + 3]!) ? curr.buf[o + 3]! : 0;
    out[o + 3] = heading;
    if (!Number.isFinite(x) || !Number.isFinite(north)) continue;
    out[o + 1] = after[k * 2]!;
    out[o + 2] = after[k * 2 + 1]!;
    const j = prev?.index.get(curr.buf[o]!);
    if (!prev || !before || j === undefined) continue;
    const q = j * SNAPSHOT_STRIDE;
    const px = prev.buf[q + 1]!;
    const py = prev.buf[q + 2]!;
    if (!Number.isFinite(px) || !Number.isFinite(py) || Math.hypot(x - px, north - py) > 80) continue;
    const ph = Number.isFinite(prev.buf[q + 3]!) ? prev.buf[q + 3]! : 0;
    out[o + 1] = before[j * 2]! + (after[k * 2]! - before[j * 2]!) * t;
    out[o + 2] = before[j * 2 + 1]! + (after[k * 2 + 1]! - before[j * 2 + 1]!) * t;
    out[o + 3] = lerpAngle(ph, heading, t);
  }
  return curr.count;
}
