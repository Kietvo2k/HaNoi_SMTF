import { SNAPSHOT_STRIDE } from '@smtf/shared';
import { framesAt, type Frame, type FramePair } from '../sim/frames.ts';
import type { RoadMap } from './road-map.ts';
import type { PathPoint } from './lane-curve.ts';
import { motionAt, trackFrame, type Track } from './vehicle-path.ts';

// Vị trí vẽ của xe tại một thời điểm bất kỳ: xe chạy dọc đường đi (vehicle-path.ts) giữa hai ảnh chụp liền nhau.
// Hàm thuần để kiểm thử; bản đồ 2D, cảnh 3D và camera giao lộ dùng chung.
const FAR_M = 80; // hai ảnh cách nhau xa hơn mức này thì không vẽ xe trượt qua

const lerpAngle = (a: number, b: number, t: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};
const num = (v: number): number => (Number.isFinite(v) ? v : 0);

// Mỗi ảnh chỉ đặt lên đường đi một lần rồi dùng lại cho mọi khung hình và mọi lớp vẽ.
const trackOf = new WeakMap<Frame, { map: RoadMap; track: Track }>();

function tracked(f: Frame, map: RoadMap, before: Frame | null): Track {
  const hit = trackOf.get(f);
  if (hit && hit.map === map) return hit.track;
  const b = before ? trackOf.get(before) : undefined;
  const track = trackFrame(f, map, before && b && b.map === map ? { frame: before, track: b.track } : null);
  trackOf.set(f, { map, track });
  return track;
}

const P: PathPoint = { x: 0, y: 0, h: 0 };

/** Ghi vị trí vẽ của mọi xe vào `out` (cùng bố cục SNAPSHOT_STRIDE với ảnh chụp sim); trả số xe. */
export function sampleVehicles(frames: FramePair, now: number, map: RoadMap | null, out: Float32Array): number {
  const at = framesAt(frames, now);
  if (!at) return 0;
  const { prev, curr, t } = at;
  let b: Track | null = null;
  if (map) {
    // Đặt lần lượt theo thứ tự ảnh tới, kể cả ảnh bị bỏ qua lúc trình duyệt chậm, để không đứt mạch.
    let last: Frame | null = null;
    for (const f of frames.queue ?? []) {
      tracked(f, map, last);
      last = f;
      if (f === curr) break;
    }
    if (prev) tracked(prev, map, null);
    b = tracked(curr, map, prev);
  }
  const dt = prev ? curr.simTimeS - prev.simTimeS : 0;
  for (let k = 0; k < curr.count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    for (let f = 0; f < SNAPSHOT_STRIDE; f++) out[o + f] = curr.buf[o + f]!;
    out[o + 3] = num(curr.buf[o + 3]!);
    const x = curr.buf[o + 1]!;
    const y = curr.buf[o + 2]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const m = b?.[k] ?? null;
    if (m) {
      out[o + 5] = motionAt(m, dt, prev ? t : 1, P);
      out[o + 1] = P.x;
      out[o + 2] = P.y;
      out[o + 3] = P.h;
      continue;
    }
    // Không tìm được đoạn đường (chưa dựng bản đồ, xe ngoài mạng): trượt thẳng giữa hai ảnh.
    const q = (prev?.index.get(curr.buf[o]!) ?? -1) * SNAPSHOT_STRIDE;
    if (!prev || q < 0 || Math.hypot(x - prev.buf[q + 1]!, y - prev.buf[q + 2]!) > FAR_M) continue;
    out[o + 1] = prev.buf[q + 1]! + (x - prev.buf[q + 1]!) * t;
    out[o + 2] = prev.buf[q + 2]! + (y - prev.buf[q + 2]!) * t;
    out[o + 3] = lerpAngle(num(prev.buf[q + 3]!), out[o + 3]!, t);
  }
  return curr.count;
}
