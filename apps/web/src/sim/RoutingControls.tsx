import type { SimCommand } from '@smtf/shared';
import { useEffect, useState } from 'react';
import { routingStore, useRoutingStore } from './routing-store.ts';
import { simStore } from './store.ts';

const viInt = new Intl.NumberFormat('vi-VN');
const vi1 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const vi3 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

type Props = { send: (cmd: SimCommand) => Promise<void> };

export function RoutingControls({ send }: Props) {
  const report = useRoutingStore((s) => s.report);
  const showAstar = useRoutingStore((s) => s.showAstar);
  const showCandidates = useRoutingStore((s) => s.showCandidates);
  const [sharePct, setSharePct] = useState(30);
  const [anti, setAnti] = useState(true);
  const fire = (cmd: SimCommand): void => {
    send(cmd).catch((e: unknown) => simStore.getState().fail(e));
  };
  // Báo cáo từ Worker mỗi 30 s là nguồn sự thật cho tỉ lệ app và công tắc chống bầy đàn.
  useEffect(() => {
    if (!report) return;
    setSharePct(Math.round(report.guidanceShare * 100));
    setAnti(report.antiHerding);
  }, [report]);
  const setLayer = (key: 'showAstar' | 'showCandidates', value: boolean): void => {
    routingStore.getState().setLayer(key, value);
  };
  const d = report?.decision ?? null;

  return (
    <section className="routing-controls" aria-label="Dò đường">
      <h2>Dò đường</h2>
      <div className="row">
        <label>
          Tỷ lệ xe có app{' '}
          <input
            data-testid="sim-guidance-share" type="range" min={0} max={100} step={5} value={sharePct}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSharePct(v);
              fire({ type: 'setGuidanceShare', share: v / 100 });
            }}
          />{' '}
          <span data-testid="routing-guidance" data-value={report?.guidanceShare ?? ''}>{sharePct}%</span>
        </label>
        <label>
          <input
            data-testid="sim-anti-herding" type="checkbox" checked={anti}
            onChange={(e) => {
              const v = e.target.checked;
              setAnti(v);
              fire({ type: 'setAntiHerding', enabled: v });
            }}
          /> Chống bầy đàn
        </label>
      </div>
      <div className="row">
        <label>
          <input
            data-testid="layer-astar" type="checkbox" checked={showAstar}
            onChange={(e) => setLayer('showAstar', e.target.checked)}
          /> A* đã duyệt
        </label>
        <label>
          <input
            data-testid="layer-candidates" type="checkbox" checked={showCandidates}
            onChange={(e) => setLayer('showCandidates', e.target.checked)}
          /> Đường ứng viên, cũ/mới
        </label>
      </div>
      <dl>
        <dt>Xe đã né kẹt</dt>
        <dd data-testid="stat-avoided" data-value={report?.avoided ?? 0}>{viInt.format(report?.avoided ?? 0)}</dd>
        <dt>Xe có app đang chạy</dt>
        <dd data-testid="routing-guided" data-value={report?.guidedActive ?? ''}>{report ? viInt.format(report.guidedActive) : '—'}</dd>
        <dt>Chống bầy đàn</dt>
        <dd data-testid="routing-antiherding" data-value={String(report?.antiHerding ?? anti)}>
          {(report?.antiHerding ?? anti) ? 'Bật' : 'Tắt'}
        </dd>
        <dt>A* đã duyệt</dt>
        <dd data-testid="routing-astar-count" data-value={d?.expandedEdgeIds.length ?? 0}>{d ? viInt.format(d.expandedEdgeIds.length) : '—'}</dd>
      </dl>
      {d ? (
        <div className="routing-decision" data-testid="routing-decision">
          <p data-testid="routing-reason">{d.reason}</p>
          <p>Cũ: {d.oldEdgeIds.length} đoạn → mới: {d.newEdgeIds.length} đoạn (lợi {vi1.format(d.gain * 100)}%)</p>
          <ol data-testid="routing-candidates">
            {d.candidates.map((c, i) => (
              <li key={i} data-testid={`routing-candidate-${i}`} data-picked={c.picked ? 'true' : 'false'}>
                {c.picked ? '✓ ' : ''}{vi1.format(c.costS)} s · P {vi3.format(c.probability)} · {c.edgeIds.length} đoạn
              </li>
            ))}
          </ol>
        </div>
      ) : <p>Chưa có quyết định đổi đường.</p>}
    </section>
  );
}
