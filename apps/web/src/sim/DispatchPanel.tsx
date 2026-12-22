import type { MfdView, NetworkData, SimCommand } from '@smtf/shared';
import { useCallback, useState } from 'react';
import { SCENES } from '../present/scenes.ts';
import { dispatchStatus, gateRows, gaugeOf } from './dispatch-view.ts';
import { fmtSo } from './format.ts';
import { layersStore, useLayers } from './layers-store.ts';
import { DensityTrend, MfdChart } from './MfdChart.tsx';
import { nodeDisplayName } from './node-label.ts';
import { simStore, useSimStore } from './store.ts';

// Tab "Điều phối": nói bằng lời khu trung tâm đang thông hay kẹt, bộ điều phối đang làm gì và siết lối nào.
const DEMO_START_S = (SCENES.find((s) => s.id === 'gating')?.advanceSteps ?? 1) / 2; // 2 bước mỗi giây mô phỏng

type Props = { network: NetworkData; mfd: MfdView | null; send: (cmd: SimCommand) => Promise<void>; onDemo: () => Promise<void> };

export function DispatchPanel({ network, mfd, send, onDemo }: Props) {
  const [loading, setLoading] = useState(false);
  const simTimeS = useSimStore((s) => s.stats?.simTimeS ?? 0);
  const showZone = useLayers((s) => s.gating);
  const nameOf = useCallback((id: string) => nodeDisplayName(network, id), [network]);
  if (!mfd) return <p className="empty-state">Chưa nạp kịch bản nên chưa có số liệu điều phối.</p>;

  const gates = mfd.gatewayNodeIds.length + mfd.meterNodeIds.length;
  const status = dispatchStatus(mfd, gates);
  const gauge = gaugeOf(mfd.k, mfd.kc);
  const rows = gateRows(mfd, nameOf);
  const demo = (): void => {
    setLoading(true);
    void onDemo().finally(() => setLoading(false));
  };

  return (
    <div className="dispatch" data-tone={status.tone}>
      <label className="dispatch-switch">
        <span>Tự điều phối</span>
        <input
          type="checkbox" role="switch" data-testid="dispatch-toggle" checked={mfd.enabled}
          onChange={(e) => { send({ type: 'setGating', enabled: e.target.checked }).catch((err: unknown) => simStore.getState().fail(err)); }}
        />
      </label>
      <div className="dispatch-status" role="status">
        <strong data-testid="mfd-active" data-value={String(mfd.active)}>{status.title}</strong>
        <p>{status.detail}</p>
      </div>

      <div className="dispatch-density">
        <span>Mật độ xe</span>
        <b data-testid="mfd-k" data-value={mfd.k}>{fmtSo(mfd.k, 1)}</b>
        <span>tốt nhất <span data-testid="mfd-kc" data-value={mfd.kc}>{fmtSo(mfd.kc, 1)}</span></span>
      </div>
      <div className="dispatch-gauge" aria-hidden="true">
        <i className="fill" style={{ width: `${gauge.fill}%` }} />
        <i className="mark" style={{ left: `${gauge.on}%` }} />
        <i className="mark target" style={{ left: `${gauge.target}%` }} />
      </div>
      <DensityTrend mfd={mfd} />

      {(loading || !mfd.active) && (
        <button type="button" className="primary dispatch-demo" data-testid="dispatch-demo" disabled={loading} onClick={demo}>
          {loading ? `Đang tua tới giờ cao điểm: ${fmtSo(Math.min(100, (simTimeS / DEMO_START_S) * 100))}%` : 'Chạy thử giờ cao điểm'}
        </button>
      )}

      {rows.length > 0 && (
        <>
          <h3>Lối vào đang giữ xe</h3>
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
        <span>Hiện vùng trên bản đồ</span>
        <input type="checkbox" data-testid="dispatch-zone" checked={showZone} onChange={(e) => layersStore.getState().setLayer('gating', e.target.checked)} />
      </label>

      <h3>Số liệu kỹ thuật</h3>
      <dl>
        <dt>Lưu lượng (PCU/giờ/làn)</dt><dd data-testid="mfd-q" data-value={mfd.q}>{fmtSo(mfd.q)}</dd>
        <dt>Cho vào mỗi phút (PCU)</dt><dd data-testid="mfd-u" data-value={mfd.u}>{mfd.active ? fmtSo(mfd.u) : 'không giới hạn'}</dd>
        <dt>Lối vào có đèn / lắp thêm đèn</dt>
        <dd>{fmtSo(mfd.gatewayNodeIds.length)} / <span data-testid="mfd-meters" data-value={mfd.meterNodeIds.length}>{fmtSo(mfd.meterNodeIds.length)}</span></dd>
      </dl>
      <MfdChart mfd={mfd} />
      <details>
        <summary>Cách tính mức tốt nhất</summary>
        <p className="hint">{mfd.method}</p>
      </details>
    </div>
  );
}
