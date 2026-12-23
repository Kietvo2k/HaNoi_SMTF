import type { NetworkData, SimCommand } from '@smtf/shared';
import { useCallback } from 'react';
import { dispatchStatus, gateRows, gaugeOf } from './dispatch-view.ts';
import { fmtSo } from './format.ts';
import { layersStore, useLayers } from './layers-store.ts';
import { DensityTrend, MfdChart } from './MfdChart.tsx';
import { nodeDisplayName } from './node-label.ts';
import { simStore, useSimStore } from './store.ts';

// Nói bằng lời khu trung tâm đang thông hay kẹt, AI đang giữ xe ở cửa ngõ nào. Số liệu kỹ thuật gập lại.
type Props = { network: NetworkData; send: (cmd: SimCommand) => Promise<void> };

export function DispatchPanel({ network, send }: Props) {
  const mfd = useSimStore((s) => s.mfd);
  const showZone = useLayers((s) => s.gating);
  const nameOf = useCallback((id: string) => nodeDisplayName(network, id), [network]);
  if (!mfd) return <p className="empty-state">Đang tải số liệu…</p>;

  const gates = mfd.gatewayNodeIds.length + mfd.meterNodeIds.length;
  const status = dispatchStatus(mfd, gates);
  const gauge = gaugeOf(mfd.k, mfd.kc);
  const rows = gateRows(mfd, nameOf);

  return (
    <div className="dispatch" data-tone={status.tone}>
      <label className="dispatch-switch">
        <span>Tự giữ bớt xe khi trung tâm đông</span>
        <input
          type="checkbox" role="switch" data-testid="dispatch-toggle" checked={mfd.enabled}
          onChange={(e) => { send({ type: 'setGating', enabled: e.target.checked }).catch((err: unknown) => simStore.getState().fail(err)); }}
        />
      </label>
      <div className="dispatch-status" role="status">
        <strong data-testid="mfd-active" data-value={String(mfd.active)}>{status.title}</strong>
        <p>{status.detail}</p>
      </div>

      {rows.length > 0 && (
        <>
          <ul className="gate-list" data-testid="gate-list" tabIndex={0} aria-label="Lối vào đang giữ xe">
            {rows.map((r) => (
              <li key={r.id} data-open={r.open === null ? 'signal' : String(r.open)}>
                <i className="lamp" aria-hidden="true" />
                <span className="name" title={r.name}>{r.name}</span>
                <span className="time">{r.greenS < 1 ? 'gần như đóng' : `xanh ${fmtSo(r.greenS)} giây${r.cycleS === null ? '' : `/${r.cycleS}`}`}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <label className="dispatch-switch">
        <span>Hiện cửa ngõ trên bản đồ</span>
        <input type="checkbox" data-testid="dispatch-zone" checked={showZone} onChange={(e) => layersStore.getState().setLayer('gating', e.target.checked)} />
      </label>

      <details data-testid="more-dispatch">
        <summary>Cách tính và số liệu kỹ thuật</summary>
        <div className="dispatch-density">
          <span>Mật độ xe</span>
          <b data-testid="mfd-k" data-value={mfd.k}>{fmtSo(mfd.k, 1)}</b>
          <span>mức tốt nhất <span data-testid="mfd-kc" data-value={mfd.kc}>{fmtSo(mfd.kc, 1)}</span></span>
        </div>
        <div className="dispatch-gauge" aria-hidden="true">
          <i className="fill" style={{ width: `${gauge.fill}%` }} />
          <i className="mark" style={{ left: `${gauge.on}%` }} />
          <i className="mark target" style={{ left: `${gauge.target}%` }} />
        </div>
        <p className="hint">Mật độ tính bằng xe quy đổi trên mỗi km làn đường. Vạch thứ nhất là lúc AI bắt đầu giữ xe, vạch thứ hai là mức tốt nhất.</p>
        <DensityTrend mfd={mfd} />
      <dl>
        <dt>Lưu lượng (PCU/giờ/làn)</dt><dd data-testid="mfd-q" data-value={mfd.q}>{fmtSo(mfd.q)}</dd>
        <dt>Cho vào mỗi phút (PCU)</dt><dd data-testid="mfd-u" data-value={mfd.u}>{mfd.active ? fmtSo(mfd.u) : 'không giới hạn'}</dd>
        <dt>Lối vào có đèn / lắp thêm đèn</dt>
        <dd>{fmtSo(mfd.gatewayNodeIds.length)} / <span data-testid="mfd-meters" data-value={mfd.meterNodeIds.length}>{fmtSo(mfd.meterNodeIds.length)}</span></dd>
      </dl>
      <MfdChart mfd={mfd} />
        <p className="hint">{mfd.method}</p>
      </details>
    </div>
  );
}
