import { lonLatToLocal } from '@smtf/shared';
import { MeshBuilder } from './mesh-builder.ts';
import { addRibbon } from './ribbon.ts';
import { Y } from './roads-mesh.ts';

interface NetNode { id: string; lon: number; lat: number; signal: boolean }
interface NetEdge { to: string; lanes: number; coords: Array<[number, number]> }
export interface NetLite { bbox: number[]; nodes: NetNode[]; edges: NetEdge[] }

/** Vạch dừng trước nút có đèn: mỗi cạnh đi vào nút, một vạch ngang phía bên phải (đi bên phải đường). */
export function buildStopLines(net: NetLite): MeshBuilder {
  const mb = new MeshBuilder();
  const origin = [net.bbox[0]!, net.bbox[1]!] as const;
  const signalIds = new Set(net.nodes.filter((n) => n.signal).map((n) => n.id));
  for (const e of net.edges) {
    if (!signalIds.has(e.to) || e.coords.length < 2) continue;
    const a = lonLatToLocal(origin, e.coords.at(-2)![0], e.coords.at(-2)![1]);
    const b = lonLatToLocal(origin, e.coords.at(-1)![0], e.coords.at(-1)![1]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 12) continue;
    const dx = (b[0] - a[0]) / l;
    const dy = (b[1] - a[1]) / l;
    const rx = dy;
    const ry = -dx;
    const half = e.lanes * 1.6;
    const cx = b[0] - dx * 7 + rx * half;
    const cy = b[1] - dy * 7 + ry * half;
    addRibbon(mb, [[cx - rx * half, cy - ry * half], [cx + rx * half, cy + ry * half]], 0.25, () => Y.marking + 0.01);
  }
  return mb;
}
