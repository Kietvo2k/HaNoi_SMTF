import type { RoutingReport } from '@smtf/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { INITIAL_ROUTING_STATE, routingStore } from './routing-store.ts';

const report = (cycle: number): RoutingReport => ({
  simTimeS: cycle * 30, avoided: cycle * 2, noRoute: 0, guidedActive: 120, guidanceShare: 0.3, antiHerding: true, cycle,
  decisionsThisCycle: 2,
  decision: {
    vehicleId: 17, oldEdgeIds: ['a', 'b'], newEdgeIds: ['a', 'c'],
    candidates: [{ edgeIds: ['a', 'c'], costS: 331, probability: 0.42, picked: true }],
    expandedEdgeIds: ['a', 'd', 'c'], costOldS: 412, costNewS: 331, gain: 0.197,
    reason: 'Xe 17 đổi đường: 412,0 s → 331,0 s (−19,7%), P = 0,420',
  },
});

beforeEach(() => {
  routingStore.setState(INITIAL_ROUTING_STATE);
});

describe('store định tuyến M3', () => {
  it('nhận báo cáo routing mới và thay báo cáo cũ', () => {
    expect(routingStore.getState().report).toBeNull();
    routingStore.getState().apply(report(1));
    expect(routingStore.getState().report?.cycle).toBe(1);
    expect(routingStore.getState().report?.decision?.candidates).toHaveLength(1);
    routingStore.getState().apply(report(2));
    expect(routingStore.getState().report?.cycle).toBe(2);
    expect(routingStore.getState().report?.avoided).toBe(4);
  });

  it('bật/tắt lớp A* và đường ứng viên; reset xoá báo cáo nhưng giữ công tắc lớp', () => {
    routingStore.getState().setLayer('showAstar', true);
    routingStore.getState().setLayer('showCandidates', true);
    routingStore.getState().apply(report(3));
    expect(routingStore.getState()).toMatchObject({ showAstar: true, showCandidates: true, report: { cycle: 3 } });
    routingStore.getState().reset();
    expect(routingStore.getState()).toMatchObject({ showAstar: true, showCandidates: true, report: null });
  });
});
