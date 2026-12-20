import { fmtVi } from '@smtf/sim';
import type { SignalView } from '@smtf/shared';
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
        <p>Chưa có trục làn sóng xanh trong mạng.</p>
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
        <rect x={PAD_L} y={PAD_T} width={W - PAD_L - PAD_R} height={H - PAD_T - PAD_B} fill="#f8fafc" stroke="#cbd5e1" />
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const t = f * winS;
          return (
            <g key={f}>
              <line x1={PAD_L} x2={W - PAD_R} y1={yOf(t)} y2={yOf(t)} stroke="#e2e8f0" />
              <text x={PAD_L - 4} y={yOf(t) + 3} textAnchor="end" fontSize={9} fill="#475569">{fmtVi(Math.round(t), 0)}s</text>
            </g>
          );
        })}
        {plans.map((p) => (
          <g key={p.id}>
            <line x1={xOf(p.distanceM)} x2={xOf(p.distanceM)} y1={PAD_T} y2={H - PAD_B} stroke="#94a3b8" strokeDasharray="2 2" />
            {greenBands(p.cycleS, p.offsetS, p.greensS, p.axisGroup, winS).map((b, bi) => (
              <rect
                key={bi} data-testid={`wave-band-${p.id}-${bi}`}
                x={xOf(p.distanceM) - 7} y={yOf(b.startS)} width={14} height={Math.max(1, yOf(b.endS) - yOf(b.startS))}
                fill="#22c55e" fillOpacity={0.75}
              />
            ))}
            <text x={xOf(p.distanceM)} y={H - PAD_B + 13} textAnchor="middle" fontSize={9} fill="#334155">{p.id}</text>
            <text x={xOf(p.distanceM)} y={H - PAD_B + 24} textAnchor="middle" fontSize={8} fill="#475569">{fmtVi(Math.round(p.distanceM), 0)} m</text>
          </g>
        ))}
        <line x1={PAD_L} x2={W - PAD_R} y1={yOf(tMarker)} y2={yOf(tMarker)} stroke="#2563eb" strokeWidth={1.5} strokeDasharray="4 2" />
        <text x={W - PAD_R} y={yOf(tMarker) - 3} textAnchor="end" fontSize={9} fill="#1d4ed8">t = {fmtVi(simTimeS, 0)} s</text>
      </svg>
      <p className="hint">Vận tốc mục tiêu {fmtVi(targetKmh, 0)} km/h · quãng đường dọc trục (m) · cửa sổ {fmtVi(Math.round(winS), 0)} s</p>
    </section>
  );
}
