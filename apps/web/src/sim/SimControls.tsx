import { fmtSo, hasDebugFlag, mmss } from './format.ts';
import { useSimStore } from './store.ts';

type Props = { restart: () => void };

// Bảng trạng thái mô phỏng: cảnh báo lỗi/Worker chết (spec mục 11) và số liệu chung.
export function SimControls({ restart }: Props) {
  const status = useSimStore((s) => s.status);
  const stats = useSimStore((s) => s.stats);
  const lastError = useSimStore((s) => s.lastError);
  const crashMessage = useSimStore((s) => s.crashMessage);
  const showHash = typeof window !== 'undefined' && hasDebugFlag(window.location.search);
  const loading = !stats && status !== 'crashed' && !lastError;

  return (
    <section className="sim-controls" aria-label="Trạng thái mô phỏng">
      {status === 'crashed' && (
        <div role="alert" data-testid="sim-crash" className="alert">
          <span>Mô phỏng đã dừng vì lỗi: {crashMessage}</span>
          <button type="button" onClick={restart}>Chạy lại từ seed</button>
        </div>
      )}
      {lastError && <p role="alert" data-testid="sim-error" className="alert">{lastError.message} ({lastError.code})</p>}
      {loading && (
        <div className="skeleton-card" role="status" aria-live="polite">
          <span className="sr-only">Đang tải số liệu mô phỏng…</span>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-row" aria-hidden="true">
              <span className="skeleton-line w-40" />
              <span className="skeleton-line w-20" />
            </div>
          ))}
        </div>
      )}
      {!loading && !stats && !lastError && status !== 'crashed' && (
        <p className="empty-state">Chưa có số liệu mô phỏng.</p>
      )}
      {stats && (
        <dl>
          <dt>Thời gian mô phỏng</dt>
          <dd data-testid="stat-sim-time" data-value={stats.simTimeS}>{mmss(stats.simTimeS)}</dd>
          <dt>Xe đang chạy</dt>
          <dd data-testid="stat-active" data-value={stats.active}>{fmtSo(stats.active)} xe</dd>
          <dt>Xe chờ vào</dt>
          <dd data-testid="stat-pending" data-value={stats.pending}>{fmtSo(stats.pending)} xe</dd>
          <dt>Đã sinh / đã đến</dt>
          <dd data-testid="stat-arrived" data-value={stats.arrived}>{fmtSo(stats.spawned)} / {fmtSo(stats.arrived)}</dd>
          <dt>Chuyến trung bình</dt>
          <dd>{stats.avgTripS === null ? '—' : `${fmtSo(stats.avgTripS, 1)} giây`}</dd>
          <dt>Khả năng</dt>
          <dd data-testid="stat-capacity" data-value={stats.capacityX ?? ''}>
            {stats.capacityX === null ? '—' : `${fmtSo(stats.capacityX, 1)}× thời gian thật`}
          </dd>
          {showHash && (
            <>
              <dt>Hash trạng thái</dt>
              <dd data-testid="stat-hash"><code>{stats.hash}</code></dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}
