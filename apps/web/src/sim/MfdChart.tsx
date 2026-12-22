import type { MfdView } from '@smtf/shared';
import { fmtSo } from './format.ts';

const W = 276;

export function mfdKcLabelProps(kcX: number, width: number): { x: number; anchor: 'start' | 'end' } {
  return kcX > width - 58 ? { x: kcX - 4, anchor: 'end' } : { x: kcX + 3, anchor: 'start' };
}

/** Mật độ vùng theo thời gian (khoảng một giờ gần nhất), kèm đường mức tốt nhất. */
export function DensityTrend({ mfd }: { mfd: MfdView }) {
  const H = 84;
  const pts = [...mfd.history].sort((a, b) => a.t - b.t);
  if (pts.length < 2) return <p className="hint">Biểu đồ hiện sau một phút mô phỏng.</p>;
  const t0 = pts[0]!.t;
  const span = Math.max(1, pts[pts.length - 1]!.t - t0);
  const maxK = Math.max(mfd.kc * 1.3, ...pts.map((p) => p.k)) * 1.05;
  const x = (t: number): number => ((t - t0) / span) * W;
  const y = (k: number): number => H - (k / maxK) * H;
  const line = pts.map((p) => `${x(p.t).toFixed(1)},${y(p.k).toFixed(1)}`).join(' ');
  return (
    <svg className="trend-chart" data-testid="dispatch-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Mật độ ${fmtSo(span / 60)} phút gần nhất, hiện là ${fmtSo(mfd.k, 1)}`}>
      <polygon className="trend-area" points={`0,${H} ${line} ${W},${H}`} />
      <polyline className="trend-line" points={line} />
      <line className="mfd-kc" x1={0} x2={W} y1={y(mfd.kc)} y2={y(mfd.kc)} />
      <text className="mfd-kc-label" x={4} y={y(mfd.kc) - 4}>mức tốt nhất {fmtSo(mfd.kc, 1)}</text>
    </svg>
  );
}

export function MfdChart({ mfd }: { mfd: MfdView }) {
  const pts = mfd.history;
  const H = 150;
  const pad = 30;
  const maxK = Math.max(mfd.kc, mfd.k, ...pts.map((p) => p.k), 1) * 1.1;
  const maxQ = Math.max(mfd.q, ...pts.map((p) => p.q), 1) * 1.1;
  const sx = (k: number): number => pad + (k / maxK) * (W - pad - 8);
  const sy = (q: number): number => H - 20 - (q / maxQ) * (H - pad - 8);
  const poly = pts.map((p) => `${sx(p.k).toFixed(1)},${sy(p.q).toFixed(1)}`).join(' ');
  const kcX = sx(mfd.kc);
  const kcLabel = mfdKcLabelProps(kcX, W);
  return (
    <svg className="mfd-chart" data-testid="mfd-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Đồ thị MFD vùng">
      <rect className="mfd-bg" x={0} y={0} width={W} height={H} />
      <line className="mfd-axis" x1={pad} y1={H - 20} x2={W - 4} y2={H - 20} />
      <line className="mfd-axis" x1={pad} y1={8} x2={pad} y2={H - 20} />
      <line className="mfd-kc" data-testid="mfd-kc-line" x1={kcX} y1={8} x2={kcX} y2={H - 20} />
      <text className="mfd-kc-label" x={kcLabel.x} y={16} textAnchor={kcLabel.anchor}>tốt nhất {fmtSo(mfd.kc, 1)}</text>
      <polyline className="mfd-line" points={poly} />
      <circle
        className={`mfd-current${mfd.active ? ' is-active' : ''}`}
        data-testid="mfd-current" data-k={mfd.k} data-q={mfd.q} cx={sx(mfd.k)} cy={sy(mfd.q)} r={4.5}
      />
      <text className="mfd-label" x={W / 2} y={H - 4} textAnchor="middle">k (PCU/km/làn)</text>
      <text className="mfd-label" x={10} y={14}>q (PCU/giờ/làn)</text>
    </svg>
  );
}
