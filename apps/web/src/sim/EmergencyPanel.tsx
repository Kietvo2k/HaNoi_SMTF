import type { EmergencyView, NetworkData, SimCommand } from '@smtf/shared';
import { useMemo, useState } from 'react';
import { defaultEmergencyPair } from './emergency-pair.ts';
import { fmtSo } from './format.ts';
import { boundaryNodeOptions, nodeDisplayName } from './node-label.ts';
import { simStore } from './store.ts';

// Gọi xe cứu thương từ nút biên tới nút biên và hiện thời gian đến có/không ưu tiên (spec 5.4, 6).
type Props = { network: NetworkData; emergency: EmergencyView | null; send: (cmd: SimCommand) => Promise<void> };

export function EmergencyPanel({ network, emergency, send }: Props) {
  const options = useMemo(() => boundaryNodeOptions(network), [network]);
  const [pair] = useState(() => defaultEmergencyPair(network));
  const [from, setFrom] = useState(pair[0]);
  const [to, setTo] = useState(pair[1]);
  const fire = (cmd: SimCommand): void => {
    send(cmd).catch((e: unknown) => simStore.getState().fail(e));
  };
  const latest = emergency?.latest ?? null;
  const active = (emergency?.activeIds.length ?? 0) > 0;
  const samePoint = from === to;
  const nameOf = (id: string): string => nodeDisplayName(network, id);
  return (
    <section className="emergency-panel" data-testid="emergency-panel" aria-label="Xe cứu thương">
      <h2>Xe cứu thương</h2>
      <div className="row">
        <label>
          Từ{' '}
          <select data-testid="emergency-from" value={from} onChange={(e) => setFrom(e.target.value)}>
            {options.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
        <label>
          Đến{' '}
          <select data-testid="emergency-to" value={to} onChange={(e) => setTo(e.target.value)}>
            {options.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
      </div>
      <div className="row">
        <button
          type="button" className="btn-primary" data-testid="emergency-call" disabled={samePoint}
          aria-describedby={samePoint ? 'emergency-same-hint' : undefined}
          onClick={() => fire({ type: 'spawnEmergency', fromNode: from, toNode: to })}
        >
          Gọi cứu thương
        </button>
        {samePoint && (
          <p id="emergency-same-hint" className="hint" data-testid="emergency-same-hint">
            Điểm đi và điểm đến phải khác nhau
          </p>
        )}
      </div>
      {latest && (
        <div className="emergency-latest" data-testid="emergency-latest">
          <dl>
            <dt>Xe</dt>
            <dd className="wrap">#{latest.vehicleId} · {nameOf(latest.fromNode)} → {nameOf(latest.toNode)}</dd>
            <dt>Trạng thái</dt>
            <dd data-testid="emergency-status" data-active={String(active)}>
              {latest.arrivalS !== null ? `Đã đến lúc ${fmtSo(latest.arrivalS, 1)} s` : active ? 'Đang chạy' : 'Đang chờ vào mạng'}
            </dd>
            <dt>Đến nơi (ưu tiên)</dt>
            <dd data-testid="emergency-arrival" data-value={latest.travelS ?? ''}>
              {latest.travelS !== null ? `${fmtSo(latest.travelS, 1)} giây (thực đo)` : `dự kiến ${fmtSo(latest.estPriorityS, 1)} giây`}
            </dd>
            <dt>Dự kiến không ưu tiên</dt>
            <dd data-testid="emergency-normal-est" data-value={latest.estNoPriorityS}>{fmtSo(latest.estNoPriorityS, 1)} giây</dd>
            <dt>Ưu tiên đèn</dt>
            <dd>{emergency?.priorityEnabled ? 'Bật' : 'Tắt'}{latest.stoppedAtRed ? ' · đã dừng đèn đỏ' : ''}</dd>
          </dl>
          {emergency && emergency.preemptions.length > 0 && (
            <p className="hint" data-testid="emergency-preemptions">
              Đang chuyển xanh trước: {emergency.preemptions.map((p) => `${nameOf(p.nodeId)} (còn ${fmtSo(p.etaS, 1)} s)`).join(', ')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
