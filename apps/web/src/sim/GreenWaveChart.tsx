import type { SignalView } from '@smtf/shared';
import { fmtSo } from './format.ts';
import { greenBands, wavePlans, waveWindowS } from './green-wave-chart.ts';

// Biểu đồ thời gian – quãng đường của làn sóng xanh (spec mục 5.2):
// trục ngang là quãng đường dọc trục Đinh Tiên Hoàng – Tràng Tiền, trục dọc là thời gian (s);
// dải xanh là khoảng nhóm pha dọc trục xanh tại mỗi nút; đường xanh dương là thời điểm mô phỏng hiện tại.
const W = 280;
const H = 220;
const PAD_L = 42;
const PAD_R = 10;
const PAD_T = 10;
const PAD_B = 36;

type Props = { signals: SignalView | null; simTimeS: number };

export function GreenWaveChart({ signals, simTimeS }: Props) {
  const plans = signals ? wavePlans(signals) : [];
  if (plans.length === 0) {
    return (
      <section data-testid="green-wave-chart" aria-label="Biểu đồ làn sóng xanh">
        <h3>Làn sóng xanh</h3>
        <p className="empty-state">Chưa có trục làn sóng xanh trong mạng.</p>
      </section>
    );
  }
  const winS = waveWindowS(plans);
  const maxD = Math.max(1, ...plans.map((p) => p.distanceM));
  const xOf = (d: number): number => PAD_L + (d / maxD) * (W - PAD_L - PAD_R);
  const yOf = (t: number): number => PAD_T + (t / winS) * (H - PAD_T - PAD_B);
  const tMarker = ((simTimeS % winS) + winS) % winS;
  const targetKmh = signals ? Math.round(signals.wave.targetSpeedMs * 3.6) : 0;
  return (
    <section data-testid="green-wave-chart" aria-label="Biểu đồ thời gian – quãng đường làn sóng xanh">
      <h3>Làn sóng xanh: thời gian – quãng đường</h3>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ thời gian quãng đường làn sóng xanh">
        <rect className="gw-bg" x={PAD_L} y={PAD_T} width={W - PAD_L - PAD_R} height={H - PAD_T - PAD_B} />
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const t = f * winS;
          return (
            <g key={f}>
              <line className="gw-grid" x1={PAD_L} x2={W - PAD_R} y1={yOf(t)} y2={yOf(t)} />
              <text className="gw-axis" x={PAD_L - 4} y={yOf(t) + 3} textAnchor="end">{fmtSo(Math.round(t))}s</text>
            </g>
          );
        })}
        {plans.map((p) => (
          <g key={p.id}>
            <line className="gw-marker" x1={xOf(p.distanceM)} x2={xOf(p.distanceM)} y1={PAD_T} y2={H - PAD_B} />
            {greenBands(p.cycleS, p.offsetS, p.greensS, p.axisGroup, winS).map((b, bi) => (
              <rect
                key={bi} className="wave-band" data-testid={`wave-band-${p.id}-${bi}`}
                x={xOf(p.distanceM) - 7} y={yOf(b.startS)} width={14} height={Math.max(1, yOf(b.endS) - yOf(b.startS))}
              />
            ))}
            <text className="gw-axis" x={xOf(p.distanceM)} y={H - PAD_B + 13} textAnchor="middle">{p.id}</text>
            <text className="gw-note" x={xOf(p.distanceM)} y={H - PAD_B + 24} textAnchor="middle">{fmtSo(Math.round(p.distanceM))} m</text>
          </g>
        ))}
        <line className="gw-now" x1={PAD_L} x2={W - PAD_R} y1={yOf(tMarker)} y2={yOf(tMarker)} />
        <text className="gw-now-label" x={W - PAD_R} y={yOf(tMarker) - 3} textAnchor="end">t = {fmtSo(simTimeS)} s</text>
      </svg>
      <p className="hint">Vận tốc mục tiêu {fmtSo(targetKmh)} km/h · quãng đường dọc trục (m) · cửa sổ {fmtSo(Math.round(winS))} s</p>
    </section>
  );
}
