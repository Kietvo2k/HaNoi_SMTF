import { ALL_RED_S, DT, LIGHT_GREEN, LIGHT_RED, LIGHT_YELLOW, YELLOW_S } from '../engine/params.ts';

// Máy trạng thái chuyển pha an toàn cho điều khiển tay (spec mục 5.2):
// khi nhóm đang xanh khác nhóm được ép, nhóm đang xanh qua vàng YELLOW_S rồi đỏ toàn phần ALL_RED_S rồi nhóm ép mới xanh.
// Thời hạn ép (durationS) chỉ bắt đầu tính từ lúc nhóm ép bắt đầu xanh; trong lúc chuyển, manualRemainingS trả durationS.
export type LightPhase = 'green' | 'yellow' | 'all-red';

export interface ManualState {
  group: number;      // nhóm được ép
  phase: LightPhase;  // pha của tiến trình ép tay
  phaseT: number;     // thời gian đã ở vàng/đỏ toàn phần của tiến trình (s)
  fromGroup: number;  // nhóm đang xanh/vàng phải nhường
  durationS: number;  // thời hạn ép tính từ lúc nhóm ép xanh (s)
  endS: number;       // thời điểm hết hạn khi phase === 'green' (s)
}

export interface HandoffState {
  group: number; // nhóm vừa được ép xanh, phải qua vàng trước khi trả quyền
  phase: 'yellow' | 'all-red';
  phaseT: number;
}

export interface CurrentDisplay { greenGroup: number; yellowGroup: number } // -1 nếu không có nhóm ở pha đó

export function groupLights(n: number, active: number, phase: 'green' | 'yellow' | 'red'): number[] {
  const out = new Array<number>(n).fill(LIGHT_RED);
  out[active] = phase === 'green' ? LIGHT_GREEN : phase === 'yellow' ? LIGHT_YELLOW : LIGHT_RED;
  return out;
}

const allRed = (n: number): number[] => new Array<number>(n).fill(LIGHT_RED);

/** Bắt đầu ép pha: nhóm đích đang xanh hoặc đang đỏ toàn phần thì xanh ngay; còn lại phải vàng → đỏ → xanh. */
export function startManual(o: { target: number; durationS: number; nowS: number; current: CurrentDisplay }): ManualState {
  const { target, durationS, nowS, current } = o;
  if (current.greenGroup === target || (current.greenGroup < 0 && current.yellowGroup < 0)) {
    return { group: target, phase: 'green', phaseT: 0, fromGroup: target, durationS, endS: nowS + durationS };
  }
  const fromGroup = current.greenGroup >= 0 ? current.greenGroup : current.yellowGroup;
  return { group: target, phase: 'yellow', phaseT: 0, fromGroup, durationS, endS: 0 };
}

/** Một bước của tiến trình ép tay; trả đèn từng nhóm và tự tăng phaseT khi đang vàng/đỏ toàn phần. */
export function stepManual(m: ManualState, t: number, n: number): number[] {
  if (m.phase === 'green') return groupLights(n, m.group, 'green');
  if (m.phase === 'yellow') {
    if (m.phaseT + 1e-9 >= YELLOW_S) {
      m.phase = 'all-red';
      m.phaseT = DT;
      return allRed(n);
    }
    m.phaseT += DT;
    return groupLights(n, m.fromGroup, 'yellow');
  }
  if (m.phaseT + 1e-9 >= ALL_RED_S) {
    m.phase = 'green';
    m.phaseT = 0;
    m.endS = t + m.durationS;
    return groupLights(n, m.group, 'green');
  }
  m.phaseT += DT;
  return allRed(n);
}

/** Đèn hiện tại của tiến trình ép tay (cho view trước/sau update). */
export function manualLights(m: ManualState, n: number): number[] {
  if (m.phase === 'green') return groupLights(n, m.group, 'green');
  if (m.phase === 'yellow') return groupLights(n, m.fromGroup, 'yellow');
  return allRed(n);
}

/** Thời gian ép tay còn lại; trong lúc chuyển pha trả đủ durationS vì hạn tính từ lúc nhóm ép xanh. */
export function manualRemainingS(m: ManualState, t: number): number {
  return m.phase === 'green' ? Math.max(0, m.endS - t) : m.durationS;
}

/** Một bước trả quyền về chế độ sau khi hết hạn tay; trả null khi đã qua vàng + đỏ toàn phần xong. */
export function stepHandoff(h: HandoffState, n: number): number[] | null {
  if (h.phase === 'yellow') {
    if (h.phaseT + 1e-9 >= YELLOW_S) {
      h.phase = 'all-red';
      h.phaseT = DT;
      return allRed(n);
    }
    h.phaseT += DT;
    return groupLights(n, h.group, 'yellow');
  }
  if (h.phaseT + 1e-9 >= ALL_RED_S) return null;
  h.phaseT += DT;
  return allRed(n);
}
