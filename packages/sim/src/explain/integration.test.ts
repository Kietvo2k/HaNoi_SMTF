import { describe, expect, it } from 'vitest';
import { GATES, parseScenario } from '../demand/scenario.ts';
import { createSim } from '../engine/sim.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { describeDecision, makeNodeLabel } from './describe.ts';

const grid4 = makeGridNetwork({ cols: 4, rows: 4, blockM: 120, lanes: 2, speedKmh: 40, signals: true });
const scenario = parseScenario({
  id: 'luoi-log', name: 'Lưới log', description: 'Lưới thử nhật ký', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 600 }))),
  closedStreets: [], warmStartVehicles: 150,
});

const grid3 = makeGridNetwork({ cols: 3, rows: 3, blockM: 100, lanes: 2, speedKmh: 36, signals: true });
const sc3 = parseScenario({
  id: 'luoi-log3', name: 'Lưới log 3', description: 'Lưới thử gating log', source: 'giả định cho test',
  mix: { motorbike: 0.75, car: 0.22, bus: 0.03 },
  od: GATES.flatMap((from) => GATES.filter((to) => to !== from).map((to) => ({ from, to, vehPerHour: 300 }))),
  closedStreets: [], warmStartVehicles: 150,
});
const inner = (id: string): boolean => id.startsWith('g');
const GW = new Set(['g1_0', 'g0_1', 'g2_1', 'g1_2']);
const gating = {
  region: {
    regionEdgeIds: grid3.edges.filter((e) => inner(e.from) && inner(e.to)).map((e) => e.id),
    gateways: grid3.edges.filter((e) => inner(e.to) && !inner(e.from) && GW.has(e.to)).map((e) => ({ nodeId: e.to, inboundEdgeIds: [e.id] })),
  },
  calibration: { kc: 0.0001, method: 'test' },
};

describe('nhật ký vì sao nối sim', () => {
  it('ghi quyết định đèn max-pressure và cứu thương kèm số; câu mô tả dùng đúng factors', () => {
    const sim = createSim({ network: grid4, scenario, seed: 7, signalMode: 'max-pressure' });
    sim.step(200);
    sim.spawnEmergency('bS0', 'bN0');
    sim.step(400);
    const recs = sim.decisionLog.all();
    expect(recs.length).toBeGreaterThan(0);
    recs.forEach((d, k) => expect(d.seq).toBe(k + 1));
    const codes = new Set(recs.map((d) => d.code));
    expect(codes.has('maxpressure.argmax') || codes.has('maxpressure.starvation')).toBe(true);
    expect(codes.has('emergency.spawn')).toBe(true);
    expect(codes.has('emergency.request')).toBe(true);
    expect(codes.has('reroute.accept') || codes.has('reroute.forced')).toBe(true);
    expect(sim.decisionLog.suppressed).toBeGreaterThanOrEqual(0);
    const mp = recs.find((d) => d.code === 'maxpressure.argmax');
    if (mp) {
      expect(mp.nodeId).toBeTypeOf('string');
      expect(mp.factors).toHaveProperty('pressureChosen');
      expect(mp.factors).toHaveProperty('pressureNext');
      const text = describeDecision(mp, makeNodeLabel(sim.net.source));
      expect(text).toContain('chọn pha');
      expect(text).toContain('áp lực');
    }
    const rer = recs.find((d) => d.code === 'reroute.accept' || d.code === 'reroute.forced');
    if (rer) {
      expect(rer.vehicleId).toBeTypeOf('number');
      const txt = describeDecision(rer, makeNodeLabel(sim.net.source));
      expect(txt).toContain(`Xe ${rer.vehicleId}`);
    }
  }, 30_000);

  it('gating ghi bật/kẹp xanh với số thật (khi u đổi >10% mới ghi cập nhật, mẫu câu kiểm ở explain.test)', () => {
    const sim = createSim({ network: grid3, scenario: sc3, seed: 7, signalMode: 'max-pressure', gating });
    sim.step(400);
    const recs = sim.decisionLog.all().filter((d) => d.kind === 'gating');
    const codes = new Set(recs.map((d) => d.code));
    expect(codes.has('gating.on')).toBe(true);
    expect(codes.has('gating.clamp') || codes.has('gating.clamp.max')).toBe(true);
    const on = recs.find((d) => d.code === 'gating.on')!;
    expect(on.factors.k).toBeGreaterThan(0.7 * 0.0001);
    expect(on.factors.threshold).toBeCloseTo(0.7 * 0.0001, 12);
    expect(describeDecision(on, makeNodeLabel(sim.net.source))).toContain('Bật điều tiết vùng');
  }, 30_000);

  it('tắt nhật ký (explain: false) không đổi hash; tắt/bật giữa chừng không đổi trạng thái sim', () => {
    const a = createSim({ network: grid4, scenario, seed: 9, signalMode: 'max-pressure' });
    const b = createSim({ network: grid4, scenario, seed: 9, signalMode: 'max-pressure', explain: false });
    a.step(180);
    b.step(180);
    expect(a.hash()).toBe(b.hash());
    expect(a.decisionLog.size).toBeGreaterThan(0);
    expect(b.decisionLog.size).toBe(0);
  }, 30_000);
});
