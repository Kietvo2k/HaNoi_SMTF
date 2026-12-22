import { loadNetwork } from '@smtf/network';
import { lonLatToLocal, type SignalControllerView } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import networkJson from '../../../../data/hoan-kiem/network.json';
import { buildRoadMap, edgeAt } from '../city3d/road-map.ts';
import { buildJunctions, compass, countApproaches, explainNow, incomingVehicles, phaseStreets, whoDecides } from './model.ts';
import { depthOf, junctionCamera, projectPolygon, vehicleSolid } from './projection.ts';

const net = loadNetwork(networkJson as unknown);
const roads = buildRoadMap(net);
const origin = [net.bbox[0], net.bbox[1]] as const;
const toLocal = (lon: number, lat: number) => lonLatToLocal(origin, lon, lat);
const signalNodes = net.nodes.filter((n) => n.signal).map((n) => ({ id: `c:${n.id}`, nodes: [n.id] }));
const all = buildJunctions(net, roads, toLocal, signalNodes);

describe('mô hình giao lộ', () => {
  it('có mọi nút đèn và cả ngã ba, ngã tư không đèn; giao lộ nào cũng có hướng vào', () => {
    expect(all.filter((j) => j.signal)).toHaveLength(signalNodes.length);
    expect(all.filter((j) => !j.signal).length).toBeGreaterThan(20);
    for (const j of all) expect(j.approaches.length, j.name).toBeGreaterThan(0);
  });

  it('đếm xe đang tới và đang chờ đúng hướng, bỏ xe ở xa', () => {
    const j = all.find((q) => q.approaches.some((a) => roads.byId.get(a.edgeId)!.length > 100))!;
    const a = j.approaches.find((q) => roads.byId.get(q.edgeId)!.length > 100)!;
    const e = roads.byId.get(a.edgeId)!;
    const car = (s: number, speed: number, cls: number) => {
      const p = edgeAt(e, s);
      return [s, p.x, p.y, Math.atan2(p.hy, p.hx), cls, speed];
    };
    const buf = Float32Array.from([car(e.length - 5, 0, 1), car(e.length - 20, 6, 0), car(e.length - 95, 6, 0)].flat());
    expect(countApproaches(j, roads, { buf, count: 3 }).get(a.edgeId)).toEqual({ total: 2, waiting: 1, byClass: [1, 1, 0] });
    const list = incomingVehicles(j, roads, { buf, count: 3 });
    expect(list[0]!.distM).toBeLessThanOrEqual(list[1]!.distM);
    expect(list).toHaveLength(2); // khung camera khớp số đếm
  });

  it('hướng la bàn và tên phố của pha', () => {
    expect([compass(1, 0), compass(0, 1), compass(-1, -1)]).toEqual(['Đông', 'Bắc', 'Tây Nam']);
    expect(phaseStreets(net, [net.phases[0]!.id]).length).toBeGreaterThan(3);
  });

  it('câu giải thích nêu đúng số áp lực mà bộ chọn pha dùng', () => {
    const c = {
      id: 'c', nodes: [], cycleS: 60, offsetS: 0, greensS: [], activeGroup: 0, manualRemainingS: null,
      groups: [{ phaseIds: [], state: 2, pressure: 12.3, waitS: 0 }, { phaseIds: [], state: 0, pressure: 4, waitS: 9 }],
    } satisfies SignalControllerView;
    expect(explainNow('max-pressure', c, ['Tràng Tiền', 'Hàng Bài'])).toBe('Tràng Tiền đang được đi: áp lực 12,3, cao hơn Hàng Bài (4,0).');
    expect(whoDecides('max-pressure', c)).toBe('AI đang quyết định');
    expect(whoDecides('fixed', c)).not.toContain('AI');
    expect(whoDecides('max-pressure', { manualRemainingS: 4 })).toContain('ép tay');
    const low = { ...c, groups: c.groups.map((g, i) => ({ ...g, pressure: i * 2 })) };
    expect(explainNow('max-pressure', low, ['Tràng Tiền', 'Hàng Bài'])).toContain('ít nhất 7 giây');
    const even = { ...c, groups: c.groups.map((g) => ({ ...g, pressure: 0.01 })) };
    expect(explainNow('max-pressure', even, ['Tràng Tiền', 'Hàng Bài'])).toContain('ngang với Hàng Bài');
    expect(explainNow('fixed', c, ['Tràng Tiền', 'Hàng Bài'])).toContain('giờ đặt sẵn');
  });
});

describe('camera giao lộ', () => {
  const cam = junctionCamera(0, 0, [0, 1], 360, 220);
  it('tâm nút nằm trong khung, hướng nhìn ở phía trên khung', () => {
    const at = (x: number, y: number) => projectPolygon(cam, [[x, y, 0], [x + 0.1, y, 0], [x, y + 0.1, 0]])[0]!;
    const c = at(0, 0);
    expect(c[0]).toBeCloseTo(180, 0);
    expect(c[1]).toBeGreaterThan(110);
    expect(at(0, 40)[1]).toBeLessThan(c[1]);
    expect(at(10, 0)[0]).toBeGreaterThan(c[0]);
  });

  it('khung nhận diện ôm trọn khối xe; xe sau máy ảnh thì bỏ', () => {
    const s = vehicleSolid(cam, 0, 10, -Math.PI / 2, [4.4, 1.8, 1.5])!;
    for (const f of s.faces) for (const [x, y] of f.pts) {
      expect(x).toBeGreaterThanOrEqual(s.box[0] - 1e-6);
      expect(y).toBeLessThanOrEqual(s.box[3] + 1e-6);
    }
    expect(s.faces.length).toBeGreaterThanOrEqual(2);
    expect(depthOf(cam, [0, -80, 0])).toBeLessThan(0);
    expect(vehicleSolid(cam, 0, -80, 0, [4.4, 1.8, 1.5])).toBeNull();
  });
});
