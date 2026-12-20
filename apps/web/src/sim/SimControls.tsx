import { mmss } from './format.ts';
import { useSimStore } from './store.ts';

const vi = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

type Props = { restart: () => void };

// Bảng trạng thái mô phỏng: cảnh báo lỗi/Worker chết (spec mục 11) và số liệu chung.
export function SimControls({ restart }: Props) {
  const status = useSimStore((s) => s.status);
  const stats = useSimStore((s) => s.stats);
  const lastError = useSimStore((s) => s.lastError);
  const crashMessage = useSimStore((s) => s.crashMessage);

  return (
    <section className="sim-controls" aria-label="Trạng thái mô phỏng">
      {status === 'crashed' && (
        <div role="alert" data-testid="sim-crash">
          Mô phỏng đã dừng vì lỗi: {crashMessage} <button type="button" onClick={restart}>Chạy lại từ seed</button>
        </div>
      )}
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
