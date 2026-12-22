import type { DecisionRecord, NetworkData, SignalControllerView, SignalMode } from '@smtf/shared';
import { describeDecision } from '@smtf/sim';
import { useMemo } from 'react';
import { useSimStore } from '../sim/store.ts';
import { clock, slotOf } from '../sim/timeline-run.ts';
import { phaseStreets, type Junction } from './model.ts';

// Các quyết định gần nhất tại đúng giao lộ này, kèm số liệu đã dùng để quyết định.
interface Props { network: NetworkData; junction: Junction; controller: SignalControllerView | null; mode: SignalMode }

export function JunctionLog({ network, junction, controller, mode }: Props) {
  const decisions = useSimStore((s) => s.decisions);
  const slot = slotOf(useSimStore((s) => s.scenario?.id ?? ''));
  const mine = useMemo(() => decisions.filter((d) => d.nodeId && junction.nodes.includes(d.nodeId)).slice(-6).reverse(), [decisions, junction]);
  const text = (d: DecisionRecord): string => {
    const g = controller?.groups[d.choice.charCodeAt(0) - 65];
    const s = describeDecision(d, () => '').replace(/^Nút\s*:?\s*/, '');
    const named = g && d.choice.length === 1 ? s.replace(`pha ${d.choice}`, `lượt ${d.choice} (${phaseStreets(network, g.phaseIds)})`) : s;
    return named.charAt(0).toUpperCase() + named.slice(1);
  };
  if (!junction.signal && mine.length === 0) return null;
  return (
    <section aria-label="Quyết định gần đây tại giao lộ">
      <h3>Vừa quyết định</h3>
      {mine.length === 0
        ? <p className="empty-state">{mode === 'fixed' ? 'Đèn đang chạy giờ cố định nên không có quyết định nào.' : 'Chưa có lần đổi đèn nào từ lúc theo dõi.'}</p>
        : (
          <ol className="decision-list" data-testid="junction-log">
            {mine.map((d) => <li key={d.seq}><time>{clock(slot, d.simTime, true)}</time> {text(d)}</li>)}
          </ol>
        )}
    </section>
  );
}
