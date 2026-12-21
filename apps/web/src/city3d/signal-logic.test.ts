import { lonLatToLocal, type NetworkData, type SignalView } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { approachStates, buildApproachIndex, headPlacements } from './signal-logic.ts';

const net = {
  version: 1, area: 't', bbox: [105.8, 21.0, 105.81, 21.01],
  nodes: [
    { id: 'c', osmId: 1, lon: 105.805, lat: 21.005, signal: true, boundary: false },
    { id: 'w', osmId: 2, lon: 105.8, lat: 21.005, signal: false, boundary: true },
    { id: 's', osmId: 3, lon: 105.805, lat: 21.0, signal: false, boundary: true },
    { id: 'plain', osmId: 4, lon: 105.807, lat: 21.007, signal: false, boundary: false },
  ],
  edges: [
    { id: 'wc', from: 'w', to: 'c', osmWayId: 1, name: 'A', highway: 'primary', lanes: 2, speedKmh: 40, lengthM: 500, coords: [[105.8, 21.005], [105.805, 21.005]] },
    { id: 'cw', from: 'c', to: 'w', osmWayId: 1, name: 'A', highway: 'primary', lanes: 2, speedKmh: 40, lengthM: 500, coords: [[105.805, 21.005], [105.8, 21.005]] },
    { id: 'sc', from: 's', to: 'c', osmWayId: 2, name: 'B', highway: 'secondary', lanes: 1, speedKmh: 40, lengthM: 500, coords: [[105.805, 21.0], [105.805, 21.005]] },
  ],
  movements: [
    { id: 'wc>cw', node: 'c', fromEdge: 'wc', toEdge: 'cw', turn: 'uturn' },
    { id: 'sc>cw', node: 'c', fromEdge: 'sc', toEdge: 'cw', turn: 'right' },
  ],
  phases: [
    { id: 'c:A', node: 'c', movements: ['wc>cw'] },
    { id: 'c:B', node: 'c', movements: ['sc>cw'] },
  ],
} as unknown as NetworkData;

const C = lonLatToLocal([105.8, 21.0], 105.805, 21.005);
const view = (active: number, state: number): SignalView => ({
  mode: 'fixed', wave: { targetSpeedMs: 0, controllers: [] },
  controllers: [{
    id: 'c', nodes: ['c'], cycleS: 60, offsetS: 0, greensS: [25, 25], activeGroup: active, manualRemainingS: null,
    groups: [
      { phaseIds: ['c:A'], state: active === 0 ? state : 0, pressure: 0, waitS: 0 },
      { phaseIds: ['c:B'], state: active === 1 ? state : 0, pressure: 0, waitS: 0 },
    ],
  }],
});

describe('đèn tín hiệu theo từng hướng vào nút', () => {
  const idx = buildApproachIndex(net);
  it('chỉ các cạnh đi vào nút có đèn', () => {
    expect(idx.approaches.map((a) => a.edgeId).sort()).toEqual(['sc', 'wc']);
  });
  it('nhóm đang chạy xanh thì chỉ hướng của nhóm đó xanh, hướng kia đỏ', () => {
    const s = approachStates(idx, view(0, 2));
    expect(s.get('wc')).toBe(2);
    expect(s.get('sc')).toBe(0);
    const t = approachStates(idx, view(1, 2));
    expect(t.get('wc')).toBe(0);
    expect(t.get('sc')).toBe(2);
  });
  it('vàng của nhóm đang chạy chỉ áp cho hướng của nhóm đó; không có tín hiệu thì mọi hướng đỏ', () => {
    expect(approachStates(idx, view(0, 1)).get('wc')).toBe(1);
    expect(approachStates(idx, view(0, 1)).get('sc')).toBe(0);
    for (const v of approachStates(idx, null).values()) expect(v).toBe(0);
  });
});

describe('vị trí cột đèn', () => {
  const heads = headPlacements(net);
  it('mỗi hướng vào nút có một cột; cột ở bên phải đường, lùi sau nút', () => {
    expect(heads.length).toBe(2);
    const w = heads.find((h) => h.edgeId === 'wc')!;
    // đi hướng Đông, bên phải là phía Nam
    expect(w.heading).toBeCloseTo(0, 2);
    expect(w.y).toBeLessThan(C[1]);
    expect(w.x).toBeLessThan(C[0] - 5);
  });
  it('cột nằm ngoài lòng đường của hướng đi (cách tim ≥ bề rộng làn bên phải)', () => {
    const s = heads.find((h) => h.edgeId === 'sc')!;
    // 'sc' một chiều 1 làn: mép phải cách tim 1,6 m; 'wc' hai chiều 2 làn: mép phải cách tim 6,4 m
    expect(s.x - C[0]).toBeGreaterThan(1.6 + 1);
    const w = heads.find((h) => h.edgeId === 'wc')!;
    expect(C[1] - w.y).toBeGreaterThan(6.4 + 1);
  });
});
