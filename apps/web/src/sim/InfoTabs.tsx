import { describeDecision, makeNodeLabel } from '@smtf/sim';
import type { DecisionRecord, MfdView, NetworkData, ViolationRecord } from '@smtf/shared';
import { useMemo, type KeyboardEvent } from 'react';
import { fmtSo, mmss } from './format.ts';
import { KpiPanel } from './KpiPanel.tsx';
import { LayersPanel } from './LayersPanel.tsx';

export type InfoTab = 'kpi' | 'mfd' | 'explain' | 'violations' | 'layers';
type Tab = InfoTab;
type Props = {
  network: NetworkData;
  mfd: MfdView | null;
  decisions: DecisionRecord[];
  violations: ViolationRecord[];
  explainMeta: { dropped: number; suppressed: number; nextSeq: number };
  tab: InfoTab;
  onTabChange: (tab: InfoTab) => void;
};

const TABS: ReadonlyArray<{ id: Tab; label: string; testId: string }> = [
  { id: 'kpi', label: 'KPI', testId: 'tab-kpi' },
  { id: 'mfd', label: 'MFD', testId: 'tab-mfd' },
  { id: 'explain', label: 'Vì sao', testId: 'tab-explain' },
  { id: 'violations', label: 'Vi phạm', testId: 'tab-violations' },
  { id: 'layers', label: 'Lớp hiển thị', testId: 'tab-layers' },
];
const KIND_LABEL: Record<string, string> = { red_light: 'Vượt đèn đỏ', wrong_way: 'Đi sai chiều', banned_left_turn: 'Rẽ trái cấm' };
const CLASS_LABEL: Record<string, string> = { motorbike: 'Xe máy', car: 'Ô tô', bus: 'Buýt' };

export function mfdKcLabelProps(kcX: number, width: number): { x: number; anchor: 'start' | 'end' } {
  return kcX > width - 58 ? { x: kcX - 4, anchor: 'end' } : { x: kcX + 3, anchor: 'start' };
}

function MfdChart({ mfd }: { mfd: MfdView }) {
  const pts = mfd.history;
  const W = 276;
  const H = 150;
  const pad = 30;
  const maxK = Math.max(mfd.kc, mfd.k, ...pts.map((p) => p.k), 1) * 1.1;
  const maxQ = Math.max(mfd.q, ...pts.map((p) => p.q), 1) * 1.1;
  const sx = (k: number): number => pad + (k / maxK) * (W - pad - 8);
  const sy = (q: number): number => H - 20 - (q / maxQ) * (H - pad - 8);
  const poly = pts.map((p) => `${sx(p.k).toFixed(1)},${sy(p.q).toFixed(1)}`).join(' ');
  const kcX = sx(mfd.kc);
  const kcLabel = mfdKcLabelProps(kcX, W);
  return (
    <svg className="mfd-chart" data-testid="mfd-chart" width={W} height={H} role="img" aria-label="Đồ thị MFD vùng">
      <rect className="mfd-bg" x={0} y={0} width={W} height={H} />
      <line className="mfd-axis" x1={pad} y1={H - 20} x2={W - 4} y2={H - 20} />
      <line className="mfd-axis" x1={pad} y1={8} x2={pad} y2={H - 20} />
      <line className="mfd-kc" data-testid="mfd-kc-line" x1={kcX} y1={8} x2={kcX} y2={H - 20} />
      <text className="mfd-kc-label" x={kcLabel.x} y={16} textAnchor={kcLabel.anchor}>k_c {fmtSo(mfd.kc, 1)}</text>
      <polyline className="mfd-line" points={poly} />
      <circle
        className={`mfd-current${mfd.active ? ' is-active' : ''}`}
        data-testid="mfd-current" data-k={mfd.k} data-q={mfd.q} cx={sx(mfd.k)} cy={sy(mfd.q)} r={4.5}
      />
      <text className="mfd-label" x={W / 2} y={H - 4} textAnchor="middle">k (PCU/km/làn)</text>
      <text className="mfd-label" x={10} y={14}>q (PCU/giờ/làn)</text>
    </svg>
  );
}

export function InfoTabs({ network, mfd, decisions, violations, explainMeta, tab, onTabChange }: Props) {
  const nodeLabel = useMemo(() => makeNodeLabel(network), [network]);
  const recentDecisions = useMemo(() => decisions.slice(-80).reverse(), [decisions]);
  const recentViolations = useMemo(() => violations.slice(-100).reverse(), [violations]);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const idx = TABS.findIndex((t) => t.id === tab);
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    const id = TABS[next]!.id;
    onTabChange(id);
    requestAnimationFrame(() => document.getElementById(`tab-${id}`)?.focus());
  };

  const panelProps = (id: Tab, testId: string) => ({
    role: 'tabpanel' as const,
    id: `panel-${id}`,
    'aria-labelledby': `tab-${id}`,
    'data-testid': testId,
    tabIndex: 0,
  });

  return (
    <section className="info-tabs" data-testid="info-tabs" aria-label="Bảng phân tích">
      <div className="tabbar" role="tablist" aria-label="Bảng phân tích" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id} type="button" role="tab" id={`tab-${t.id}`} data-testid={t.testId}
            aria-controls={`panel-${t.id}`} aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1}
            onClick={() => onTabChange(t.id)}
          >
            {t.id === 'violations' ? `Vi phạm (${fmtSo(violations.length)})` : t.label}
          </button>
        ))}
      </div>
      {tab === 'kpi' && (
        <div {...panelProps('kpi', 'panel-kpi')}>
          <h3>KPI</h3>
          <KpiPanel />
        </div>
      )}
      {tab === 'mfd' && (
        <div {...panelProps('mfd', 'panel-mfd')}>
          <h3>MFD vùng quanh hồ</h3>
          {!mfd ? <p className="empty-state">Chưa cấu hình vùng điều tiết.</p> : (
            <>
              <dl>
                <dt>Mật độ k (PCU/km/làn)</dt><dd data-testid="mfd-k" data-value={mfd.k}>{fmtSo(mfd.k, 2)}</dd>
                <dt>Mục tiêu k_c</dt><dd data-testid="mfd-kc" data-value={mfd.kc}>{fmtSo(mfd.kc, 2)}</dd>
                <dt>Lưu lượng q (PCU/giờ/làn)</dt><dd data-testid="mfd-q" data-value={mfd.q}>{fmtSo(mfd.q, 0)}</dd>
                <dt>Điều tiết</dt><dd data-testid="mfd-active" data-value={String(mfd.active)}>{mfd.enabled ? (mfd.active ? 'Đang bật (PI)' : 'Chờ ngưỡng 70% k_c') : 'Đã tắt'}</dd>
                <dt>u cho phép</dt><dd data-testid="mfd-u" data-value={mfd.u}>{fmtSo(mfd.u, 1)} PCU/chu kỳ ({fmtSo(mfd.uMin, 1)}–{fmtSo(mfd.uMax, 1)})</dd>
                <dt>Dung tích vùng</dt><dd>{fmtSo(mfd.areaKm, 2)} km·làn</dd>
                <dt>Lối vào không đèn</dt><dd data-testid="mfd-meters" data-value={mfd.meterNodeIds.length}>{fmtSo(mfd.meterNodeIds.length, 0)} nút có đèn điều tiết (chu kỳ 30 s)</dd>
              </dl>
              <MfdChart mfd={mfd} />
              <p className="hint">Phương pháp k_c: {mfd.method}</p>
              {mfd.active && mfd.greenByNode && (
                <ul className="gating-greens">
                  {Object.entries(mfd.greenByNode).map(([node, green]) => (
                    <li key={node}>Cửa ngõ {nodeLabel(node)}: xanh vào {fmtSo(green, 1)} s</li>
                  ))}
                </ul>
              )}
              {mfd.active && mfd.meterGreenS && (
                <ul className="gating-greens" data-testid="meter-greens">
                  {Object.entries(mfd.meterGreenS).map(([node, green]) => (
                    <li key={node}>Lối không đèn {node}: xanh {fmtSo(green, 1)} s/30 s</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      {tab === 'explain' && (
        <div {...panelProps('explain', 'panel-explain')}>
          <h3>Vì sao</h3>
          <p className="hint">
            {fmtSo(decisions.length)} quyết định · bỏ khỏi bộ đệm {fmtSo(explainMeta.dropped)} · gộp {fmtSo(explainMeta.suppressed)} · seq tới {fmtSo(explainMeta.nextSeq)}
          </p>
          {recentDecisions.length === 0 ? <p className="empty-state">Chưa có quyết định nào được ghi.</p> : (
            <ol className="decision-list" reversed>
              {recentDecisions.map((d) => (
                <li key={d.seq} data-testid="explain-item" data-code={d.code} data-seq={d.seq}>
                  <span className="time">{mmss(d.simTime)}</span> {describeDecision(d, nodeLabel)}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {tab === 'violations' && (
        <div {...panelProps('violations', 'panel-violations')}>
          <h3>Vi phạm</h3>
          {recentViolations.length === 0 ? <p className="empty-state">Chưa có vi phạm.</p> : (
            <div className="violation-scroll" data-testid="violation-scroll">
              <table className="violation-table">
                <thead><tr><th>Mã</th><th>Loại</th><th>Giờ</th><th>Biển</th><th>Xe</th></tr></thead>
                <tbody>
                  {recentViolations.map((v) => (
                    <tr key={v.id} data-testid="violation-item" data-kind={v.kind} data-id={v.id}>
                      <td>{v.id}</td>
                      <td>{KIND_LABEL[v.kind] ?? v.kind}</td>
                      <td>{mmss(v.simTime)}</td>
                      <td>{v.plate}</td>
                      <td>{CLASS_LABEL[v.vehicleClass] ?? v.vehicleClass}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="hint">Chỉ xe liều sinh vi phạm; biển số là biển giả, không trùng mẫu biển thật.</p>
        </div>
      )}
      {tab === 'layers' && (
        <div {...panelProps('layers', 'panel-layers')}>
          <LayersPanel />
        </div>
      )}
    </section>
  );
}
