import { fmtVi } from '@smtf/sim';
import { mmss } from './format.ts';
import { useSimStore } from './store.ts';

// Dòng thời gian dưới bản đồ (spec mục 6): giờ mô phỏng, trạng thái chạy/tốc độ và mốc sự kiện.
type MarkKind = 'quyet-dinh' | 'vi-pham' | 'cuu-thuong';

export function Timeline() {
  const stats = useSimStore((s) => s.stats);
  const violations = useSimStore((s) => s.violations);
  const decisions = useSimStore((s) => s.decisions);
  const emergency = useSimStore((s) => s.emergency);
  const timeS = stats?.simTimeS ?? 0;
  const span = Math.max(60, timeS);
  const marks: Array<{ t: number; kind: MarkKind }> = [
    ...decisions.slice(-80).map((d) => ({ t: d.simTime, kind: 'quyet-dinh' as const })),
    ...violations.slice(-80).map((v) => ({ t: v.simTime, kind: 'vi-pham' as const })),
    ...(emergency?.records ?? []).map((r) => ({ t: r.spawnTimeS, kind: 'cuu-thuong' as const })),
  ];
  return (
    <section className="timeline" data-testid="timeline" aria-label="Dòng thời gian mô phỏng">
      <div className="timeline-head">
        <strong>Dòng thời gian</strong>
        <span data-testid="timeline-time" data-value={timeS}>{mmss(timeS)}</span>
        <span className="hint">{stats?.running ? `Đang chạy ${fmtVi(stats.speed, 0)}×` : 'Tạm dừng'}</span>
      </div>
      <div className="timeline-track" aria-hidden="true">
        {marks.map((m, i) => (
          <span
            key={i} className={`timeline-mark ${m.kind}`}
            style={{ left: `${Math.min(100, Math.max(0, (m.t / span) * 100))}%` }}
          />
        ))}
      </div>
      <div className="timeline-legend">
        <span><i className="dot quyet-dinh" /> Quyết định {fmtVi(decisions.length, 0)}</span>
        <span><i className="dot vi-pham" /> Vi phạm {fmtVi(violations.length, 0)}</span>
        <span><i className="dot cuu-thuong" /> Cứu thương {fmtVi(emergency?.records.length ?? 0, 0)}</span>
      </div>
    </section>
  );
}
