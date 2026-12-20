import type { BenchMode, Sample } from './harness.ts';
import { meanCi95, type Ci95 } from './stats.ts';

export type KpiKey = keyof Sample;

export const KPI_KEYS: readonly KpiKey[] = Object.freeze([
  'avgWaitS', 'maxQueue', 'throughputPcuPerMin', 'avgTripS', 'avoidedJams', 'pendingVehicles',
]);

export const KPI_LABELS: Readonly<Record<KpiKey, string>> = Object.freeze({
  avgWaitS: 'Thời gian chờ TB (s, mọi xe đã vào mạng)',
  maxQueue: 'Hàng đợi dài nhất (xe)',
  throughputPcuPerMin: 'Thông lượng (PCU/phút)',
  avgTripS: 'Thời gian chuyến TB (s)',
  avoidedJams: 'Xe né kẹt',
  pendingVehicles: 'Xe chờ vào mạng (xe, phụ)',
});

export interface ModeSummary {
  mode: BenchMode;
  runs: number;
  kpi: Record<KpiKey, Ci95 | null>;
}

export interface ScenarioSummary {
  scenarioId: string;
  scenarioName: string;
  modes: ModeSummary[];
}

export function summarizeMode(mode: BenchMode, samples: readonly Sample[]): ModeSummary {
  if (samples.length === 0) throw new Error(`Không có mẫu cho chế độ ${mode}`);
  const kpi = {} as Record<KpiKey, Ci95 | null>;
  for (const key of KPI_KEYS) {
    const values = samples.map((s) => s[key]);
    const missing = values.some((v) => typeof v !== 'number' || !Number.isFinite(v));
    kpi[key] = missing ? null : meanCi95(values as number[]);
  }
  return { mode, runs: samples.length, kpi };
}

export function summarizeScenario(
  scenarioId: string, scenarioName: string, byMode: ReadonlyArray<{ mode: BenchMode; samples: readonly Sample[] }>,
): ScenarioSummary {
  return { scenarioId, scenarioName, modes: byMode.map((m) => summarizeMode(m.mode, m.samples)) };
}

/** Chế độ thông minh thắng đường cơ sở về thời gian chờ: cận trên KTC 95% (thông minh) < cận dưới (cơ sở). */
export function smartBeatsBaseline(s: ScenarioSummary, smart: BenchMode = 'max-pressure', baseline: BenchMode = 'fixed'): boolean {
  const a = s.modes.find((m) => m.mode === smart);
  const b = s.modes.find((m) => m.mode === baseline);
  if (!a || !b) return false;
  const smartWait = a.kpi.avgWaitS;
  const baseWait = b.kpi.avgWaitS;
  if (smartWait === null || baseWait === null) return false;
  return smartWait.high < baseWait.low;
}

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export function formatReport(summaries: readonly ScenarioSummary[], meta: { seeds: number; simSeconds: number }): string {
  const lines: string[] = [];
  lines.push(`Benchmark đèn tín hiệu: ${meta.seeds} seed × ${meta.simSeconds} s mô phỏng mỗi lần chạy, KTC 95% t-Student (trung bình ± nửa rộng)`);
  for (const s of summaries) {
    lines.push('');
    lines.push(`Kịch bản: ${s.scenarioName} (${s.scenarioId})`);
    for (const m of s.modes) {
      lines.push(`  ${m.mode} (${m.runs} lần chạy)`);
      for (const key of KPI_KEYS) {
        const c = m.kpi[key];
        if (c === null) lines.push(`    ${KPI_LABELS[key]}: thiếu số liệu`);
        else lines.push(`    ${KPI_LABELS[key]}: ${fmt.format(c.mean)} ± ${fmt.format(c.halfWidth)}  [${fmt.format(c.low)}, ${fmt.format(c.high)}]`);
      }
    }
    const a = s.modes.find((m) => m.mode === 'max-pressure');
    const b = s.modes.find((m) => m.mode === 'fixed');
    const missing = !a || !b || a.kpi.avgWaitS === null || b.kpi.avgWaitS === null;
    const win = smartBeatsBaseline(s);
    lines.push(missing
      ? '  Kết luận: max-pressure KHÔNG THẮNG fixed về thời gian chờ (thiếu số liệu)'
      : `  Kết luận: max-pressure ${win ? 'THẮNG' : 'KHÔNG THẮNG'} fixed về thời gian chờ (KTC 95% ${win ? 'không chồng nhau' : 'chồng nhau'})`);
  }
  return lines.join('\n');
}
