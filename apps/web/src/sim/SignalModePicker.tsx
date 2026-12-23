import type { SignalMode, SimCommand } from '@smtf/shared';
import { simStore, useSimStore } from './store.ts';

// Người dùng chỉ cần hai lựa chọn: để AI lo hay để đèn chạy theo giờ như ngoài phố. Chế độ cảm ứng còn trong lệnh Worker và bảng ?debug.
const MODES: ReadonlyArray<{ id: SignalMode; label: string; hint: string }> = [
  { id: 'max-pressure', label: 'AI điều khiển', hint: 'Cho hướng đang dồn nhiều xe nhất đi trước' },
  { id: 'fixed', label: 'Hẹn giờ', hint: 'Đổi đèn theo giờ đặt sẵn, không nhìn lượng xe' },
];

export function SignalModePicker({ send }: { send: (cmd: SimCommand) => Promise<void> }) {
  const mode = useSimStore((s) => s.signals?.mode);
  return (
    <div className="light-control">
      <span id="light-label">Đèn giao thông</span>
      <div className="segmented" role="group" aria-labelledby="light-label">
        {MODES.map((m) => (
        <button
          key={m.id} type="button" title={m.hint} data-testid={`signal-mode-${m.id}`} aria-pressed={mode === m.id} disabled={!mode}
          onClick={() => { send({ type: 'setSignalMode', mode: m.id }).catch((e: unknown) => simStore.getState().fail(e)); }}
        >
          {m.label}
        </button>
      ))}
      </div>
    </div>
  );
}
