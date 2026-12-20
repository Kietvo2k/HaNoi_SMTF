import { fmtVi } from '@smtf/sim';
import { mmss } from './format.ts';
import { useSimStore } from './store.ts';

// Tab KPI (spec mục 6): số liệu mô phỏng và KPI benchmark, định dạng số theo kiểu Việt Nam.
export function KpiPanel() {
  const stats = useSimStore((s) => s.stats);
  if (!stats) return <p>Chưa nạp kịch bản để hiện KPI.</p>;
  const kpi = stats.kpi;
  const num = (v: number | null | undefined, digits: number, suffix = ''): string =>
    v === null || v === undefined ? '—' : `${fmtVi(v, digits)}${suffix}`;
  return (
    <div className="kpi-panel" data-testid="panel-kpi-content">
      <dl>
        <dt>Thời gian mô phỏng</dt><dd data-testid="kpi-time" data-value={stats.simTimeS}>{mmss(stats.simTimeS)}</dd>
        <dt>Xe đang chạy</dt><dd data-testid="kpi-active" data-value={stats.active}>{fmtVi(stats.active, 0)}</dd>
        <dt>Xe chờ vào</dt><dd data-testid="kpi-pending" data-value={stats.pending}>{fmtVi(stats.pending, 0)}</dd>
        <dt>Đã sinh / đã đến</dt><dd>{fmtVi(stats.spawned, 0)} / {fmtVi(stats.arrived, 0)}</dd>
        <dt>Chuyến trung bình</dt><dd>{num(stats.avgTripS, 1, ' giây')}</dd>
        <dt>Chờ trung bình</dt><dd data-testid="kpi-wait" data-value={kpi?.avgWaitS ?? ''}>{num(kpi?.avgWaitS, 1, ' giây')}</dd>
        <dt>Hàng đợi dài nhất</dt><dd data-testid="kpi-queue" data-value={kpi?.maxQueue ?? ''}>{num(kpi?.maxQueue, 0)}</dd>
        <dt>Thông lượng</dt><dd data-testid="kpi-throughput" data-value={kpi?.throughputPcuPerMin ?? ''}>{num(kpi?.throughputPcuPerMin, 1, ' PCU/phút')}</dd>
        <dt>Xe né kẹt</dt><dd data-testid="kpi-avoided" data-value={kpi?.avoidedJams ?? ''}>{num(kpi?.avoidedJams, 0)}</dd>
        <dt>Xe chờ lúc đo</dt><dd>{num(kpi?.pendingVehicles, 0)}</dd>
        <dt>Khả năng</dt><dd>{stats.capacityX === null ? '—' : `${fmtVi(stats.capacityX, 1)}× thời gian thật`}</dd>
      </dl>
      <p className="hint">Số theo định dạng Việt Nam (dấu chấm nhóm nghìn, dấu phẩy thập phân).</p>
    </div>
  );
}
