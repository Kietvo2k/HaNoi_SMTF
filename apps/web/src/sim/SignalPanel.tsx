import { fmtVi } from '@smtf/sim';
import type { SignalView, SimCommand } from '@smtf/shared';
import { useState } from 'react';
import { GreenWaveChart } from './GreenWaveChart.tsx';
import { useLayers } from './layers-store.ts';
import { simStore } from './store.ts';

const STATE_LABEL: Readonly<Record<number, string>> = { 0: 'Đỏ', 1: 'Vàng', 2: 'Xanh' };
const STATE_COLOR: Readonly<Record<number, string>> = { 0: '#dc2626', 1: '#b45309', 2: '#15803d' };

// Giữ thời hạn ép pha người dùng đã nhập qua lần dựng lại panel (đổi chế độ xem, nạp kịch bản).
let savedDurationS = 15;

type Props = {
  send: (cmd: SimCommand) => Promise<void>;
  signals: SignalView | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  simTimeS: number;
};

export function SignalPanel({ send, signals, selectedId, onSelect, simTimeS }: Props) {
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
  return (
    <section className="signal-panel" data-testid="signal-panel" aria-label="Đèn tín hiệu">
      <h2>Đèn tín hiệu</h2>
      {!signals && <p>Chưa nạp kịch bản để hiện trạng thái đèn.</p>}
      {signals && current && (
        <>
          <label>Bộ điều khiển{' '}
            <select data-testid="signal-controller" value={current.id} onChange={(e) => onSelect(e.target.value)}>
              {ctrls.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}
            </select>
          </label>
          <dl>
            <dt>Nút</dt><dd>{current.nodes.join(', ')}</dd>
            <dt>Chu kỳ / lệch pha</dt><dd>{fmtVi(current.cycleS, 1)} s / {fmtVi(current.offsetS, 1)} s</dd>
            {current.manualRemainingS !== null && (
              <>
                <dt>Điều khiển tay còn</dt><dd data-testid="signal-manual-remaining">{fmtVi(current.manualRemainingS, 1)} s</dd>
              </>
            )}
          </dl>
          <table className="signal-groups">
            <thead><tr><th>Pha</th><th>Trạng thái</th><th>Áp lực</th><th>Chờ (s)</th><th>Ép pha</th></tr></thead>
            <tbody>
              {current.groups.map((g, gi) => {
                const pid = g.phaseIds[0] ?? '';
                const node = pid.split(':')[0] ?? '';
                return (
                  <tr key={gi} data-testid={`signal-group-${gi}`}>
                    <td>{g.phaseIds.join(', ')}</td>
                    <td style={{ color: STATE_COLOR[g.state] }}>{STATE_LABEL[g.state] ?? '?'}</td>
                    <td data-testid={`signal-pressure-${gi}`} data-value={g.pressure.toFixed(2)}>{fmtVi(g.pressure, 1)}</td>
                    <td>{fmtVi(g.waitS, 1)}</td>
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
          <label>Thời hạn ép pha (s){' '}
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
