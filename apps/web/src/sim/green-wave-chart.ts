import type { SignalView } from '@smtf/shared';

// Khớp hằng YELLOW_S = 3, ALL_RED_S = 1 của packages/sim/src/engine/params.ts (không kéo @smtf/sim vào bundle chính).
const YELLOW_S = 3;
const ALL_RED_S = 1;

// Dữ liệu cho biểu đồ thời gian – quãng đường của làn sóng xanh (spec mục 5.2).
export interface GreenBand { startS: number; endS: number }

export interface WavePlan {
  id: string;
  distanceM: number;
  axisGroup: number;
  cycleS: number;
  offsetS: number;
  greensS: number[];
}

/** Ghép trục làn sóng xanh với kế hoạch từng bộ điều khiển, xếp theo quãng đường dọc trục. */
export function wavePlans(signals: SignalView): WavePlan[] {
  const byId = new Map(signals.controllers.map((c) => [c.id, c]));
  const out: WavePlan[] = [];
  for (const e of signals.wave.controllers) {
    const c = byId.get(e.controllerId);
    if (!c) continue;
    out.push({ id: c.id, distanceM: e.distanceM, axisGroup: e.axisGroup, cycleS: c.cycleS, offsetS: c.offsetS, greensS: c.greensS });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
}

/** Cửa sổ thời gian của biểu đồ: 2 chu kỳ lớn nhất (tối thiểu 60 s). */
export function waveWindowS(plans: readonly WavePlan[]): number {
  const maxCycle = plans.reduce((m, p) => Math.max(m, p.cycleS), 30);
  return Math.max(60, 2 * maxCycle);
}

/**
 * Các khoảng thời gian tuyệt đối [startS, endS] trong [0, windowS] mà nhóm pha `group` xanh,
 * theo quy ước của groupStateAt: thời gian cục bộ = (t + offsetS) mod cycleS.
 */
export function greenBands(
  cycleS: number, offsetS: number, greensS: readonly number[], group: number, windowS: number,
): GreenBand[] {
  if (!(cycleS > 0) || !(windowS > 0)) return [];
  if (greensS.length <= 1) return [{ startS: 0, endS: windowS }];
  let startLocal = 0;
  for (let g = 0; g < group; g++) startLocal += (greensS[g] ?? 0) + YELLOW_S + ALL_RED_S;
  const dur = greensS[group] ?? 0;
  if (!(dur > 0)) return [];
  const bands: GreenBand[] = [];
  const kMin = Math.floor((offsetS - startLocal) / cycleS) - 1;
  const kMax = Math.ceil((windowS + offsetS - startLocal) / cycleS) + 1;
  for (let k = kMin; k <= kMax; k++) {
    const startS = k * cycleS + startLocal - offsetS;
    const endS = startS + dur;
    const s = Math.max(0, startS);
    const e = Math.min(windowS, endS);
    if (e > s + 1e-9) bands.push({ startS: s, endS: e });
  }
  return bands;
}
