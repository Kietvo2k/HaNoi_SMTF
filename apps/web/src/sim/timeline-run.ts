import type { SimCommand } from '@smtf/shared';

// Mô phỏng luôn chạy; người dùng chỉ chọn buổi và giờ. Tới trước thì chạy nhanh, lùi lại thì nạp lại cùng kịch bản, cùng
// seed rồi chạy nhanh tới giờ đó: mô phỏng tất định nên cùng một giờ luôn ra cùng một cảnh.
export interface Slot { id: string; label: string; startS: number; spanS: number; situationOnly?: boolean }
const HOUR = 3600;
export const SLOTS: readonly Slot[] = Object.freeze([
  { id: 'sang-cao-diem', label: 'Sáng cao điểm', startS: 7 * HOUR, spanS: HOUR },
  { id: 'trua', label: 'Trưa', startS: 11 * HOUR, spanS: HOUR },
  { id: 'toi-cuoi-tuan', label: 'Tối cuối tuần', startS: 19 * HOUR, spanS: HOUR },
  { id: 'cao-diem-tang-dan', label: 'Sáng quá đông', startS: 7 * HOUR, spanS: HOUR, situationOnly: true },
]);
export const slotOf = (scenarioId: string): Slot => SLOTS.find((s) => s.id === scenarioId) ?? SLOTS[0]!;
export const USER_SEED = 1;

const STEP_S = 0.5;
const CHUNK = 50; // 25 giây mô phỏng mỗi lệnh: client bỏ cuộc sau 5 s/lệnh, lúc đông xe máy bận vẫn kịp

export interface SeekState { slotId: string; targetS: number; progress: number }
export interface RunnerDeps {
  send(cmd: SimCommand): Promise<void>;
  now(): { scenarioId: string; simTimeS: number };
  /** Lệnh dựng lại lựa chọn hiện tại (chế độ đèn, điều phối) sau khi nạp lại kịch bản. */
  settings(): SimCommand[];
  onSeek(s: SeekState | null): void;
  onError(e: unknown): void;
}
export interface TimelineRunner { go(slotId: string, targetS: number): Promise<void> }

export function createTimelineRunner(d: RunnerDeps): TimelineRunner {
  let latest = 0;
  return {
    async go(slotId, targetS) {
      const mine = ++latest;
      const stale = (): boolean => mine !== latest;
      d.onSeek({ slotId, targetS, progress: 0 });
      try {
        await d.send({ type: 'pause' });
        if (stale()) return;
        let { scenarioId, simTimeS: at } = d.now();
        if (scenarioId !== slotId || targetS < at) {
          const keep = d.settings();
          for (const cmd of [{ type: 'setScenario', scenarioId: slotId, seed: USER_SEED } as const, ...keep]) {
            await d.send(cmd);
            if (stale()) return;
          }
          scenarioId = slotId;
          at = 0;
        }
        const from = at;
        while (targetS - at >= STEP_S) {
          const count = Math.min(CHUNK, Math.floor((targetS - at) / STEP_S));
          await d.send({ type: 'step', count });
          if (stale()) return;
          at += count * STEP_S;
          d.onSeek({ slotId, targetS, progress: (at - from) / (targetS - from) });
        }
        await d.send({ type: 'play' });
      } catch (e) {
        if (!stale()) d.onError(e);
      } finally {
        if (!stale()) d.onSeek(null);
      }
    },
  };
}

/** Giờ trong ngày dạng 7:05 hoặc 7:05:30. */
export function clock(slot: Slot, simTimeS: number, seconds = false): string {
  const t = Math.floor(slot.startS + simTimeS);
  const two = (n: number): string => String(n).padStart(2, '0');
  const hm = `${Math.floor(t / HOUR)}:${two(Math.floor((t % HOUR) / 60))}`;
  return seconds ? `${hm}:${two(t % 60)}` : hm;
}
