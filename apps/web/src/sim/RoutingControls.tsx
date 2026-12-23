import type { SimCommand } from '@smtf/shared';
import { useEffect, useState } from 'react';
import { fmtSo } from './format.ts';
import { routingStore, useRoutingStore } from './routing-store.ts';
import { simStore } from './store.ts';

type Props = { send: (cmd: SimCommand) => Promise<void> };

export function RoutingControls({ send }: Props) {
  const report = useRoutingStore((s) => s.report);
  const astar = useRoutingStore((s) => s.showAstar);
  const candidates = useRoutingStore((s) => s.showCandidates);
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
      <h3>AI dẫn đường né kẹt</h3>
      <div className="row">
        <label>
          Xe dùng app dẫn đường{' '}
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
        <label data-testid="routing-antiherding" data-value={String(report?.antiHerding ?? anti)}>
          <input
            data-testid="sim-anti-herding" type="checkbox" checked={anti}
            onChange={(e) => {
              const v = e.target.checked;
              setAnti(v);
              fire({ type: 'setAntiHerding', enabled: v });
            }}
          />{' '}Tránh dồn cả đoàn vào một đường
        </label>
        <label>
          <input type="checkbox" data-testid="layer-candidates" checked={candidates} onChange={(e) => routingStore.getState().setLayer('showCandidates', e.target.checked)} />
          Vẽ đường cũ và đường mới lên bản đồ
        </label>
        <label>
          <input type="checkbox" data-testid="layer-astar" checked={astar} onChange={(e) => routingStore.getState().setLayer('showAstar', e.target.checked)} />
          Vẽ các đường AI đã xét
        </label>
      </div>
      <dl>
        <dt>Xe đã né kẹt</dt>
        <dd data-testid="stat-avoided" data-value={report?.avoided ?? 0}>{fmtSo(report?.avoided ?? 0)} xe</dd>
        <dt>Xe có app đang chạy</dt>
        <dd data-testid="routing-guided" data-value={report?.guidedActive ?? ''}>{report ? `${fmtSo(report.guidedActive)} xe` : '—'}</dd>
        <dt>Số đoạn AI đã xét</dt>
        <dd data-testid="routing-astar-count" data-value={d?.expandedEdgeIds.length ?? 0}>{d ? fmtSo(d.expandedEdgeIds.length) : '—'}</dd>
      </dl>
      {d ? (
        <div className="routing-decision" data-testid="routing-decision">
          <p data-testid="routing-reason">{d.reason}</p>
          <p>Cũ: {fmtSo(d.oldEdgeIds.length)} đoạn → mới: {fmtSo(d.newEdgeIds.length)} đoạn (lợi {fmtSo(d.gain * 100, 1)}%)</p>
          <ol data-testid="routing-candidates">
            {d.candidates.map((c, i) => (
              <li key={i} data-testid={`routing-candidate-${i}`} data-picked={c.picked ? 'true' : 'false'}>
                {c.picked ? 'Chọn: ' : ''}{fmtSo(c.costS, 1)} s · P {fmtSo(c.probability, 3)} · {fmtSo(c.edgeIds.length)} đoạn
              </li>
            ))}
          </ol>
        </div>
      ) : <p className="empty-state">Chưa có quyết định đổi đường.</p>}
    </section>
  );
}
