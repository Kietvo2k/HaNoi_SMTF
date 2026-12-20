import type { NetNode, SignalView } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { SIGNAL_STATE_RGB, signalStatesByNodeId } from './signals.ts';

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
});
