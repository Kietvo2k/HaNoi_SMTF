import type { SimCommand } from '@smtf/shared';
import { describe, expect, it } from 'vitest';
import { clock, createTimelineRunner, slotOf, type SeekState } from './timeline-run.ts';

function rig(scenarioId: string, simTimeS: number) {
  const st = { scenarioId, simTimeS };
  const sent: SimCommand[] = [];
  const seeks: Array<SeekState | null> = [];
  const runner = createTimelineRunner({
    async send(cmd) {
      sent.push(cmd);
      await Promise.resolve();
      if (cmd.type === 'setScenario') { st.scenarioId = cmd.scenarioId; st.simTimeS = 0; }
      if (cmd.type === 'step') st.simTimeS += cmd.count * 0.5;
    },
    now: () => ({ ...st }),
    settings: () => [{ type: 'setSignalMode', mode: 'max-pressure' }],
    onSeek: (s) => seeks.push(s),
    onError: (e) => { throw e; },
  });
  return { st, sent, seeks, runner };
}

describe('chọn dòng thời gian', () => {
  it('tới trước: không nạp lại, chạy nhanh tới đúng giờ rồi tự chạy tiếp', async () => {
    const r = rig('trua', 100);
    await r.runner.go('trua', 400);
    expect(r.sent.some((c) => c.type === 'setScenario')).toBe(false);
    expect(r.st.simTimeS).toBe(400);
    expect(r.sent.at(-1)).toEqual({ type: 'play' });
    expect(r.seeks.at(-1)).toBeNull();
  });

  it('lùi lại hoặc đổi buổi: nạp lại đúng seed, giữ chế độ đèn đang chọn', async () => {
    const r = rig('trua', 900);
    await r.runner.go('trua', 60);
    expect(r.sent.slice(1, 3)).toEqual([
      { type: 'setScenario', scenarioId: 'trua', seed: 1 }, { type: 'setSignalMode', mode: 'max-pressure' },
    ]);
    expect(r.st.simTimeS).toBe(60);
  });

  it('chọn liên tiếp: lần chọn sau thắng, lần trước dừng và không phát lại', async () => {
    const r = rig('trua', 0);
    await Promise.all([r.runner.go('trua', 2000), r.runner.go('sang-cao-diem', 100)]);
    expect(r.st).toEqual({ scenarioId: 'sang-cao-diem', simTimeS: 100 });
    expect(r.sent.filter((c) => c.type === 'play')).toHaveLength(1);
  });

  it('đồng hồ theo giờ của buổi', () => {
    expect(clock(slotOf('sang-cao-diem'), 725)).toBe('7:12');
    expect(clock(slotOf('toi-cuoi-tuan'), 5, true)).toBe('19:00:05');
  });
});
