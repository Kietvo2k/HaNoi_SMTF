import type { SimCommand } from '@smtf/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtSo } from './format.ts';
import { simStore, useSimStore } from './store.ts';
import { clock, createTimelineRunner, slotOf, SLOTS, type SeekState } from './timeline-run.ts';

interface Props { send: (cmd: SimCommand) => Promise<void>; autoLoop: boolean; onPick(): void }

// Dòng thời gian: thứ duy nhất người dùng điều khiển. Mô phỏng tự chạy; kéo hoặc chọn buổi để tới giờ muốn xem.
export function Timeline({ send, autoLoop, onPick }: Props) {
  const scenarioId = useSimStore((s) => s.scenario?.id ?? '');
  const timeS = useSimStore((s) => s.stats?.simTimeS ?? 0);
  const [seek, setSeek] = useState<SeekState | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const range = useRef<HTMLInputElement>(null);
  const runner = useMemo(() => createTimelineRunner({
    send,
    now: () => { const s = simStore.getState(); return { scenarioId: s.scenario?.id ?? '', simTimeS: s.stats?.simTimeS ?? 0 }; },
    settings: () => {
      const s = simStore.getState();
      return [
        { type: 'setSignalMode', mode: s.signals?.mode ?? 'max-pressure' },
        ...(s.mfd ? [{ type: 'setGating', enabled: s.mfd.enabled } as const] : []),
        { type: 'setSpeed', speed: 1 },
      ];
    },
    onSeek: setSeek,
    onError: (e) => simStore.getState().fail(e),
  }), [send]);

  const slot = slotOf(seek?.slotId ?? scenarioId);
  const shown = drag ?? seek?.targetS ?? Math.min(timeS, slot.spanS);
  const slotId = slot.id;

  // React gộp input và change làm một; cần đúng sự kiện change (thả tay) để không tua theo từng pixel kéo.
  useEffect(() => {
    const el = range.current;
    if (!el) return;
    const commit = (): void => {
      setDrag(null);
      onPick();
      void runner.go(slotId, Number(el.value));
    };
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, [runner, slotId, onPick]);

  const ended = autoLoop && !seek && scenarioId !== '' && timeS >= slot.spanS;
  useEffect(() => { if (ended) void runner.go(slotId, 0); }, [ended, runner, slotId]);

  return (
    <section className="timeline" data-testid="timeline" aria-label="Dòng thời gian mô phỏng">
      <div className="segmented" role="group" aria-label="Buổi trong ngày">
        {SLOTS.filter((s) => !s.situationOnly || s.id === slotId).map((s) => (
          <button key={s.id} type="button" data-testid={`slot-${s.id}`} aria-pressed={s.id === slotId} onClick={() => { onPick(); void runner.go(s.id, 0); }}>
            {s.label}
          </button>
        ))}
      </div>
      <output className="timeline-time" data-testid="timeline-time" data-value={timeS}>{clock(slot, drag ?? timeS, true)}</output>
      <div className="timeline-track">
        <span>{clock(slot, 0)}</span>
        <input
          ref={range} type="range" data-testid="timeline-range" aria-label="Chọn giờ muốn xem" aria-valuetext={clock(slot, shown)}
          min={0} max={slot.spanS} step={60} value={shown} disabled={scenarioId === ''} onChange={(e) => setDrag(Number(e.target.value))}
        />
        <span>{clock(slot, slot.spanS)}</span>
      </div>
      <span className="timeline-state" role="status" data-testid="timeline-state" data-seeking={String(seek !== null)}>
        {seek ? `Đang tới ${clock(slot, seek.targetS)}, ${fmtSo(seek.progress * 100)}%` : 'Đang chạy'}
      </span>
    </section>
  );
}
