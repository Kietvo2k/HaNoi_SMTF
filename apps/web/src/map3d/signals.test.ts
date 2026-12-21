import { localToLonLat, type NetNode, type NetworkData, type SignalView } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { SIGNAL_STATE_RGB, signalPolePositions, signalStatesByNodeId } from './signals.ts';

const node = (id: string, signal: boolean): NetNode => ({
  id, osmId: 1, lon: 105.85, lat: 21.03, signal, boundary: false,
});

const group = (state: number) => ({ phaseIds: ['p'], state, pressure: 0, waitS: 0 });

const view = {
  mode: 'fixed', wave: { targetSpeedMs: 10, controllers: [] },
  controllers: [
    { id: 'c1', nodes: ['n1', 'n2'], groups: [group(0), group(2)], cycleS: 60, offsetS: 0, greensS: [20, 30], activeGroup: 1, manualRemainingS: null },
    { id: 'c2', nodes: ['n3'], groups: [group(1)], cycleS: 60, offsetS: 0, greensS: [30], activeGroup: 0, manualRemainingS: null },
  ],
} as SignalView;

describe('màu cột đèn theo trạng thái pha hiện tại', () => {
  it('gán trạng thái nhóm pha đang hoạt động cho từng nút có đèn', () => {
    const states = signalStatesByNodeId([node('n1', true), node('n2', true), node('n3', true), node('n4', false)], view);
    expect(states.get('n1')).toBe(2);
    expect(states.get('n2')).toBe(2);
    expect(states.get('n3')).toBe(1);
    expect(states.has('n4')).toBe(false);
  });

  it('chưa có tín hiệu hoặc chỉ số nhóm sai thì mặc định đỏ; bảng màu đủ 3 trạng thái', () => {
    const nodes = [node('n1', true), node('n3', true)];
    expect(Array.from(signalStatesByNodeId(nodes, null).values())).toEqual([0, 0]);
    const bad = { ...view, controllers: [{ ...view.controllers[0]!, activeGroup: 9 }] } as SignalView;
    expect(signalStatesByNodeId([node('n1', true)], bad).get('n1')).toBe(0);
    expect(SIGNAL_STATE_RGB.length).toBe(3);
    expect(SIGNAL_STATE_RGB[0]).toEqual([220 / 255, 38 / 255, 38 / 255]);
    expect(SIGNAL_STATE_RGB[2]).toEqual([22 / 255, 163 / 255, 74 / 255]);
  });

  it('đặt vị trí cột đèn lệch ra mép vỉa hè ngoài bề rộng đường lớn nhất tại nút', () => {
    const origin = [105.85, 21.03] as const;
    const p0 = localToLonLat(origin, 0, 0);
    const px = localToLonLat(origin, 30, 0);
    const py = localToLonLat(origin, 0, 30);
    const net: NetworkData = {
      version: 1, area: 'thu', bbox: [105.84, 21.02, 105.86, 21.04],
      nodes: [
        { id: 'n1', osmId: 1, lon: p0[0], lat: p0[1], signal: true, boundary: false },
        { id: 'n2', osmId: 2, lon: px[0], lat: px[1], signal: false, boundary: false },
        { id: 'n3', osmId: 3, lon: py[0], lat: py[1], signal: false, boundary: false },
      ],
      edges: [
        { id: 'e1', from: 'n1', to: 'n2', osmWayId: 1, name: 'A', highway: 'primary', lanes: 2, speedKmh: 40, lengthM: 30, coords: [p0, px] },
        { id: 'e2', from: 'n1', to: 'n3', osmWayId: 2, name: 'B', highway: 'secondary', lanes: 1, speedKmh: 30, lengthM: 30, coords: [p0, py] },
      ],
      movements: [], phases: [],
    };
    const poles = signalPolePositions(net, origin);
    const pole = poles.get('n1')!;
    expect(pole).toBeDefined();
    expect(Math.hypot(pole.poleEast - pole.nodeEast, pole.poleNorth - pole.nodeNorth)).toBeGreaterThan(4);
  });
});
