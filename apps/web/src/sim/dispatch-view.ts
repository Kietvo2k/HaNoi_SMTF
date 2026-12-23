import type { MfdView } from '@smtf/shared';
import { fmtSo } from './format.ts';

// Diễn giải số liệu điều phối vùng (MFD + PI) thành lời cho người xem không chuyên. Hàm thuần, không React.
export type DispatchTone = 'off' | 'watch' | 'active' | 'over';
export interface DispatchStatus { tone: DispatchTone; title: string; detail: string }

export const ON_RATIO = 0.7;    // khớp ngưỡng bật trong packages/sim/src/control/gating.ts
const OVER_RATIO = 1.1;         // quá 10% trên mức tốt nhất thì coi là quá tải (cùng ngưỡng tiêu chí M5)
export const METER_CYCLE_S = 30;

export function dispatchStatus(m: Pick<MfdView, 'k' | 'kc' | 'active' | 'enabled'>, gates: number): DispatchStatus {
  if (!m.enabled) return { tone: 'off', title: 'Đã tắt', detail: 'Xe vào trung tâm tự do, không bị giữ ở lối vào.' };
  if (!m.active) {
    return {
      tone: 'watch', title: 'Đang theo dõi',
      detail: 'Trung tâm còn thông. Khi quá đông, AI sẽ giữ bớt xe ở các lối vào.',
    };
  }
  if (m.k > OVER_RATIO * m.kc) {
    return {
      tone: 'over', title: 'Đang điều phối, trung tâm quá tải',
      detail: `Xe đông gấp ${fmtSo(m.k / m.kc, 1)} lần mức đường chịu tốt. Đang giữ bớt xe ở ${gates} lối vào.`,
    };
  }
  return { tone: 'active', title: 'Đang điều phối', detail: `Đang giữ bớt xe ở ${gates} lối vào để trung tâm không kẹt.` };
}

/** Vị trí (%) của mật độ và các mốc trên thanh đo; thang tự giãn khi mật độ rất cao. */
export function gaugeOf(k: number, kc: number): { fill: number; on: number; target: number } {
  const max = Math.max(2 * kc, k * 1.05);
  const pct = (x: number): number => Math.min(100, Math.max(0, (x / max) * 100));
  return { fill: pct(k), on: pct(ON_RATIO * kc), target: pct(kc) };
}

export interface GateRow { id: string; name: string; greenS: number; cycleS: number | null; open: boolean | null }

/** Danh sách lối vào đang bị điều phối, lối bị siết nhất đứng trước; tên trùng được đánh số. */
export function gateRows(m: MfdView, nameOf: (id: string) => string): GateRow[] {
  if (!m.active) return [];
  const rows: GateRow[] = [
    ...Object.entries(m.greenByNode ?? {}).map(([id, greenS]) => ({ id, name: nameOf(id), greenS, cycleS: null, open: null })),
    ...Object.entries(m.meterGreenS ?? {}).map(([id, greenS]) => ({
      id, name: nameOf(id), greenS, cycleS: METER_CYCLE_S, open: m.meterOpen?.[id] ?? null,
    })),
  ];
  const seen = new Map<string, number>();
  for (const r of rows) {
    const n = (seen.get(r.name) ?? 0) + 1;
    seen.set(r.name, n);
    if (n > 1) r.name = `${r.name} (${n})`;
  }
  return rows.sort((a, b) => a.greenS - b.greenS || a.id.localeCompare(b.id));
}
