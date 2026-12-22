import { network } from '../data/hoan-kiem.ts';
import { buildRoadMap, type RoadMap } from '../city3d/road-map.ts';
import { sampleVehicles } from '../city3d/vehicle-display.ts';
import { bufferNeed, makeFrame, type Frame, type FramePair } from './frames.ts';

// Một nguồn vị trí xe duy nhất cho bản đồ 2D, cảnh 3D và camera nút: cùng ảnh chụp, cùng con trỏ phát, cùng chỗ dừng sau vạch.
let shared: RoadMap | null = null;
export const roadMap = (): RoadMap => (shared ??= buildRoadMap(network));

export interface Sample { buf: Float32Array; count: number }
interface Sampler { edges: Map<number, string>; at: number; curr: Frame | null; out: Sample }
const samplers = new WeakMap<FramePair, Sampler>();

/** Vị trí xe đang hiện tại thời điểm `now`; gọi nhiều lần trong một khung hình chỉ tính một lần. */
export function displayedVehicles(frames: FramePair, now: number): Sample {
  let s = samplers.get(frames);
  if (!s) samplers.set(frames, (s = { edges: new Map(), at: -Infinity, curr: null, out: { buf: new Float32Array(0), count: 0 } }));
  if (s.curr === frames.curr && Math.abs(now - s.at) < 4) return s.out;
  const need = bufferNeed(frames);
  if (s.out.buf.length < need) s.out.buf = new Float32Array(need * 2);
  s.out.count = sampleVehicles(frames, now, roadMap(), s.edges, s.out.buf);
  s.at = now;
  s.curr = frames.curr;
  return s.out;
}

/** Ảnh đúng như đang hiện trên màn hình, để bấm xe trúng chỗ người dùng nhìn thấy. */
export function displayedFrame(frames: FramePair, now: number): Frame | null {
  if (!frames.curr) return null;
  const s = displayedVehicles(frames, now);
  return makeFrame(frames.curr.simTimeS, s.count, s.buf, now);
}
