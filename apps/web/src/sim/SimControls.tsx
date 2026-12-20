import type { SimCommand } from '@smtf/shared';
import { useEffect, useState } from 'react';
import { mmss } from './format.ts';
import { simStore, useSimStore } from './store.ts';

const vi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const SPEEDS = [1, 5, 10] as const;

type Props = { send: (cmd: SimCommand) => Promise<void>; restart: () => void };

export function SimControls({ send, restart }: Props) {
  const status = useSimStore((s) => s.status);
  const scenarios = useSimStore((s) => s.scenarios);
  const scenario = useSimStore((s) => s.scenario);
  const stats = useSimStore((s) => s.stats);
  const lastError = useSimStore((s) => s.lastError);
  const crashMessage = useSimStore((s) => s.crashMessage);
  const [pick, setPick] = useState('sang-cao-diem');
  const [seed, setSeed] = useState(1);
  // Đồng bộ ô chọn với kịch bản Worker đã nạp (ví dụ cảnh thuyết trình đổi kịch bản/seed).
  useEffect(() => {
    if (!scenario) return;
    setPick(scenario.id);
    setSeed(scenario.seed);
  }, [scenario]);
  // Lỗi từ Worker đã vào store qua sự kiện `error`; lỗi phía client (quá giờ, Worker chết) ghi qua fail.
  const fire = (cmd: SimCommand): void => {
    send(cmd).catch((e: unknown) => simStore.getState().fail(e));
  };
  const running = status === 'running';
  const speed = stats?.speed ?? 1;

  return (
    <section className="sim-controls" aria-label="Điều khiển mô phỏng">
      {status === 'crashed' && (
        <div role="alert" data-testid="sim-crash">
          Mô phỏng đã dừng vì lỗi: {crashMessage} <button type="button" onClick={restart}>Chạy lại từ seed</button>
        </div>
      )}
      <div className="row">
        <label>Kịch bản{' '}
          <select data-testid="sim-scenario" value={pick} disabled={scenarios.length === 0} onChange={(e) => setPick(e.target.value)}>
            {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>Seed{' '}
          <input data-testid="sim-seed" type="number" min={0} value={seed} onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        </label>
        <button type="button" data-testid="sim-load" disabled={scenarios.length === 0} onClick={() => fire({ type: 'setScenario', scenarioId: pick, seed })}>Nạp</button>
      </div>
      <div className="row">
        <button type="button" data-testid="sim-play" disabled={!scenario} onClick={() => fire(running ? { type: 'pause' } : { type: 'play' })}>
          {running ? 'Tạm dừng' : 'Chạy'}
        </button>
        <button type="button" data-testid="sim-step" disabled={!scenario} onClick={() => fire({ type: 'step', count: 1 })}>Bước</button>
        {SPEEDS.map((v) => (
          <button key={v} type="button" data-testid={`sim-speed-${v}`} aria-pressed={speed === v} onClick={() => fire({ type: 'setSpeed', speed: v })}>{v}×</button>
        ))}
      </div>
      {lastError && <p role="alert" data-testid="sim-error">{lastError.message} ({lastError.code})</p>}
      {stats && (
        <dl>
          <dt>Thời gian mô phỏng</dt><dd data-testid="stat-sim-time" data-value={stats.simTimeS}>{mmss(stats.simTimeS)}</dd>
          <dt>Xe đang chạy</dt><dd data-testid="stat-active" data-value={stats.active}>{vi.format(stats.active)}</dd>
          <dt>Xe chờ vào</dt><dd data-testid="stat-pending" data-value={stats.pending}>{vi.format(stats.pending)}</dd>
          <dt>Đã sinh / đã đến</dt><dd data-testid="stat-arrived" data-value={stats.arrived}>{vi.format(stats.spawned)} / {vi.format(stats.arrived)}</dd>
          <dt>Chuyến trung bình</dt><dd>{stats.avgTripS === null ? '—' : `${vi.format(stats.avgTripS)} giây`}</dd>
          <dt>Khả năng</dt><dd data-testid="stat-capacity" data-value={stats.capacityX ?? ''}>{stats.capacityX === null ? '—' : `${vi.format(stats.capacityX)}× thời gian thật`}</dd>
          <dt>Hash trạng thái</dt><dd data-testid="stat-hash"><code>{stats.hash}</code></dd>
        </dl>
      )}
    </section>
  );
}
