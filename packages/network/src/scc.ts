type Adj = Map<string, string[]>;

function adjacency(nodeIds: readonly string[], edges: ReadonlyArray<{ from: string; to: string }>): [Adj, Adj] {
  const out: Adj = new Map();
  const inn: Adj = new Map();
  for (const id of nodeIds) { out.set(id, []); inn.set(id, []); }
  for (const e of edges) {
    if (!out.has(e.from) || !out.has(e.to)) continue;
    out.get(e.from)!.push(e.to);
    inn.get(e.to)!.push(e.from);
  }
  return [out, inn];
}

function finishOrder(nodeIds: readonly string[], out: Adj): string[] {
  const visited = new Set<string>();
  const order: string[] = [];
  for (const root of nodeIds) {
    if (visited.has(root)) continue;
    visited.add(root);
    const stack: Array<[string, number]> = [[root, 0]];
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      const next = out.get(top[0])![top[1]];
      if (next === undefined) { order.push(top[0]); stack.pop(); continue; }
      top[1] += 1;
      if (!visited.has(next)) { visited.add(next); stack.push([next, 0]); }
    }
  }
  return order;
}

export function largestScc(nodeIds: readonly string[], edges: ReadonlyArray<{ from: string; to: string }>): Set<string> {
  const [out, inn] = adjacency(nodeIds, edges);
  const order = finishOrder(nodeIds, out);
  const comp = new Map<string, number>();
  let best = -1;
  let bestSize = 0;
  let current = 0;
  for (let i = order.length - 1; i >= 0; i--) {
    const root = order[i]!;
    if (comp.has(root)) continue;
    comp.set(root, current);
    const stack = [root];
    let size = 0;
    while (stack.length > 0) {
      const v = stack.pop()!;
      size++;
      for (const u of inn.get(v)!) if (!comp.has(u)) { comp.set(u, current); stack.push(u); }
    }
    if (size > bestSize) { bestSize = size; best = current; }
    current++;
  }
  return new Set(nodeIds.filter((id) => comp.get(id) === best));
}
