import type { Frame } from './frames.ts';

// Con trỏ phát theo giờ mô phỏng. Ảnh chụp tới không đều (Worker bận, trình duyệt hoãn hẹn giờ) nên nếu nội suy theo
// lúc nhận ảnh thì xe đứng khựng rồi nhảy. Ở đây xe được vẽ trễ hơn ảnh mới nhất một nhịp, con trỏ chạy đều theo
// tốc độ đo được và chỉ hiệu chỉnh dần, nên ảnh tới sớm hay muộn vài chục ms không lộ ra.
export interface PlayClock { sim: number; at: number; started: boolean }

const JITTER_MS = 120;        // dự phòng ảnh tới trễ
const CORRECT_MS = 800;       // hằng số thời gian kéo con trỏ về đúng nhịp
const GAP_RESET_MS = 1500;    // ngừng lâu hơn mức này coi như vừa tạm dừng/nạp lại
const JUMP_RESET_S = 5;       // nhảy giờ mô phỏng (tua) thì không vẽ xe trượt qua

export const newClock = (): PlayClock => ({ sim: 0, at: 0, started: false });

export function resetsPlayback(last: Frame, f: Frame): boolean {
  const d = f.simTimeS - last.simTimeS;
  return d <= 0 || d > JUMP_RESET_S || f.receivedAt - last.receivedAt > GAP_RESET_MS;
}

export function playhead(q: readonly Frame[], c: PlayClock, now: number): { prev: Frame; curr: Frame; t: number } {
  const first = q[0]!;
  const last = q[q.length - 1]!;
  const rate = (last.simTimeS - first.simTimeS) / Math.max(1, last.receivedAt - first.receivedAt); // giây mô phỏng / ms
  let gap = 0;
  for (let i = 1; i < q.length; i++) gap = Math.max(gap, q[i]!.simTimeS - q[i - 1]!.simTimeS);
  const target = last.simTimeS + rate * (now - last.receivedAt) - gap - rate * JITTER_MS;
  if (!c.started || Math.abs(target - c.sim) > 4 * gap + 1) {
    c.sim = target;
    c.started = true;
  } else {
    const dt = Math.max(0, now - c.at);
    const next = c.sim + rate * dt;
    c.sim = Math.max(c.sim, next + (target - next) * (1 - Math.exp(-dt / CORRECT_MS))); // không bao giờ lùi
  }
  c.sim = Math.min(last.simTimeS, Math.max(first.simTimeS, c.sim));
  c.at = now;
  let i = 1;
  while (i < q.length - 1 && q[i]!.simTimeS < c.sim) i++;
  const prev = q[i - 1]!;
  const curr = q[i]!;
  return { prev, curr, t: Math.min(1, Math.max(0, (c.sim - prev.simTimeS) / (curr.simTimeS - prev.simTimeS))) };
}
