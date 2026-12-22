import type { SignalMode, SimCommand } from '@smtf/shared';
import { simStore, useSimStore } from './store.ts';

const MODES: ReadonlyArray<{ id: SignalMode; label: string; hint: string }> = [
  { id: 'max-pressure', label: 'AI áp lực', hint: 'Max-pressure: cho hướng đang dồn nhiều xe nhất đi trước' },
  { id: 'actuated', label: 'Cảm ứng', hint: 'Giữ xanh khi còn xe tới, hết xe thì đổi' },
  { id: 'fixed', label: 'Giờ cố định', hint: 'Chu kỳ Webster đặt sẵn, không nhìn lượng xe' },
];

export function SignalModePicker({ send }: { send: (cmd: SimCommand) => Promise<void> }) {
  const mode = useSimStore((s) => s.signals?.mode);
  return (
    <div className="segmented" role="group" aria-label="Cách điều khiển đèn">
      {MODES.map((m) => (
        <button
          key={m.id} type="button" title={m.hint} data-testid={`signal-mode-${m.id}`} aria-pressed={mode === m.id} disabled={!mode}
          onClick={() => { send({ type: 'setSignalMode', mode: m.id }).catch((e: unknown) => simStore.getState().fail(e)); }}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
