import { describe, expect, it } from 'vitest';
import { addRoute, createRouteTable, extractRoute, routeTree } from '../routing/static-route.ts';
import { makeGridNetwork } from '../testing/grid-network.ts';
import { compileNetwork } from './network.ts';
import { CLS_CAR, LIGHT_GREEN } from './params.ts';
import { placeVehicle } from './spawner.ts';
import { createState } from './state.ts';
import { stepSim } from './step.ts';
import { cornerSpeed } from './turn-speed.ts';

describe('giảm tốc khi rẽ', () => {
  it('đi thẳng không giảm; rẽ phải 90° chậm hơn rẽ trái, càng gắt càng chậm', () => {
    expect(cornerSpeed([-5, 0], [0, 0], [5, 0.5])).toBe(Infinity);
    const right = cornerSpeed([-5, 0], [0, 0], [0, -5]);
    const left = cornerSpeed([-5, 0], [0, 0], [0, 5]);
    expect(right).toBeGreaterThan(3);
    expect(right).toBeLessThan(5);
    expect(left).toBeGreaterThan(right);
    expect(cornerSpeed([-5, 0], [0, 0], [-4, 3])).toBeLessThan(left);
  });

  it('ô tô 50 km/h phanh dần trước nút, qua nút ở tốc độ rẽ, không phanh gấp', () => {
    const sn = compileNetwork(makeGridNetwork({ cols: 2, rows: 2, blockM: 100, lanes: 1, speedKmh: 50, signals: false }));
    const routes = createRouteTable();
    const m = Array.from(sn.moveTurn, (t, i) => ({ t, i })).find(({ t, i }) => t === 'right' && !sn.nodeBoundary[sn.edgeFrom[sn.moveTo[i]!]!] && sn.nodeBoundary[sn.edgeFrom[sn.moveFrom[i]!]!])!;
    const [from, to] = [sn.moveFrom[m.i]!, sn.moveTo[m.i]!];
    const route = addRoute(routes, 're', extractRoute(sn, routeTree(sn, from, new Uint8Array(sn.edgeIds.length)), to)!);
    const st = createState(sn, 1, 0);
    const green = new Uint8Array(sn.movementIds.length).fill(LIGHT_GREEN);
    const i = placeVehicle(st, { id: 1, cls: CLS_CAR, route, step: 0, edge: from, lane: sn.edgeLaneStart[from]!, sub: -1, pos: 5, speed: 13, v0f: 1, spawnT: 0 });
    st.spawned++;
    let last = 13;
    let hardest = 0;
    while (st.store.edge[i] === from) {
      stepSim(sn, st, routes, green);
      hardest = Math.max(hardest, (last - st.store.speed[i]!) / 0.5);
      last = st.store.speed[i]!;
    }
    expect(last).toBeLessThan(sn.moveSpeed[m.i]! + 1.5);
    expect(hardest).toBeLessThan(4.5); // phanh gấp là từ 6 trở lên
  });
});
