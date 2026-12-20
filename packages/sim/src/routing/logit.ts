// Mô hình logit chọn đường (spec mục 5.1, ref mục 6): P_i ∝ exp(−θ · (cost_i − min cost)).
// Trừ min để ổn định số với chi phí lớn; đường có chi phí vô hạn bị loại trước khi tính.
export function logitProbabilities(costs: readonly number[], theta: number): number[] {
  if (!Number.isFinite(theta) || theta < 0) throw new Error(`logit: θ phải hữu hạn và ≥ 0, nhận ${theta}`);
  if (costs.length === 0) return [];
  for (const c of costs) if (Number.isNaN(c)) throw new Error('logit: chi phí không được là NaN');
  const finiteIdx: number[] = [];
  let min = Infinity;
  for (let i = 0; i < costs.length; i++) {
    const c = costs[i]!;
    if (!Number.isFinite(c)) continue;
    finiteIdx.push(i);
    if (c < min) min = c;
  }
  const out = new Array<number>(costs.length).fill(0);
  if (finiteIdx.length === 0) return out;
  let sum = 0;
  for (const i of finiteIdx) {
    const w = Math.exp(-theta * (costs[i]! - min));
    out[i] = w;
    sum += w;
  }
  if (!(sum > 0)) {
    // θ rất lớn có thể làm mọi trọng số trừ argmin underflow: trả xác suất tập trung vào chi phí nhỏ nhất.
    const best: number[] = [];
    for (const i of finiteIdx) if (costs[i] === min) best.push(i);
    for (const i of best) out[i] = 1 / best.length;
    return out;
  }
  for (const i of finiteIdx) out[i] = out[i]! / sum;
  return out;
}

/** Chọn chỉ số theo P và số u ∈ [0, 1); trả -1 nếu không có đường nào khả dĩ. */
export function logitPick(probs: readonly number[], u: number): number {
  if (probs.length === 0) return -1;
  if (!(u >= 0 && u < 1)) throw new Error(`logitPick: u phải trong [0, 1), nhận ${u}`);
  let cum = 0;
  for (let i = 0; i < probs.length; i++) {
    if (probs[i]! <= 0) continue;
    cum += probs[i]!;
    if (u < cum) return i;
  }
  for (let i = probs.length - 1; i >= 0; i--) if (probs[i]! > 0) return i;
  return -1;
}
