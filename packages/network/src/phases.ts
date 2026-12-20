import type { Movement, NetEdge, NetNode, Phase } from '@smtf/shared';
import { arrivalBearing } from './movements.ts';

// Độ lệch trục (0–90°) giữa hai hướng, coi hai hướng ngược nhau là cùng trục.
const axisDiff = (a: number, b: number): number => {
  const d = Math.abs((((a - b) % 180) + 180) % 180);
  return Math.min(d, 180 - d);
};

export function buildPhases(nodes: readonly NetNode[], edges: readonly NetEdge[], movements: readonly Movement[]): Phase[] {
  const edgeById = new Map(edges.map((e) => [e.id, e]));
  const byNode = new Map<string, Movement[]>();
  for (const m of movements) byNode.set(m.node, [...(byNode.get(m.node) ?? []), m]);
  const phases: Phase[] = [];
  for (const n of nodes) {
    const ms = byNode.get(n.id) ?? [];
    if (!n.signal || ms.length === 0) continue;
    const bearingOf = (m: Movement): number => arrivalBearing(edgeById.get(m.fromEdge)!);
    const ref = bearingOf(ms[0]!);
    const a = ms.filter((m) => axisDiff(bearingOf(m), ref) < 45).map((m) => m.id);
    const b = ms.filter((m) => axisDiff(bearingOf(m), ref) >= 45).map((m) => m.id);
    phases.push({ id: `${n.id}:A`, node: n.id, movements: a });
    if (b.length > 0) phases.push({ id: `${n.id}:B`, node: n.id, movements: b });
  }
  return phases;
}
