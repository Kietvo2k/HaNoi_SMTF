import type { SimCommand } from '@smtf/shared';
import { useEffect, useState } from 'react';
import { fmtSo } from './format.ts';
import { useRoutingStore } from './routing-store.ts';
import { simStore } from './store.ts';

type Props = { send: (cmd: SimCommand) => Promise<void> };

export function RoutingControls({ send }: Props) {
  const report = useRoutingStore((s) => s.report);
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
          />{' '}Chống bầy đàn
        </label>
      </div>
      <dl>
        <dt>Xe đã né kẹt</dt>
        <dd data-testid="stat-avoided" data-value={report?.avoided ?? 0}>{fmtSo(report?.avoided ?? 0)} xe</dd>
        <dt>Xe có app đang chạy</dt>
        <dd data-testid="routing-guided" data-value={report?.guidedActive ?? ''}>{report ? `${fmtSo(report.guidedActive)} xe` : '—'}</dd>
        <dt>Chống bầy đàn</dt>
        <dd data-testid="routing-antiherding" data-value={String(report?.antiHerding ?? anti)}>
          {(report?.antiHerding ?? anti) ? 'Bật' : 'Tắt'}
        </dd>
        <dt>A* đã duyệt</dt>
        <dd data-testid="routing-astar-count" data-value={d?.expandedEdgeIds.length ?? 0}>{d ? fmtSo(d.expandedEdgeIds.length) : '—'}</dd>
      </dl>
      {d ? (
        <div className="routing-decision" data-testid="routing-decision">
          <p data-testid="routing-reason">{d.reason}</p>
          <p>Cũ: {fmtSo(d.oldEdgeIds.length)} đoạn → mới: {fmtSo(d.newEdgeIds.length)} đoạn (lợi {fmtSo(d.gain * 100, 1)}%)</p>
          <ol data-testid="routing-candidates">
            {d.candidates.map((c, i) => (
              <li key={i} data-testid={`routing-candidate-${i}`} data-picked={c.picked ? 'true' : 'false'}>
                {c.picked ? '✓ ' : ''}{fmtSo(c.costS, 1)} s · P {fmtSo(c.probability, 3)} · {fmtSo(c.edgeIds.length)} đoạn
              </li>
            ))}
          </ol>
        </div>
      ) : <p className="empty-state">Chưa có quyết định đổi đường.</p>}
    </section>
  );
}
