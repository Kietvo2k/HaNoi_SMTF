import type { NetworkData, SignalView, SimCommand } from '@smtf/shared';
import { useState } from 'react';
import { fmtSo } from './format.ts';
import { GreenWaveChart } from './GreenWaveChart.tsx';
import { useLayers } from './layers-store.ts';
import { nodeDisplayName } from './node-label.ts';
import { simStore } from './store.ts';

const STATE_LABEL: Readonly<Record<number, string>> = { 0: 'Đỏ', 1: 'Vàng', 2: 'Xanh' };
const STATE_CLASS: Readonly<Record<number, string>> = { 0: 'state-red', 1: 'state-amber', 2: 'state-green' };

// Giữ thời hạn ép pha người dùng đã nhập qua lần dựng lại panel (đổi chế độ xem, nạp kịch bản).
let savedDurationS = 15;

type Props = {
  network: NetworkData;
  send: (cmd: SimCommand) => Promise<void>;
  signals: SignalView | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  simTimeS: number;
};

export function SignalPanel({ network, send, signals, selectedId, onSelect, simTimeS }: Props) {
  const [duration, setDurationState] = useState(savedDurationS);
  const setDuration = (next: number): void => {
    savedDurationS = next;
    setDurationState(next);
  };
  const showGreenWave = useLayers((s) => s.greenWave);
  const fire = (cmd: SimCommand): void => {
    send(cmd).catch((e: unknown) => simStore.getState().fail(e));
  };
  const ctrls = signals?.controllers ?? [];
  const current = ctrls.find((c) => c.id === selectedId) ?? ctrls[0] ?? null;
  const namesOf = (ids: readonly string[]): string => ids.map((id) => nodeDisplayName(network, id)).join(' · ');
  return (
    <section className="signal-panel" data-testid="signal-panel" aria-label="Đèn tín hiệu">
      <h2>Đèn tín hiệu</h2>
      {!signals && <p className="empty-state">Chưa nạp kịch bản để hiện trạng thái đèn.</p>}
      {signals && current && (
        <>
          <label>
            Bộ điều khiển{' '}
            <select data-testid="signal-controller" value={current.id} onChange={(e) => onSelect(e.target.value)}>
              {ctrls.map((c) => <option key={c.id} value={c.id}>{namesOf(c.nodes)}</option>)}
            </select>
          </label>
          <dl>
            <dt>Nút</dt><dd className="wrap">{namesOf(current.nodes)}</dd>
            <dt>Chu kỳ / lệch pha</dt><dd>{fmtSo(current.cycleS, 1)} s / {fmtSo(current.offsetS, 1)} s</dd>
            {current.manualRemainingS !== null && (
              <>
                <dt>Điều khiển tay còn</dt><dd data-testid="signal-manual-remaining">{fmtSo(current.manualRemainingS, 1)} s</dd>
              </>
            )}
          </dl>
          <table className="signal-groups">
            <thead><tr><th>Pha</th><th>Trạng thái</th><th>Áp lực</th><th>Chờ (s)</th><th>Ép pha</th></tr></thead>
            <tbody>
              {current.groups.map((g, gi) => {
                const pid = g.phaseIds[0] ?? '';
                const node = pid.split(':')[0] ?? '';
                const phaseLabel = g.phaseIds.map((id) => id.split(':').slice(1).join(':') || id).join(', ');
                return (
                  <tr key={gi} data-testid={`signal-group-${gi}`}>
                    <td>{phaseLabel}</td>
                    <td className={STATE_CLASS[g.state] ?? ''}>{STATE_LABEL[g.state] ?? '?'}</td>
                    <td data-testid={`signal-pressure-${gi}`} data-value={g.pressure.toFixed(2)}>{fmtSo(g.pressure, 1)}</td>
                    <td>{fmtSo(g.waitS, 1)}</td>
                    <td>
                      <button
                        type="button" data-testid={`signal-force-${gi}`} disabled={!pid}
                        onClick={() => fire({ type: 'setPhase', node, phaseId: pid, durationS: duration })}
                      >
                        Ép
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <label>
            Thời hạn ép pha (s){' '}
            <input
              data-testid="signal-duration" type="number" min={1} max={600} value={duration}
              onChange={(e) => setDuration(Math.min(600, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
            />
          </label>
        </>
      )}
      {showGreenWave && <GreenWaveChart signals={signals} simTimeS={simTimeS} />}
    </section>
  );
}
