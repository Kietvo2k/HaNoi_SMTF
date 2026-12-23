import type { NetworkData, SignalControllerView, SignalMode, SimCommand } from '@smtf/shared';
import { useMemo, useState } from 'react';
import { fmtSo } from '../sim/format.ts';
import { simStore } from '../sim/store.ts';
import { explainNow, phaseStreets, whoDecides } from './model.ts';

// Quyết định hiện tại của bộ điều khiển: câu giải thích, áp lực từng lượt và nút ép tay.
let savedDurationS = 15; // giữ thời hạn người dùng đã nhập qua lần dựng lại panel

interface Props { network: NetworkData; controller: SignalControllerView; mode: SignalMode; send(cmd: SimCommand): Promise<void> }

export function PhaseTable({ network, controller, mode, send }: Props) {
  const [duration, setDuration] = useState(savedDurationS);
  const key = controller.groups.map((g) => g.phaseIds.join()).join('|');
  const streets = useMemo(() => controller.groups.map((g) => phaseStreets(network, g.phaseIds)), [network, key]);
  const peak = Math.max(1, ...controller.groups.map((g) => g.pressure));
  return (
    <section className="phases" aria-label="Quyết định của đèn">
      <h3>{whoDecides(mode, controller)}</h3>
      <p className="phase-why" data-testid="junction-why">{explainNow(mode, controller, streets)}</p>
      {mode === 'max-pressure' && controller.manualRemainingS === null && (
        <p className="hint">Áp lực là số xe dồn ở đường vào trừ số xe ùn ở đường ra. Hướng nào cao nhất được đi trước.</p>
      )}
      {controller.manualRemainingS !== null && (
        <p className="hint">Bạn đang điều khiển, còn <span data-testid="signal-manual-remaining">{fmtSo(controller.manualRemainingS, 1)} s</span></p>
      )}
      <ul className="phase-list">
        {controller.groups.map((g, i) => {
          const pid = g.phaseIds[0] ?? '';
          return (
            <li key={i} data-testid={`signal-group-${i}`} data-state={g.state}>
              <span className="phase-name"><i className={`lamp s${g.state}`} aria-hidden="true" />{String.fromCharCode(65 + i)}. {streets[i]}</span>
              <button
                type="button" data-testid={`signal-force-${i}`} disabled={!pid} aria-label={`Cho đi ngay lượt ${String.fromCharCode(65 + i)}`}
                onClick={() => {
                  send({ type: 'setPhase', node: pid.split(':')[0] ?? '', phaseId: pid, durationS: duration })
                    .catch((e: unknown) => simStore.getState().fail(e));
                }}
              >
                Cho đi ngay
              </button>
              <span className="bar" aria-hidden="true"><i style={{ width: `${(Math.max(0, g.pressure) / peak) * 100}%` }} /></span>
              <span className="phase-num">
                áp lực <b data-testid={`signal-pressure-${i}`} data-value={g.pressure.toFixed(2)}>{fmtSo(g.pressure, 1)}</b>, chờ {fmtSo(g.waitS)} giây
              </span>
            </li>
          );
        })}
      </ul>
      <label>
        Mỗi lần cho đi (giây)
        <input
          data-testid="signal-duration" type="number" min={1} max={600} value={duration}
          onChange={(e) => {
            savedDurationS = Math.min(600, Math.max(1, Math.floor(Number(e.target.value) || 1)));
            setDuration(savedDurationS);
          }}
        />
      </label>
    </section>
  );
}
