import { describe, expect, it } from 'vitest';
import { makeGraph } from '../testing/astar-kit.ts';
import type { TurnPenalties } from './graph.ts';
import {
  DEFAULT_REROUTE_CONFIG, planReroutes, type AntiHerding, type GuidedVehicle, type RerouteConfig,
} from './reroute.ts';
import { ENGINE_ON } from './routing-engine.ts';

const PEN: TurnPenalties = { straight: 0, right: 2, left: 5, uturn: 30 };
const flags = (o: Partial<AntiHerding>): AntiHerding => ({ logit: false, shuffle: false, cap: false, virtualLoad: false, ...o });
const cfg = (o: Partial<RerouteConfig> = {}): RerouteConfig => ({
  ...DEFAULT_REROUTE_CONFIG, antiHerding: flags({}), ...o,
});

describe('cấu hình bộ điều phối định tuyến', () => {
  it('ENGINE_ON dùng đúng bộ cờ mặc định của chu kỳ đổi đường, kể cả shuffle tất định theo seed', () => {
    expect(ENGINE_ON).toEqual(DEFAULT_REROUTE_CONFIG.antiHerding);
  });

  it('không có đường tới đích: không có quyết định và đếm noRoute', () => {
    const g = makeGraph(3, [{ a: 0, b: 1, t: 1 }, { a: 1, b: 2, t: 1 }], [{ from: 0, to: 1, turn: 'straight' }]);
    const closed = Uint8Array.of(0, 1, 0); // e1 1→2 đóng, cô lập đích 2
    const vs: GuidedVehicle[] = [
      { id: 1, pcu: 1, edge: 0, route: Int32Array.of(1), destNode: 2, lastSwitchS: -Infinity },
    ];
    const r = planReroutes(g, g.t0, new Float64Array(3), vs, 30, 1, 7, cfg({ closedEdges: closed }), PEN);
    expect(r.decisions).toHaveLength(0);
    expect(r.noRoute).toBe(1);
    expect(r.evaluated).toBe(1);
    expect(r.eligible).toBe(0);
  });
});
