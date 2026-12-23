import { PCU, type NetworkData, type SimCommand } from '@smtf/shared';
import { network as net } from '../data/hoan-kiem.ts';
import { networkStats } from '../map/network-geojson.ts';
import { DispatchPanel } from './DispatchPanel.tsx';
import { fmtSo } from './format.ts';
import { LogPanel } from './LogPanel.tsx';
import { RoutingControls } from './RoutingControls.tsx';
import { useSimStore } from './store.ts';

// Tab "Toàn khu": bốn con số chính trước, việc AI đang làm tiếp theo, phần chi tiết gập lại cho ai cần.
const facts = networkStats(net);

export function AreaPanel({ network, send }: { network: NetworkData; send: (cmd: SimCommand) => Promise<void> }) {
  const stats = useSimStore((s) => s.stats);
  if (!stats) return <p className="empty-state">Đang tải số liệu…</p>;
  const kpi = stats.kpi;
  const num = (v: number | null | undefined, digits: number, unit: string): string =>
    v === null || v === undefined ? 'chưa có' : `${fmtSo(v, digits)} ${unit}`;
  return (
    <div data-testid="panel-kpi-content">
      <dl className="headline">
        <dt>Mỗi xe đang phải chờ</dt><dd data-testid="kpi-wait" data-value={kpi?.avgWaitS ?? ''}>{num(kpi?.avgWaitS, 1, 'giây')}</dd>
        <dt>Hàng xe dài nhất</dt><dd data-testid="kpi-queue" data-value={kpi?.maxQueue ?? ''}>{num(kpi?.maxQueue, 0, 'xe')}</dd>
        <dt>Xe đang chạy</dt><dd data-testid="kpi-active" data-value={stats.active}>{num(stats.active, 0, 'xe')}</dd>
        <dt>Đã đổi đường né kẹt</dt><dd data-testid="kpi-avoided" data-value={kpi?.avoidedJams ?? ''}>{num(kpi?.avoidedJams, 0, 'xe')}</dd>
      </dl>
      <h3>Giữ xe ở cửa ngõ</h3>
      <DispatchPanel network={network} send={send} />
      <details data-testid="more-routing"><summary>AI dẫn đường né kẹt</summary><RoutingControls send={send} /></details>
      <details data-testid="more-log"><summary>Nhật ký quyết định và vi phạm</summary><LogPanel network={network} /></details>
      <details data-testid="more-numbers">
        <summary>Số liệu khác</summary>
        <dl>
          <dt>Đang chờ vào khu</dt><dd data-testid="kpi-pending" data-value={stats.pending}>{num(stats.pending, 0, 'xe')}</dd>
          <dt>Đã tới nơi</dt><dd>{num(stats.arrived, 0, 'xe')}</dd>
          <dt>Chuyến trung bình</dt><dd>{num(stats.avgTripS, 1, 'giây')}</dd>
          <dt>Lưu lượng</dt><dd data-testid="kpi-throughput" data-value={kpi?.throughputPcuPerMin ?? ''}>{num(kpi?.throughputPcuPerMin, 1, 'PCU/phút')}</dd>
          <dt>Nút giao</dt><dd data-testid="stat-nodes">{fmtSo(facts.interiorNodes)}</dd>
          <dt>Nút có đèn</dt><dd data-testid="stat-signals">{fmtSo(facts.signals)}</dd>
          <dt>Đoạn đường có hướng</dt><dd data-testid="stat-edges">{fmtSo(facts.edges)}</dd>
          <dt>Tổng chiều dài</dt><dd data-testid="stat-length">{fmtSo(facts.lengthKm, 1)} km</dd>
        </dl>
        <p className="hint">PCU là đơn vị quy đổi ra ô tô con: một xe máy tính {fmtSo(PCU.motorbike, 1)} PCU.</p>
      </details>
    </div>
  );
}
