import { ALL_RED_S, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, YELLOW_S } from '../engine/params.ts';
import type { SignalController } from './cluster.ts';
import type { FixedPlan } from './fixed-plan.ts';
import { groupStateAt } from './fixed-plan.ts';
import { groupLights } from './manual.ts';

// Chuyển pha an toàn khi kế hoạch xanh gating đổi giữa chu kỳ: nhóm đang xanh/vàng phải qua vàng
// YELLOW_S rồi đỏ toàn phần ALL_RED_S trước khi kế hoạch mới có hiệu lực (tránh xanh→đỏ trực tiếp).
interface GateSwitch { fromGroup: number; startT: number }

export class GatingSwitchTracker {
  private readonly trans = new Map<number, GateSwitch>();
  private readonly lastGs: Array<number[] | null>;

  constructor(controllerCount: number) {
    this.lastGs = Array.from({ length: controllerCount }, () => null);
  }

  /** Lưu đèn hiển thị của bước vừa chạy để phát hiện chuyển pha không an toàn ở lần đổi kế hoạch kế tiếp. */
  recordLast(ci: number, gs: readonly number[]): void {
    this.lastGs[ci] = gs.slice();
  }

  /** Đèn của bước chuyển tiếp đang chạy (vàng → đỏ toàn phần); null nếu không có. */
  lights(ci: number, t: number, n: number): number[] | null {
    const tr = this.trans.get(ci);
    if (!tr) return null;
    const el = t - tr.startT;
    if (el + 1e-9 < YELLOW_S) return groupLights(n, tr.fromGroup, 'yellow');
    if (el + 1e-9 < YELLOW_S + ALL_RED_S) return new Array<number>(n).fill(LIGHT_RED);
    return null;
  }

  /** Ghi nhận đổi kế hoạch gating cho bộ điều khiển ci; mở chuyển tiếp nếu đổi thẳng sẽ cắt xanh→đỏ. */
  noteChange(ci: number, ctrls: readonly SignalController[], newPlan: FixedPlan | undefined, t: number): void {
    const n = ctrls[ci]!.groups.length;
    const prevGs = this.lastGs[ci];
    if (n <= 1 || !prevGs) return;
    const pg = prevGs.indexOf(LIGHT_GREEN);
    const py = prevGs.indexOf(LIGHT_YELLOW);
    let from = -1;
    let unsafe = false;
    if (pg >= 0) {
      from = pg;
      if (!newPlan) unsafe = true;
      else {
        const ng = ctrls[ci]!.groups.map((_, g) => groupStateAt(newPlan, g, t));
        unsafe = ng[pg] !== LIGHT_GREEN && ng[pg] !== LIGHT_YELLOW;
      }
    } else if (py >= 0) {
      from = py;
      if (!newPlan) unsafe = true;
      else {
        const ng = ctrls[ci]!.groups.map((_, g) => groupStateAt(newPlan, g, t));
        unsafe = !ng.every((s) => s === LIGHT_RED) && ng[py] !== LIGHT_YELLOW;
      }
    }
    if (unsafe && from >= 0) this.trans.set(ci, { fromGroup: from, startT: t });
    else this.trans.delete(ci);
  }

  /** Một bước chuyển tiếp trong update; hết thời gian thì xoá và trả null để dùng đèn bình thường. */
  step(ci: number, t: number, n: number): number[] | null {
    const tr = this.trans.get(ci);
    if (!tr) return null;
    if (t - tr.startT + 1e-9 >= YELLOW_S + ALL_RED_S) {
      this.trans.delete(ci);
      return null;
    }
    return this.lights(ci, t, n);
  }
}
