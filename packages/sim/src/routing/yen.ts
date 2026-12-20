import { astar, pathCost, type AstarOptions, type RouteSource } from './astar.ts';
import type { RoutingGraph } from './graph.ts';

// Yen k đường ngắn nhất trên đồ thị trạng thái cạnh (ref-m3 mục 5), kèm bước "ảo" cho nguồn nút
// và bước cấm nút gốc để đường nhánh 2, 3 đơn theo nút. Chi phí tính lại bằng C(P) đầy đủ.
export interface KPath { path: Int32Array; cost: number }

const keyOf = (p: ArrayLike<number>): string => Array.from(p).join(',');

function lexLess(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i]! !== b[i]!) return a[i]! < b[i]!;
  }
  return a.length < b.length;
}

function hasPrefix(p: ArrayLike<number>, prefix: readonly number[]): boolean {
  if (p.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (p[i] !== prefix[i]) return false;
  return true;
}

function mergeSets(base: ReadonlySet<number> | undefined, add: ReadonlySet<number>): ReadonlySet<number> {
  if (!base || base.size === 0) return add;
  if (add.size === 0) return base;
  const out = new Set<number>(base);
  for (const x of add) out.add(x);
  return out;
}

function mergeNodes(base: Uint8Array | undefined, add: ReadonlySet<number>, nodeCount: number): Uint8Array {
  if (add.size === 0 && base) return base;
  const out = base ? Uint8Array.from(base) : new Uint8Array(nodeCount);
  for (const n of add) out[n] = 1;
  return out;
}

function compareKPath(a: KPath, b: KPath): number {
  if (a.cost !== b.cost) return a.cost - b.cost;
  return lexLess(a.path, b.path) ? -1 : lexLess(b.path, a.path) ? 1 : 0;
}

export function yenKShortest(
  g: RoutingGraph, src: RouteSource, destNode: number, k: number, o: AstarOptions,
): KPath[] {
  if (!Number.isInteger(k) || k < 1) throw new Error(`Yen: k phải nguyên ≥ 1, nhận ${k}`);
  const E = g.edgeCount;
  const includeFirst = src.kind === 'node';
  const costOf = (path: ArrayLike<number>): number =>
    pathCost(g, path, { edgeCost: o.edgeCost, turnPenalty: o.turnPenalty }, includeFirst);

  const baseOpts: AstarOptions = { ...o, trackExpanded: false };
  const first = astar(g, src, destNode, baseOpts);
  if (!first.found) return [];
  const firstPath = Array.from(first.path);
  const A: KPath[] = [{ path: Int32Array.from(firstPath), cost: costOf(firstPath) }];
  const seen = new Set<string>([keyOf(firstPath)]);
  const candidates: KPath[] = [];

  while (A.length < k) {
    const prev = Array.from(A[A.length - 1]!.path);
    if (prev.length === 0) break;

    // Bước "ảo" cho nguồn nút: gốc rỗng, cấm mọi cạnh đầu tiên của các đường đã có trong A.
    if (src.kind === 'node') {
      const bannedFirst = new Set<number>();
      for (const p of A) if (p.path.length > 0) bannedFirst.add(p.path[0]!);
      const opts: AstarOptions = { ...baseOpts, bannedFirstEdges: mergeSets(o.bannedFirstEdges, bannedFirst) };
      const r = astar(g, src, destNode, opts);
      if (r.found) {
        const cand = Array.from(r.path);
        const key = keyOf(cand);
        if (!seen.has(key)) {
          seen.add(key);
          candidates.push({ path: Int32Array.from(cand), cost: costOf(cand) });
        }
      }
    }

    // Gốc R = (e₀…e_j), cạnh rẽ e_j; bỏ j cuối vì cạnh cuối đã tới đích.
    for (let j = 0; j < prev.length - 1; j++) {
      const root = prev.slice(0, j + 1);
      const spur = root[j]!;
      const bannedMoves = new Set<number>();
      for (const p of A) {
        if (p.path.length > j + 1 && hasPrefix(p.path, root)) {
          bannedMoves.add(spur * E + p.path[j + 1]!);
        }
      }
      const bannedNodesAdd = new Set<number>();
      for (const e of root) bannedNodesAdd.add(g.edgeFrom[e]!);
      const opts: AstarOptions = {
        ...baseOpts,
        bannedMoves: mergeSets(o.bannedMoves, bannedMoves),
        bannedNodes: mergeNodes(o.bannedNodes, bannedNodesAdd, g.nodeCount),
      };
      const r = astar(g, { kind: 'edge', edge: spur }, destNode, opts);
      if (!r.found) continue;
      const cand = [...root, ...Array.from(r.path).slice(1)];
      const key = keyOf(cand);
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ path: Int32Array.from(cand), cost: costOf(cand) });
    }

    if (candidates.length === 0) break;
    candidates.sort(compareKPath);
    A.push(candidates.shift()!);
  }
  return A;
}
