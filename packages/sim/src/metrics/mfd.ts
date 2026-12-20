// MFD vùng (spec mục 5.3, ref mục 1): mật độ k (PCU/km/làn), lưu lượng q (PCU/giờ/làn), ước lượng k_c
// từ chuỗi mẫu benchmark của khu bằng chia ô + trung vị + làm mượt 3 ô. TS thuần, tất định.
export interface RegionEdge { id: string; lengthKm: number; lanes: number; open: boolean }
export interface MfdSample { k: number; q: number }

function activeEdges(edges: readonly RegionEdge[]): RegionEdge[] {
  const out: RegionEdge[] = [];
  for (const e of edges) {
    if (!e.open) continue;
    if (!(e.lengthKm > 0) || !Number.isFinite(e.lengthKm)) throw new Error(`MFD: cạnh ${e.id} có chiều dài không hợp lệ: ${e.lengthKm}`);
    if (!Number.isInteger(e.lanes) || e.lanes < 1) throw new Error(`MFD: cạnh ${e.id} có số làn không hợp lệ: ${e.lanes}`);
    out.push(e);
  }
  if (out.length === 0) throw new Error('MFD: vùng rỗng (không có cạnh đang mở)');
  return out;
}

/** Dung tích vùng A = Σ L_e·n_e (km·làn); ném lỗi nếu vùng rỗng hoặc A ≤ 0. */
export function regionCapacity(edges: readonly RegionEdge[]): number {
  let a = 0;
  for (const e of activeEdges(edges)) a += e.lengthKm * e.lanes;
  if (!(a > 0) || !Number.isFinite(a)) throw new Error(`MFD: dung tích vùng phải > 0, nhận ${a}`);
  return a;
}

/** Mật độ k = Σ P_e / A (PCU/km/làn); cạnh đóng bị loại khỏi cả tử và mẫu. */
export function regionDensity(pcuByEdge: ReadonlyMap<string, number>, edges: readonly RegionEdge[]): number {
  const es = activeEdges(edges);
  const a = regionCapacity(es);
  let sum = 0;
  for (const e of es) {
    const p = pcuByEdge.get(e.id) ?? 0;
    if (!Number.isFinite(p) || p < 0) throw new Error(`MFD: PCU cạnh ${e.id} không hợp lệ: ${p}`);
    sum += p;
  }
  return sum === 0 ? 0 : sum / a;
}

/** Lưu lượng tức thời q = Σ P_e·v_e / A (PCU/giờ/làn), v_e tính km/h. */
export function regionFlow(
  pcuByEdge: ReadonlyMap<string, number>, speedKmhByEdge: ReadonlyMap<string, number>, edges: readonly RegionEdge[],
): number {
  const es = activeEdges(edges);
  const a = regionCapacity(es);
  let sum = 0;
  for (const e of es) {
    const p = pcuByEdge.get(e.id) ?? 0;
    const v = speedKmhByEdge.get(e.id) ?? 0;
    if (!Number.isFinite(p) || p < 0) throw new Error(`MFD: PCU cạnh ${e.id} không hợp lệ: ${p}`);
    if (!Number.isFinite(v) || v < 0) throw new Error(`MFD: tốc độ cạnh ${e.id} không hợp lệ: ${v}`);
    sum += p * v;
  }
  return sum === 0 ? 0 : sum / a;
}

export interface KcOptions { binWidth: number; minPerBin: number; smoothWindow: 3 }
export type KcResult =
  | { ok: true; kc: number; qMax: number; bins: ReadonlyArray<{ center: number; q: number }> }
  | { ok: false; error: 'INSUFFICIENT_DATA' | 'NO_PEAK' };

const DEFAULT_OPTS: KcOptions = { binWidth: 2, minPerBin: 20, smoothWindow: 3 };

function median(xs: number[]): number {
  xs.sort((a, b) => a - b);
  const m = xs.length >> 1;
  return xs.length % 2 === 1 ? xs[m]! : (xs[m - 1]! + xs[m]!) / 2;
}

/** Ước lượng k_c = tâm ô có q trung vị làm mượt 3 ô lớn nhất; từ chối nếu thiếu dữ liệu hoặc đỉnh ở rìa. */
export function estimateKc(samples: readonly MfdSample[], opts: Partial<KcOptions> = {}): KcResult {
  const o = { ...DEFAULT_OPTS, ...opts };
  if (!(o.binWidth > 0) || !Number.isFinite(o.binWidth)) throw new Error(`ước lượng k_c: binWidth không hợp lệ: ${o.binWidth}`);
  if (!Number.isInteger(o.minPerBin) || o.minPerBin < 1) throw new Error(`ước lượng k_c: minPerBin không hợp lệ: ${o.minPerBin}`);
  if (o.smoothWindow !== 3) throw new Error(`ước lượng k_c: chỉ hỗ trợ cửa sổ làm mượt 3, nhận ${o.smoothWindow}`);
  const bins = new Map<number, number[]>();
  for (const s of samples) {
    if (!Number.isFinite(s.k) || s.k < 0) throw new Error(`ước lượng k_c: mật độ mẫu không hợp lệ: ${s.k}`);
    if (!Number.isFinite(s.q) || s.q < 0) throw new Error(`ước lượng k_c: lưu lượng mẫu không hợp lệ: ${s.q}`);
    const j = Math.floor(s.k / o.binWidth);
    const arr = bins.get(j);
    if (arr) arr.push(s.q);
    else bins.set(j, [s.q]);
  }
  const valid: Array<{ j: number; center: number; q: number }> = [];
  for (const [j, qs] of bins) {
    if (qs.length < o.minPerBin) continue;
    valid.push({ j, center: (j + 0.5) * o.binWidth, q: median(qs) });
  }
  valid.sort((a, b) => a.center - b.center);
  if (valid.length < 5) return { ok: false, error: 'INSUFFICIENT_DATA' };
  const raw = new Map(valid.map((v) => [v.j, v.q]));
  const smoothed: Array<{ center: number; q: number }> = [];
  let bestIdx = 0;
  for (let i = 0; i < valid.length; i++) {
    const v = valid[i]!;
    let sum = raw.get(v.j)!;
    let n = 1;
    const left = raw.get(v.j - 1);
    const right = raw.get(v.j + 1);
    if (left !== undefined) { sum += left; n++; }
    if (right !== undefined) { sum += right; n++; }
    const q = sum / n;
    smoothed.push({ center: v.center, q });
    if (q > smoothed[bestIdx]!.q) bestIdx = i; // hoà: giữ ô nhỏ hơn (xuất hiện trước)
  }
  if (bestIdx === 0 || bestIdx === valid.length - 1) return { ok: false, error: 'NO_PEAK' };
  const best = smoothed[bestIdx]!;
  return { ok: true, kc: best.center, qMax: best.q, bins: smoothed };
}

// Vòng B: ước lượng k_c theo ô mật độ cố định (mặc định 1 PCU/km/làn), q trung bình mỗi ô,
// k_c = tâm ô có q trung bình lớn nhất; chỉ giữ ô đủ mẫu (mặc định ≥ 5). Không làm mượt.
export interface KcBinStat { center: number; qMean: number; samples: number }
export interface KcMeanOptions { binWidth: number; minPerBin: number }
export type KcMeanResult =
  | { ok: true; kc: number; qMax: number; bins: KcBinStat[] }
  | { ok: false; error: 'INSUFFICIENT_DATA' };

const DEFAULT_MEAN_OPTS: KcMeanOptions = { binWidth: 1, minPerBin: 5 };

export function estimateKcByBinMean(
  samples: readonly MfdSample[], opts: Partial<KcMeanOptions> = {},
): KcMeanResult {
  const o = { ...DEFAULT_MEAN_OPTS, ...opts };
  if (!(o.binWidth > 0) || !Number.isFinite(o.binWidth)) throw new Error(`ước lượng k_c: binWidth không hợp lệ: ${o.binWidth}`);
  if (!Number.isInteger(o.minPerBin) || o.minPerBin < 1) throw new Error(`ước lượng k_c: minPerBin không hợp lệ: ${o.minPerBin}`);
  const acc = new Map<number, { sum: number; n: number }>();
  for (const s of samples) {
    if (!Number.isFinite(s.k) || s.k < 0) throw new Error(`ước lượng k_c: mật độ mẫu không hợp lệ: ${s.k}`);
    if (!Number.isFinite(s.q) || s.q < 0) throw new Error(`ước lượng k_c: lưu lượng mẫu không hợp lệ: ${s.q}`);
    const j = Math.floor(s.k / o.binWidth);
    const a = acc.get(j);
    if (a) { a.sum += s.q; a.n++; }
    else acc.set(j, { sum: s.q, n: 1 });
  }
  const bins: KcBinStat[] = [];
  for (const [j, a] of acc) {
    if (a.n < o.minPerBin) continue;
    bins.push({ center: (j + 0.5) * o.binWidth, qMean: a.sum / a.n, samples: a.n });
  }
  bins.sort((a, b) => a.center - b.center);
  if (bins.length === 0) return { ok: false, error: 'INSUFFICIENT_DATA' };
  let best = bins[0]!;
  for (let i = 1; i < bins.length; i++) if (bins[i]!.qMean > best.qMean) best = bins[i]!; // hoà giữ tâm nhỏ hơn
  return { ok: true, kc: best.center, qMax: best.qMean, bins };
}

export interface SeedMfdSamples { seed: number; samples: readonly MfdSample[] }
export interface KcBootstrapOptions extends Partial<KcMeanOptions> { resamples?: number; seed?: number }
export interface KcBootstrapResult {
  method: 'seed'; resamples: number; used: number; seed: number; ci95: [number, number] | null;
}

const quantile = (sorted: readonly number[], p: number): number => {
  const pos = p * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
};

/** Bootstrap KTC 95% cho k_c: lấy lại theo cụm seed (có hoàn lại), RNG tất định, ≥ 200 lần. */
export function bootstrapKcBySeed(
  groups: readonly SeedMfdSamples[], opts: KcBootstrapOptions = {},
): KcBootstrapResult {
  if (groups.length === 0) throw new Error('bootstrap k_c: cần ít nhất một cụm seed');
  if (groups.some((g) => !Number.isFinite(g.seed) || g.samples.length === 0)) {
    throw new Error('bootstrap k_c: cụm seed không hợp lệ hoặc rỗng');
  }
  const resamples = opts.resamples ?? 500;
  if (!Number.isInteger(resamples) || resamples < 200) {
    throw new Error(`bootstrap k_c: số lần lấy lại phải nguyên ≥ 200, nhận ${resamples}`);
  }
  const baseSeed = opts.seed ?? 20261221;
  if (!Number.isInteger(baseSeed)) throw new Error(`bootstrap k_c: seed RNG không hợp lệ: ${baseSeed}`);
  let state = baseSeed >>> 0;
  const nextU = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const kcs: number[] = [];
  for (let r = 0; r < resamples; r++) {
    const merged: MfdSample[] = [];
    for (let k = 0; k < groups.length; k++) {
      const idx = Math.min(groups.length - 1, Math.floor(nextU() * groups.length));
      merged.push(...groups[idx]!.samples);
    }
    const res = estimateKcByBinMean(merged, {
      ...(opts.binWidth !== undefined ? { binWidth: opts.binWidth } : {}),
      ...(opts.minPerBin !== undefined ? { minPerBin: opts.minPerBin } : {}),
    });
    if (res.ok) kcs.push(res.kc);
  }
  if (kcs.length === 0) return { method: 'seed', resamples, used: 0, seed: baseSeed, ci95: null };
  kcs.sort((a, b) => a - b);
  return { method: 'seed', resamples, used: kcs.length, seed: baseSeed, ci95: [quantile(kcs, 0.025), quantile(kcs, 0.975)] };
}
