import type { NetNode, SignalView } from '@smtf/shared';

// Trạng thái đèn theo nhóm pha đang hoạt động: 0 đỏ, 1 vàng, 2 xanh (cùng mã của sim/SignalLayer).
export const SIGNAL_STATE_RGB: ReadonlyArray<readonly [number, number, number]> = Object.freeze([
  [220 / 255, 38 / 255, 38 / 255],
  [234 / 255, 179 / 255, 8 / 255],
  [22 / 255, 163 / 255, 74 / 255],
]);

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
