import { SNAPSHOT_STRIDE, type NetworkData, type Origin } from '@smtf/shared';
import type { Frame } from './frames.ts';
import { nearestEdgeId, type HeatIndex } from './heat.ts';
import { makeProjector, toScreen } from './projector.ts';

// Bấm xe trên bản đồ (spec mục 6): tìm xe gần nhất trong bán kính pixel và mô tả đoạn đường đang đi.
export interface PickedVehicle {
  id: number;
  x: number;
  y: number;
  heading: number;
  cls: number;
  speedMs: number;
  distPx: number;
}

export interface SelectedVehicle {
  id: number;
  cls: number;
  clsLabel: string;
  speedMs: number;
  edgeId: string | null;
  roadName: string;
  zoomIn?: boolean; // chọn từ danh sách: bản đồ phóng tới xe
}

const CLASS_LABEL: Readonly<Record<number, string>> = { 0: 'xe máy', 1: 'ô tô', 2: 'buýt' };

export function pickVehicle(
  frame: Frame | null,
  project: (lonLat: [number, number]) => { x: number; y: number },
  origin: Origin,
  screenX: number,
  screenY: number,
  radiusPx = 14,
): PickedVehicle | null {
  if (!frame || frame.count === 0) return null;
  const proj = makeProjector(origin, project);
  const r2 = radiusPx * radiusPx;
  let best: PickedVehicle | null = null;
  for (let k = 0; k < frame.count; k++) {
    const o = k * SNAPSHOT_STRIDE;
    const x = frame.buf[o + 1]!;
    const y = frame.buf[o + 2]!;
    const [sx, sy] = toScreen(proj, x, y);
    const d2 = (sx - screenX) ** 2 + (sy - screenY) ** 2;
    if (d2 > r2) continue;
    if (best && d2 >= best.distPx * best.distPx) continue;
    best = {
      id: frame.buf[o]!, x, y, heading: frame.buf[o + 3]!, cls: frame.buf[o + 4]!, speedMs: frame.buf[o + 5]!, distPx: Math.sqrt(d2),
    };
  }
  return best;
}

export function describeVehicle(network: NetworkData, index: HeatIndex, picked: PickedVehicle): SelectedVehicle {
  const edgeId = nearestEdgeId(index, picked.x, picked.y);
  const edge = edgeId ? network.edges.find((e) => e.id === edgeId) : undefined;
  return {
    id: picked.id,
    cls: picked.cls,
    clsLabel: CLASS_LABEL[picked.cls] ?? 'xe',
    speedMs: picked.speedMs,
    edgeId,
    roadName: edge ? (edge.name || '(không tên)') : '(không rõ đoạn đường)',
  };
}
