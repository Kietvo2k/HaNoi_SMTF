import type { SignalController } from './cluster.ts';
import type { FixedPlan } from './fixed-plan.ts';

// Trạng thái yêu cầu kế hoạch xanh gating từ control/gating.ts; áp ở ranh giới chu kỳ đèn gần nhất
// để không cắt ngang pha đang chạy. Kế hoạch mới giữ nguyên chu kỳ và offset của kế hoạch cơ sở.
export interface GatingPlansState {
  req: Map<string, number[]> | null | undefined; // undefined = không có yêu cầu chờ; null = xoá
  applyAt: number;
  active: Map<number, FixedPlan>;
}

export const createGatingPlansState = (): GatingPlansState => ({ req: undefined, applyAt: Infinity, active: new Map() });

export function requestGatingPlans(gs: GatingPlansState, next: ReadonlyMap<string, number[]> | null): void {
  gs.req = next === null ? null : new Map(Array.from(next, ([k, v]) => [k, [...v]]));
  gs.applyAt = Infinity;
}

/** Gọi đầu mỗi bước; trả danh sách bộ điều khiển vừa đổi kế hoạch để runtime khởi động lại máy trạng thái. */
export function applyGatingPlans(
  gs: GatingPlansState, t: number, ctrls: readonly SignalController[], plans: readonly FixedPlan[],
): number[] | null {
  if (gs.req === undefined) return null;
  if (gs.applyAt === Infinity) {
    let wait = Infinity;
    plans.forEach((p) => {
      const tc = (((t + p.offsetS) % p.cycleS) + p.cycleS) % p.cycleS;
      const w = tc < 1e-9 ? 0 : p.cycleS - tc;
      if (w < wait) wait = w;
    });
    gs.applyAt = t + wait;
  }
  if (t + 1e-9 < gs.applyAt) return null;
  const changed = new Set(gs.active.keys());
  gs.active.clear();
  if (gs.req !== null) {
    for (const [cid, greens] of gs.req) {
      const ci = ctrls.findIndex((c) => c.id === cid);
      if (ci < 0) throw new Error(`gating: không có bộ điều khiển ${cid}`);
      const base = plans[ci]!;
      if (greens.length !== ctrls[ci]!.groups.length) throw new Error(`gating: số nhóm xanh của ${cid} không khớp`);
      for (const g of greens) {
        if (!Number.isFinite(g) || g < 0) throw new Error(`gating: thời lượng xanh không hợp lệ ở ${cid}: ${g}`);
      }
      gs.active.set(ci, { ...base, greensS: [...greens] });
      changed.add(ci);
    }
  }
  gs.req = undefined;
  gs.applyAt = Infinity;
  return [...changed];
}
