import { ALL_RED_S, YELLOW_S } from '../engine/params.ts';

export interface WebsterOptions { lostPerPhaseS: number; minCycleS: number; maxCycleS: number; minGreenS: number; maxY: number }

export const WEBSTER_DEFAULTS: Readonly<WebsterOptions> = Object.freeze({
  lostPerPhaseS: YELLOW_S + ALL_RED_S, minCycleS: 30, maxCycleS: 120, minGreenS: 7, maxY: 0.9,
});

export interface WebsterTiming {
  y: number[];        // tỉ số lưu lượng tới hạn từng pha
  Y: number;
  lostS: number;      // L = số pha × thời gian mất mát mỗi pha
  c0S: number;        // chu kỳ Webster chưa kẹp; Infinity nếu bão hoà
  cycleS: number;     // chu kỳ dùng thật (đã kẹp)
  greensS: number[];  // thời gian xanh hiệu dụng từng pha; Σ = cycleS − lostS
  saturated: boolean; // Y ≥ maxY: dùng chu kỳ tối đa
}

// Chia G theo tỉ lệ y; pha nào dưới xanh tối thiểu thì nâng lên, phần còn lại chia lại cho các pha khác.
function splitGreen(y: readonly number[], G: number, minG: number): number[] {
  const n = y.length;
  const fixed = new Array<boolean>(n).fill(false);
  let greens: number[] = [];
  for (let iter = 0; iter <= n; iter++) {
    const freeIdx = y.map((_, i) => i).filter((i) => !fixed[i]);
    const freeY = freeIdx.reduce((s, i) => s + y[i]!, 0);
    const freeG = G - (n - freeIdx.length) * minG;
    greens = y.map((v, i) => (fixed[i] ? minG : freeY > 0 ? (freeG * v) / freeY : freeG / freeIdx.length));
    let changed = false;
    greens.forEach((g, i) => {
      if (!fixed[i] && g < minG) {
        fixed[i] = true;
        changed = true;
      }
    });
    if (!changed) return greens;
  }
  return greens;
}

/** Đèn cố định Webster (spec mục 5.2): C₀ = (1,5L + 5) / (1 − Y), chia xanh theo y. */
export function websterTiming(y: readonly number[], opts: WebsterOptions = WEBSTER_DEFAULTS): WebsterTiming {
  if (y.length === 0) throw new Error('Webster cần ít nhất một pha');
  for (const v of y) if (!Number.isFinite(v) || v < 0) throw new Error(`Tỉ số lưu lượng không hợp lệ: ${v}`);
  const n = y.length;
  const lostS = n * opts.lostPerPhaseS;
  const Y = y.reduce((s, v) => s + v, 0);
  const saturated = Y >= opts.maxY;
  const c0S = saturated ? Infinity : (1.5 * lostS + 5) / (1 - Y);
  let cycleS = Math.min(opts.maxCycleS, Math.max(opts.minCycleS, c0S));
  if (cycleS - lostS < n * opts.minGreenS) cycleS = lostS + n * opts.minGreenS;
  return { y: [...y], Y, lostS, c0S, cycleS, greensS: splitGreen(y, cycleS - lostS, opts.minGreenS), saturated };
}
