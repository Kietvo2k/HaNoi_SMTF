import type { DecisionRecord, NetworkData } from '@smtf/shared';
import { fmtVi } from './fmt.ts';

export type NodeLabel = (nodeId: string) => string;

/** Tên nút suy từ các cạnh kề (NetNode không có tên): ghép hai tên phố khác nhau đầu theo thứ tự chữ cái. */
export function makeNodeLabel(net: NetworkData): NodeLabel {
  const names = new Map<string, Set<string>>();
  for (const e of net.edges) {
    const name = e.name.normalize('NFC').trim();
    if (name === '') continue;
    for (const id of [e.from, e.to]) {
      const set = names.get(id);
      if (set) set.add(name);
      else names.set(id, new Set([name]));
    }
  }
  return (nodeId: string): string => {
    const set = names.get(nodeId);
    if (!set || set.size === 0) return nodeId;
    const sorted = [...set].sort();
    return sorted.length === 1 ? sorted[0]! : `${sorted[0]!} – ${sorted[1]!}`;
  };
}

const lbl = (d: DecisionRecord, nodeLabel: NodeLabel): string => (d.nodeId ? nodeLabel(d.nodeId) : '');

/** Dựng câu tiếng Việt từ chính `factors` đã dùng để quyết định (không tính lại từ nguồn khác). */
export function describeDecision(d: DecisionRecord, nodeLabel: NodeLabel): string {
  const f = d.factors;
  const id = d.vehicleId ?? 0;
  switch (d.code) {
    case 'maxpressure.argmax':
    case 'maxpressure.tie': {
      const a = f.pressureChosen ?? 0;
      const b = f.pressureNext ?? 0;
      if (a > b + 1e-9) return `Nút ${lbl(d, nodeLabel)} chọn pha ${d.choice}: áp lực ${fmtVi(a, 1)} > ${fmtVi(b, 1)}`;
      if (Math.abs(a - b) <= 1e-9) {
        return `Nút ${lbl(d, nodeLabel)} chọn pha ${d.choice}: áp lực ${fmtVi(a, 1)} bằng ${fmtVi(b, 1)} (hoà, chọn theo thứ tự pha)`;
      }
      return `Nút ${lbl(d, nodeLabel)} chọn pha ${d.choice}: áp lực ${fmtVi(a, 1)} không lớn hơn ${fmtVi(b, 1)} (chọn theo ràng buộc)`;
    }
    case 'maxpressure.starvation':
      return `Nút ${lbl(d, nodeLabel)} chọn pha ${d.choice}: hướng chờ ${fmtVi(f.waitS ?? 0, 1)} giây vượt trần ${fmtVi(f.maxWaitS ?? 0, 0)} giây`;
    case 'actuated.mingreen':
      return `Nút ${lbl(d, nodeLabel)} kết thúc xanh pha ${d.choice}: đã xanh ${fmtVi(f.greenS ?? 0, 1)} giây, đủ xanh tối thiểu ${fmtVi(f.minGreenS ?? 0, 1)} giây`;
    case 'actuated.gap':
      return `Nút ${lbl(d, nodeLabel)} kết thúc xanh pha ${d.choice}: đã xanh ${fmtVi(f.greenS ?? 0, 1)} giây, không xe mới trong ${fmtVi(f.gapS ?? 0, 1)} giây`;
    case 'actuated.maxgreen':
      return `Nút ${lbl(d, nodeLabel)} kết thúc xanh pha ${d.choice}: đã xanh ${fmtVi(f.greenS ?? 0, 1)} giây chạm trần ${fmtVi(f.maxGreenS ?? 0, 0)} giây`;
    case 'manual.force':
      return `Nút ${lbl(d, nodeLabel)} ép pha ${d.choice} trong ${fmtVi(f.durationS ?? 0, 1)} giây (điều khiển tay)`;
    case 'reroute.accept':
      return `Xe ${id} đổi đường: chi phí ${fmtVi(f.costNew ?? 0, 1)} giây thấp hơn ${fmtVi(f.costOld ?? 0, 1)} giây (${fmtVi(f.gainPct ?? 0, 1)}%)`;
    case 'reroute.forced':
      return `Xe ${id} buộc đổi đường (cạnh bị đóng): chi phí ${fmtVi(f.costOld ?? 0, 1)} → ${fmtVi(f.costNew ?? 0, 1)} giây`;
    case 'gating.on':
      return `Bật điều tiết vùng: mật độ ${fmtVi(f.k ?? 0, 1)} > 0,7·k_c (${fmtVi(f.threshold ?? 0, 1)})`;
    case 'gating.off':
      return `Tắt điều tiết vùng: mật độ ${fmtVi(f.k ?? 0, 1)} < 0,6·k_c (${fmtVi(f.threshold ?? 0, 1)})`;
    case 'gating.update':
      return `Điều tiết: u = ${fmtVi(f.u ?? 0, 1)} PCU/chu kỳ (mật độ ${fmtVi(f.k ?? 0, 1)}, mục tiêu ${fmtVi(f.kc ?? 0, 1)})`;
    case 'gating.clamp':
      return `Nút ${lbl(d, nodeLabel)}: xanh vào bị nâng lên tối thiểu ${fmtVi(f.applied ?? 0, 1)} giây (cần ${fmtVi(f.raw ?? 0, 1)})`;
    case 'gating.clamp.max':
      return `Nút ${lbl(d, nodeLabel)}: xanh vào bị hạ xuống tối đa ${fmtVi(f.applied ?? 0, 1)} giây (cần ${fmtVi(f.raw ?? 0, 1)})`;
    case 'emergency.spawn':
      return `Xe cứu thương ${id} xuất phát ${d.choice}: dự kiến ${fmtVi(f.estPriorityS ?? 0, 1)} giây có ưu tiên, ${fmtVi(f.estNoPriorityS ?? 0, 1)} giây không ưu tiên`;
    case 'emergency.request':
      return `Nút ${lbl(d, nodeLabel)} chuyển xanh trước xe cứu thương ${id}: còn ${fmtVi(f.etaS ?? 0, 1)} giây tới nút (ngưỡng ${fmtVi(f.tauS ?? 0, 1)})`;
    default:
      return `Quyết định ${d.code}${d.choice ? `: ${d.choice}` : ''}`;
  }
}
