import { describeDecision, makeNodeLabel } from '@smtf/sim';
import { PCU, type NetworkData } from '@smtf/shared';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { network as net } from '../data/hoan-kiem.ts';
import { JunctionPanel } from '../junction/JunctionPanel.tsx';
import type { Junction } from '../junction/model.ts';
import { networkStats } from '../map/network-geojson.ts';
import { DispatchPanel } from './DispatchPanel.tsx';
import { EmergencyPanel } from './EmergencyPanel.tsx';
import { fmtSo } from './format.ts';
import { KpiPanel } from './KpiPanel.tsx';
import { LayersPanel } from './LayersPanel.tsx';
import { RoutingControls } from './RoutingControls.tsx';
import { useSimStore } from './store.ts';
import { clock, slotOf } from './timeline-run.ts';
import type { SimHandle } from './useSim.ts';
import type { SelectedVehicle } from './vehicle-pick.ts';

const stats = networkStats(net);

export type InfoTab = 'junction' | 'kpi' | 'mfd' | 'explain' | 'layers';
type Tab = InfoTab;
type Props = {
  network: NetworkData; sim: SimHandle; junctions: readonly Junction[]; junctionId: string | null; onJunction: (id: string) => void;
  trackedId: number | null; onTrack: (v: SelectedVehicle | null) => void;
  onDispatchDemo: () => Promise<void>; tab: InfoTab; onTabChange: (tab: InfoTab) => void;
};

const TABS: ReadonlyArray<{ id: Tab; label: string; testId: string }> = [
  { id: 'junction', label: 'Giao lộ', testId: 'tab-junction' },
  { id: 'kpi', label: 'Toàn khu', testId: 'tab-kpi' },
  { id: 'mfd', label: 'Điều phối', testId: 'tab-mfd' },
  { id: 'explain', label: 'Nhật ký', testId: 'tab-explain' },
  { id: 'layers', label: 'Lớp', testId: 'tab-layers' },
];
const KIND_LABEL: Record<string, string> = { red_light: 'Vượt đèn đỏ', wrong_way: 'Đi sai chiều', banned_left_turn: 'Rẽ trái cấm' };
const CLASS_LABEL: Record<string, string> = { motorbike: 'Xe máy', car: 'Ô tô', bus: 'Buýt' };

export function InfoTabs({ network, sim, junctions, junctionId, onJunction, trackedId, onTrack, onDispatchDemo, tab, onTabChange }: Props) {
  const mfd = useSimStore((s) => s.mfd);
  const decisions = useSimStore((s) => s.decisions);
  const violations = useSimStore((s) => s.violations);
  const emergency = useSimStore((s) => s.emergency);
  const slot = slotOf(useSimStore((s) => s.scenario?.id ?? ''));
  const [log, setLog] = useState<'decisions' | 'violations'>('decisions');
  const send = sim.send;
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
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'junction' && (
        <div {...panelProps('junction', 'panel-junction')}>
          <JunctionPanel
            network={network} junctions={junctions} selectedId={junctionId} onSelect={onJunction}
            frames={sim.frames} send={send} trackedId={trackedId} onTrack={onTrack}
          />
        </div>
      )}
      {tab === 'kpi' && (
        <div {...panelProps('kpi', 'panel-kpi')}>
          <KpiPanel />
          <EmergencyPanel network={network} emergency={emergency} send={send} />
          <h3>Mạng đường khu Hồ Gươm</h3>
          <dl>
            <dt>Nút giao</dt><dd data-testid="stat-nodes">{fmtSo(stats.interiorNodes)}</dd>
            <dt>Nút có đèn</dt><dd data-testid="stat-signals">{fmtSo(stats.signals)}</dd>
            <dt>Đoạn đường có hướng</dt><dd data-testid="stat-edges">{fmtSo(stats.edges)}</dd>
            <dt>Tổng chiều dài</dt><dd data-testid="stat-length">{fmtSo(stats.lengthKm, 1)} km</dd>
          </dl>
          <p className="hint">PCU là đơn vị quy đổi ra ô tô con: một xe máy tính {fmtSo(PCU.motorbike, 1)} PCU.</p>
        </div>
      )}
      {tab === 'mfd' && (
        <div {...panelProps('mfd', 'panel-mfd')}>
          <DispatchPanel network={network} mfd={mfd} send={send} onDemo={onDispatchDemo} />
        </div>
      )}
      {tab === 'explain' && (
        <div {...panelProps('explain', 'panel-explain')}>
          <div className="segmented" role="group" aria-label="Loại nhật ký">
            <button type="button" data-testid="log-decisions" aria-pressed={log === 'decisions'} onClick={() => setLog('decisions')}>Quyết định của AI</button>
            <button type="button" data-testid="log-violations" aria-pressed={log === 'violations'} onClick={() => setLog('violations')}>Vi phạm ({fmtSo(violations.length)})</button>
          </div>
          {log === 'decisions' && (recentDecisions.length === 0 ? <p className="empty-state">Chưa có quyết định nào được ghi.</p> : (
            <ol className="decision-list tall" tabIndex={0} aria-label="Quyết định của AI">
              {recentDecisions.map((d) => (
                <li key={d.seq} data-testid="explain-item" data-code={d.code} data-seq={d.seq}>
                  <time>{clock(slot, d.simTime, true)}</time> {describeDecision(d, nodeLabel)}
                </li>
              ))}
            </ol>
          ))}
          {log === 'violations' && (
            <div data-testid="panel-violations">
              {recentViolations.length === 0 ? <p className="empty-state">Chưa có vi phạm.</p> : (
                <div className="violation-scroll" data-testid="violation-scroll" tabIndex={0} role="region" aria-label="Bảng vi phạm">
                  <table className="violation-table">
                    <thead><tr><th>Mã</th><th>Loại</th><th>Giờ</th><th>Biển</th><th>Xe</th></tr></thead>
                    <tbody>
                      {recentViolations.map((v) => (
                        <tr key={v.id} data-testid="violation-item" data-kind={v.kind} data-id={v.id}>
                          <td>{v.id}</td>
                          <td>{KIND_LABEL[v.kind] ?? v.kind}</td>
                          <td>{clock(slot, v.simTime, true)}</td>
                          <td>{v.plate}</td>
                          <td>{CLASS_LABEL[v.vehicleClass] ?? v.vehicleClass}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="hint">Biển số là biển giả, không trùng mẫu biển thật.</p>
            </div>
          )}
          <RoutingControls send={send} />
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
