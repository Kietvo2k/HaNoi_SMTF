import type { SignalView } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { INITIAL_SIM_STATE, reduceSimEvent } from './sim-state.ts';

const view: SignalView = {
  mode: 'max-pressure',
  controllers: [{
    id: 'c:n1', nodes: ['n1'],
    groups: [
      { phaseIds: ['n1:A'], state: 2, pressure: 1.5, waitS: 0 },
      { phaseIds: ['n1:B'], state: 0, pressure: -0.5, waitS: 4 },
    ],
    cycleS: 30, offsetS: 0, greensS: [11, 11], activeGroup: 0, manualRemainingS: null,
  }],
  wave: { targetSpeedMs: 30 / 3.6, controllers: [{ controllerId: 'c:n1', distanceM: 0, axisGroup: 0, offsetS: 0 }] },
};

describe('reducer cho sự kiện signals (M4)', () => {
  it('lưu SignalView vào state; scenarioLoaded xoá view cũ', () => {
    let s = reduceSimEvent(INITIAL_SIM_STATE, { type: 'signals', view });
    expect(s.signals).toEqual(view);
    s = reduceSimEvent(s, { type: 'scenarioLoaded', info: { id: 'a', name: 'A', seed: 1, vehiclesPerHour: 10, signalControllers: 1, origin: [105.8, 21] } });
    expect(s.signals).toBeNull();
  });

  it('stats có kpi được giữ nguyên trong state', () => {
    const s = reduceSimEvent(INITIAL_SIM_STATE, {
      type: 'stats',
      stats: {
        simTimeS: 5, steps: 10, active: 3, pending: 0, spawned: 3, arrived: 1, avgTripS: 10,
        capacityX: null, achievedX: null, speed: 1, running: false, hash: 'abcd1234',
        kpi: { avgWaitS: 2.5, maxQueue: 4, throughputPcuPerMin: 12, avoidedJams: 0 },
      },
    });
    expect(s.stats?.kpi).toEqual({ avgWaitS: 2.5, maxQueue: 4, throughputPcuPerMin: 12, avoidedJams: 0 });
  });
});
