// Làm mượt hàm mũ có xu hướng (Holt) cho chuỗi mật độ PCU của từng cạnh (spec mục 5.1, ref mục 4).
// Mỗi cạnh một bộ lọc (level, trend, số mẫu); mọi hàm là hàm thuần trên trạng thái truyền vào.
export interface HoltParams { alpha: number; beta: number; phi: number }
export const DEFAULT_HOLT_PARAMS: Readonly<HoltParams> = Object.freeze({ alpha: 0.4, beta: 0.2, phi: 1 });

export interface HoltState {
  level: Float64Array;
  trend: Float64Array;
  samples: Uint32Array;
}

export function createHolt(edgeCount: number): HoltState {
  if (!Number.isInteger(edgeCount) || edgeCount < 0) throw new Error(`Holt: số cạnh không hợp lệ: ${edgeCount}`);
  return {
    level: new Float64Array(edgeCount), trend: new Float64Array(edgeCount), samples: new Uint32Array(edgeCount),
  };
}

/** Cạnh vừa mở lại sau khi đóng: xoá bộ lọc để mẫu kế tiếp là mẫu đầu. */
export function resetHoltEdge(s: HoltState, e: number): void {
  s.level[e] = 0;
  s.trend[e] = 0;
  s.samples[e] = 0;
}

function checkParams(p: HoltParams): void {
  if (!(p.alpha > 0 && p.alpha <= 1) || !(p.beta >= 0 && p.beta <= 1) || !(p.phi > 0 && p.phi <= 1)) {
    throw new Error(`Holt: tham số không hợp lệ (α=${p.alpha}, β=${p.beta}, φ=${p.phi})`);
  }
}

/** Cập nhật bộ lọc với một mẫu mỗi cạnh. Mẫu đầu: ℓ = y, b = 0; mẫu hai: ℓ = y, b = y₂ − y₁. */
export function holtUpdate(s: HoltState, y: Float64Array, p: HoltParams = DEFAULT_HOLT_PARAMS): void {
  checkParams(p);
  const E = s.level.length;
  if (y.length < E) throw new Error(`Holt: cần mẫu dài ≥ ${E}, nhận ${y.length}`);
  for (let e = 0; e < E; e++) {
    const sample = y[e]!;
    if (!Number.isFinite(sample) || sample < 0) throw new Error(`Holt: mẫu âm hoặc không hữu hạn ở cạnh ${e}: ${sample}`);
    const n = s.samples[e]!;
    if (n === 0) {
      s.level[e] = sample;
      s.trend[e] = 0;
      s.samples[e] = 1;
    } else if (n === 1) {
      // Mẫu hai: dùng xu hướng khởi tạo b = y₂ − y₁ rồi cập nhật có giảm chấn như công thức chung.
      const prev = s.level[e]!;
      const b0 = sample - prev;
      const level = p.alpha * sample + (1 - p.alpha) * (prev + p.phi * b0);
      s.trend[e] = p.beta * (level - prev) + (1 - p.beta) * p.phi * b0;
      s.level[e] = level;
      s.samples[e] = 2;
    } else {
      const prev = s.level[e]!;
      const trend = s.trend[e]!;
      const level = p.alpha * sample + (1 - p.alpha) * (prev + p.phi * trend);
      s.trend[e] = p.beta * (level - prev) + (1 - p.beta) * p.phi * trend;
      s.level[e] = level;
      s.samples[e] = n + 1;
    }
  }
}

/** Dự báo h chu kỳ tới, chặn vào [0, 3c]; h không nguyên làm tròn lên. */
export function holtForecast(
  s: HoltState, h: number, p: HoltParams, capacityPcu: Float64Array, out: Float64Array,
): void {
  checkParams(p);
  const E = s.level.length;
  if (!(h > 0) || !Number.isFinite(h)) throw new Error(`Holt: tầm dự báo phải > 0, nhận ${h}`);
  if (capacityPcu.length < E || out.length < E) throw new Error(`Holt: cần mảng sức chứa/đích dài ≥ ${E}`);
  const steps = Math.ceil(h);
  // Hệ số nhân của xu hướng: h khi φ = 1; φ + φ² + … + φ^h khi φ < 1.
  let factor = 0;
  let pow = 1;
  for (let k = 0; k < steps; k++) {
    pow *= p.phi;
    factor += pow;
  }
  for (let e = 0; e < E; e++) {
    const c = capacityPcu[e]!;
    if (!(c > 0) || !Number.isFinite(c)) throw new Error(`Holt: sức chứa cạnh ${e} không hợp lệ: ${c}`);
    const raw = s.level[e]! + factor * s.trend[e]!;
    out[e] = Math.min(Math.max(raw, 0), 3 * c);
  }
}
