import type { SignalMode, SimCommand } from '@smtf/shared';
import { useEffect, useState } from 'react';
import { simStore, useSimStore } from './store.ts';

// Thanh trên (spec mục 6): kịch bản, chế độ đèn, chạy/dừng/bước, tốc độ 1×/5×/10×.
const SPEEDS = [1, 5, 10] as const;
const MODES: ReadonlyArray<{ id: SignalMode; label: string }> = [
  { id: 'fixed', label: 'Cố định Webster' },
  { id: 'actuated', label: 'Cảm ứng' },
  { id: 'max-pressure', label: 'Max-pressure' },
];

export function TopBar({ send }: { send: (cmd: SimCommand) => Promise<void> }) {
  const status = useSimStore((s) => s.status);
  const scenarios = useSimStore((s) => s.scenarios);
  const scenario = useSimStore((s) => s.scenario);
  const stats = useSimStore((s) => s.stats);
  const signals = useSimStore((s) => s.signals);
  const [pick, setPick] = useState('');
  const [seed, setSeed] = useState(1);
  useEffect(() => {
    if (!scenario) return;
    setPick(scenario.id);
    setSeed(scenario.seed);
  }, [scenario]);
  const fire = (cmd: SimCommand): void => {
    send(cmd).catch((e: unknown) => simStore.getState().fail(e));
  };
  const running = status === 'running';
  const speed = stats?.speed ?? 1;
  const selectValue = pick || scenario?.id || '';
  const canLoad = scenarios.length > 0 && scenario !== null && selectValue !== '';
  return (
    <div className="topbar-controls" data-testid="topbar-controls" role="group" aria-label="Điều khiển mô phỏng">
      <div className="topbar-group">
        <label>Kịch bản{' '}
          <select data-testid="sim-scenario" value={selectValue} disabled={scenarios.length === 0 || !scenario} onChange={(e) => setPick(e.target.value)}>
            {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Seed{' '}
          <input
            data-testid="sim-seed" type="number" min={0} value={seed}
            onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
          />
        </label>
        <button type="button" data-testid="sim-load" disabled={!canLoad} onClick={() => fire({ type: 'setScenario', scenarioId: selectValue, seed })}>Nạp</button>
        {!scenario && <span className="topbar-hint" data-testid="sim-load-hint">Đang nạp kịch bản mặc định…</span>}
      </div>
      <div className="topbar-scroll">
        <div className="topbar-group">
          <button
            type="button" className={running ? 'btn-pause' : 'btn-primary'} data-testid="sim-play"
            disabled={!scenario} onClick={() => fire(running ? { type: 'pause' } : { type: 'play' })}
          >
            {running ? 'Tạm dừng' : 'Chạy'}
          </button>
          <button type="button" data-testid="sim-step" disabled={!scenario} onClick={() => fire({ type: 'step', count: 1 })}>Bước</button>
          {SPEEDS.map((v) => (
            <button key={v} type="button" data-testid={`sim-speed-${v}`} aria-pressed={speed === v} onClick={() => fire({ type: 'setSpeed', speed: v })}>{v}×</button>
          ))}
        </div>
        <div className="topbar-group" role="group" aria-label="Chế độ đèn">
          <span className="topbar-label">Đèn</span>
          {MODES.map((m) => (
            <button
              key={m.id} type="button" data-testid={`signal-mode-${m.id}`}
              aria-pressed={signals?.mode === m.id} disabled={!signals}
              onClick={() => fire({ type: 'setSignalMode', mode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
