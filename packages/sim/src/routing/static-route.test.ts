import { describe, expect, it } from 'vitest';
import { addRoute, createRouteTable, reclaimRoutes, type Route } from './static-route.ts';

const route = (a: number, b: number): Route => ({ edges: Int32Array.of(a, b), moves: Int32Array.of(a) });

describe('bảng tuyến và thu hồi tuyến động', () => {
  it('thu hồi khoá rr:/fr:/init: không còn xe dùng, giữ tuyến tĩnh và tái dùng chỉ số trống', () => {
    const t = createRouteTable();
    const stat = addRoute(t, 'e0>e9', route(0, 9));
    const d1 = addRoute(t, 'init:1', route(1, 2));
    const d2 = addRoute(t, 'rr:1:2', route(2, 3));
    const d3 = addRoute(t, 'fr:1:3', route(3, 4));
    expect(t.list).toHaveLength(4);

    // Chỉ tuyến tĩnh còn dùng: thu hồi đủ 3 tuyến động.
    expect(reclaimRoutes(t, new Set([stat]))).toBe(3);
    expect(t.byKey.get('e0>e9')).toBe(stat);
    expect(t.byKey.has('init:1')).toBe(false);
    expect(t.byKey.has('rr:1:2')).toBe(false);
    expect(t.byKey.has('fr:1:3')).toBe(false);

    // Tuyến mới lấy lại đúng các chỉ số trống, không nới dài mảng.
    const n1 = addRoute(t, 'init:2', route(4, 5));
    const n2 = addRoute(t, 'rr:2:2', route(5, 6));
    expect([d1, d2, d3]).toContain(n1);
    expect([d1, d2, d3]).toContain(n2);
    expect(n1).not.toBe(n2);
    expect(t.list).toHaveLength(4);

    // Tuyến còn xe dùng thì không thu hồi; tuyến không còn xe dùng bị thu hồi.
    expect(reclaimRoutes(t, new Set([stat, n1]))).toBe(1);
    expect([...t.byKey.values()].sort((a, b) => a - b)).toEqual([stat, n1].sort((a, b) => a - b));
    expect(reclaimRoutes(t, new Set([stat, n1]))).toBe(0);
    expect(t.byKey.has('rr:2:2')).toBe(false);
  });

  it('cùng khoá trả lại chỉ số cũ, không tạo bản sao', () => {
    const t = createRouteTable();
    const a = addRoute(t, 'x', route(0, 1));
    const b = addRoute(t, 'x', route(2, 3));
    expect(b).toBe(a);
    expect(t.list).toHaveLength(1);
  });
});
