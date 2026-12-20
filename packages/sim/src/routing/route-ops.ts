import type { RoutingGraph } from './graph.ts';
import { movementBetween } from './astar.ts';
import type { Route } from './static-route.ts';

// Chuyển đường A* (dãy chỉ số cạnh) thành Route của engine, và ghép phần đầu tuyến cũ
// với phần đuôi mới khi xe đổi đường giữa hành trình.
export function routeFromPath(g: RoutingGraph, path: ArrayLike<number>): Route {
  const n = path.length;
  if (n === 0) throw new Error('routeFromPath: đường rỗng');
  const edges = Int32Array.from(path);
  const moves = new Int32Array(Math.max(0, n - 1));
  for (let k = 1; k < n; k++) {
    const m = movementBetween(g, path[k - 1]!, path[k]!);
    if (m < 0) throw new Error(`routeFromPath: không có Movement từ cạnh ${path[k - 1]} tới cạnh ${path[k]}`);
    moves[k - 1] = m;
  }
  return { edges, moves };
}

/** Tuyến mới = tiền tố tuyến cũ tới cạnh hiện tại (bước `step`) + đuôi `tail` (bắt đầu bằng cạnh hiện tại). */
export function patchRoute(g: RoutingGraph, oldRoute: Route, step: number, tail: ArrayLike<number>): Route {
  if (step < 0 || step >= oldRoute.edges.length) throw new Error(`patchRoute: bước ${step} ngoài tuyến`);
  if (tail.length === 0) throw new Error('patchRoute: đuôi đường rỗng');
  const cur = oldRoute.edges[step]!;
  if (tail[0] !== cur) throw new Error(`patchRoute: đuôi bắt đầu bằng cạnh ${tail[0]}, cần cạnh hiện tại ${cur}`);
  const prefixLen = step + 1;
  const edges = new Int32Array(prefixLen + tail.length - 1);
  edges.set(oldRoute.edges.subarray(0, prefixLen), 0);
  for (let k = 1; k < tail.length; k++) edges[prefixLen + k - 1] = tail[k]!;
  const moves = new Int32Array(edges.length - 1);
  moves.set(oldRoute.moves.subarray(0, step), 0);
  for (let k = 1; k < tail.length; k++) {
    const m = movementBetween(g, tail[k - 1]!, tail[k]!);
    if (m < 0) throw new Error(`patchRoute: không có Movement từ cạnh ${tail[k - 1]} tới cạnh ${tail[k]}`);
    moves[step + k - 1] = m;
  }
  return { edges, moves };
}
