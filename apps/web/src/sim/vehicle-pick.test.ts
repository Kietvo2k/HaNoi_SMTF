import { lonLatToLocal, localToLonLat, SNAPSHOT_STRIDE, type NetworkData } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { makeFrame } from './frames.ts';
import { buildHeatIndex } from './heat.ts';
import { describeVehicle, pickVehicle } from './vehicle-pick.ts';

const ORIGIN = [105.85, 21.03] as const;

const network: NetworkData = {
  version: 1, area: 'thu', bbox: [105.84, 21.02, 105.86, 21.04],
  nodes: [], movements: [], phases: [],
  edges: [{
    id: 'A', from: 'n1', to: 'n2', osmWayId: 1, name: 'Phố A', highway: 'primary', lanes: 1, speedKmh: 30, lengthM: 100,
    coords: [localToLonLat(ORIGIN, 0, 0), localToLonLat(ORIGIN, 100, 0)],
  }],
};

// Bản đồ giả: 1 m = 2 px, y màn hình hướng xuống.
function project(lonLat: [number, number]): { x: number; y: number } {
  const [x, y] = lonLatToLocal(ORIGIN, lonLat[0], lonLat[1]);
  return { x: 50 + x * 2, y: 400 - y * 2 };
}

function frameWith(id: number, x: number, y: number): ReturnType<typeof makeFrame> {
  const buf = new Float32Array(SNAPSHOT_STRIDE);
  buf[0] = id; buf[1] = x; buf[2] = y; buf[3] = 0; buf[4] = 1; buf[5] = 4.2;
  return makeFrame(0, 1, buf, 0);
}

describe('bấm xe xem đường', () => {
  it('chọn xe gần nhất trong bán kính pixel và mô tả đoạn đường đang đi', () => {
    const frame = frameWith(7, 10, 0); // màn hình (70, 400)
    const picked = pickVehicle(frame, project, ORIGIN, 74, 400, 14);
    expect(picked).toMatchObject({ id: 7, cls: 1 });
    expect(picked!.speedMs).toBeCloseTo(4.2, 5);
    expect(picked!.distPx).toBeCloseTo(4, 6);
    const info = describeVehicle(network, buildHeatIndex(network, ORIGIN), picked!);
    expect(info).toMatchObject({ id: 7, clsLabel: 'ô tô', edgeId: 'A', roadName: 'Phố A' });
    expect(info.speedMs).toBeCloseTo(4.2, 6);
  });

  it('bấm xa mọi xe hoặc chưa có ảnh thì không chọn', () => {
    expect(pickVehicle(frameWith(7, 10, 0), project, ORIGIN, 200, 400, 14)).toBeNull();
    expect(pickVehicle(null, project, ORIGIN, 70, 400, 14)).toBeNull();
  });
});
