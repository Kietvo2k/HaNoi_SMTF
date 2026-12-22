import { describeDecision, makeNodeLabel } from '@smtf/sim';
import type { DecisionRecord, MfdView, NetworkData, SimCommand, ViolationRecord } from '@smtf/shared';
import { useMemo, type KeyboardEvent } from 'react';
import { DispatchPanel } from './DispatchPanel.tsx';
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
  send: (cmd: SimCommand) => Promise<void>;
  onDispatchDemo: () => Promise<void>;
  tab: InfoTab;
  onTabChange: (tab: InfoTab) => void;
};

const TABS: ReadonlyArray<{ id: Tab; label: string; testId: string }> = [
  { id: 'kpi', label: 'KPI', testId: 'tab-kpi' },
  { id: 'mfd', label: 'Điều phối', testId: 'tab-mfd' },
  { id: 'explain', label: 'Vì sao', testId: 'tab-explain' },
  { id: 'violations', label: 'Vi phạm', testId: 'tab-violations' },
  { id: 'layers', label: 'Lớp hiển thị', testId: 'tab-layers' },
];
const KIND_LABEL: Record<string, string> = { red_light: 'Vượt đèn đỏ', wrong_way: 'Đi sai chiều', banned_left_turn: 'Rẽ trái cấm' };
const CLASS_LABEL: Record<string, string> = { motorbike: 'Xe máy', car: 'Ô tô', bus: 'Buýt' };

export function InfoTabs({ network, mfd, decisions, violations, explainMeta, send, onDispatchDemo, tab, onTabChange }: Props) {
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
          <h3>Điều phối xe vào trung tâm</h3>
          <DispatchPanel network={network} mfd={mfd} send={send} onDemo={onDispatchDemo} />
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
