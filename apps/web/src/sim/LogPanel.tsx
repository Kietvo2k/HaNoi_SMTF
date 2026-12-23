import { describeDecision, makeNodeLabel } from '@smtf/sim';
import type { NetworkData } from '@smtf/shared';
import { useMemo, useState } from 'react';
import { fmtSo } from './format.ts';
import { useSimStore } from './store.ts';
import { clock, slotOf } from './timeline-run.ts';

// Nhật ký toàn khu: AI vừa quyết định gì, xe nào vi phạm.
const KIND_LABEL: Record<string, string> = { red_light: 'Vượt đèn đỏ', wrong_way: 'Đi sai chiều', banned_left_turn: 'Rẽ trái cấm' };
const CLASS_LABEL: Record<string, string> = { motorbike: 'Xe máy', car: 'Ô tô', bus: 'Buýt' };

export function LogPanel({ network }: { network: NetworkData }) {
  const decisions = useSimStore((s) => s.decisions);
  const violations = useSimStore((s) => s.violations);
  const slot = slotOf(useSimStore((s) => s.scenario?.id ?? ''));
  const [log, setLog] = useState<'decisions' | 'violations'>('decisions');
  const nodeLabel = useMemo(() => makeNodeLabel(network), [network]);
  const recentDecisions = useMemo(() => decisions.slice(-80).reverse(), [decisions]);
  const recentViolations = useMemo(() => violations.slice(-100).reverse(), [violations]);
  return (
    <div data-testid="panel-explain">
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
    </div>
  );
}
