import { lonLatToLocal, type NetNode, type NetworkData, type Origin, type SignalView } from '@smtf/shared';
import { buildTwoWaySet, LANE_WIDTH_M } from './ribbon.ts';

// Trạng thái đèn theo nhóm pha đang hoạt động: 0 đỏ, 1 vàng, 2 xanh (cùng mã của sim/SignalLayer).
export const SIGNAL_STATE_RGB: ReadonlyArray<readonly [number, number, number]> = Object.freeze([
  [220 / 255, 38 / 255, 38 / 255],
  [234 / 255, 179 / 255, 8 / 255],
  [22 / 255, 163 / 255, 74 / 255],
]);

export interface PolePlacement {
  nodeEast: number;
  nodeNorth: number;
  poleEast: number;
  poleNorth: number;
  armAngle: number;
}

/** Trạng thái hiện tại cho từng nút có đèn; chưa có tín hiệu hoặc nhóm sai thì mặc định đỏ (0). */
export function signalStatesByNodeId(nodes: readonly NetNode[], signals: SignalView | null): Map<string, number> {
  const states = new Map<string, number>();
  for (const n of nodes) if (n.signal) states.set(n.id, 0);
  if (!signals) return states;
  for (const ctrl of signals.controllers) {
    const group = ctrl.groups[ctrl.activeGroup];
    const state = group && (group.state === 1 || group.state === 2) ? group.state : 0;
    for (const nodeId of ctrl.nodes) {
      if (states.has(nodeId)) states.set(nodeId, state);
    }
  }
  return states;
}

/** Đặt cột đèn lùi ra góc vỉa hè (giữa khe góc lớn nhất giữa các nhánh vào/ra) ngoài bề rộng đường. */
export function signalPolePositions(network: NetworkData, origin: Origin): Map<string, PolePlacement> {
  const twoWay = buildTwoWaySet(network.edges);
  const dirsByNode = new Map<string, number[]>();
  const spanByNode = new Map<string, number>();

  for (const e of network.edges) {
    if (e.coords.length < 2) continue;
    const span = Math.max(1, e.lanes) * LANE_WIDTH_M * (twoWay.has(e.id) ? 1 : 0.5);
    const add = (nid: string, p0: [number, number], p1: [number, number]) => {
      const a = lonLatToLocal(origin, p0[0], p0[1]);
      const b = lonLatToLocal(origin, p1[0], p1[1]);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const list = dirsByNode.get(nid) ?? [];
      list.push(ang);
      dirsByNode.set(nid, list);
      spanByNode.set(nid, Math.max(spanByNode.get(nid) ?? 0, span));
    };
    add(e.from, e.coords[0]!, e.coords[1]!);
    add(e.to, e.coords[e.coords.length - 1]!, e.coords[e.coords.length - 2]!);
  }

  const out = new Map<string, PolePlacement>();
  for (const n of network.nodes) {
    if (!n.signal) continue;
    const [nodeEast, nodeNorth] = lonLatToLocal(origin, n.lon, n.lat);
    const angles = (dirsByNode.get(n.id) ?? []).slice().sort((a, b) => a - b);
    let poleAng = Math.PI / 4;
    if (angles.length === 1) {
      poleAng = angles[0]! - Math.PI / 2;
    } else if (angles.length >= 2) {
      let bestGap = -1;
      for (let i = 0; i < angles.length; i++) {
        const a = angles[i]!;
        const b = i + 1 < angles.length ? angles[i + 1]! : angles[0]! + Math.PI * 2;
        const gap = b - a;
        if (gap > bestGap) {
          bestGap = gap;
          poleAng = a + gap / 2;
        }
      }
    }
    const dist = Math.min(14, (spanByNode.get(n.id) ?? LANE_WIDTH_M) + 1.8);
    const poleEast = nodeEast + Math.cos(poleAng) * dist;
    const poleNorth = nodeNorth + Math.sin(poleAng) * dist;
    out.set(n.id, { nodeEast, nodeNorth, poleEast, poleNorth, armAngle: poleAng + Math.PI });
  }
  return out;
}
