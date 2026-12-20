import type { AntiHerding } from './reroute.ts';

// Cấu hình + băm tất định của bộ điều phối định tuyến (tách khỏi routing-engine.ts để giữ tệp dưới 300 dòng).
// Spec 5.1: logit và trần 10% là luật của chu kỳ đổi đường; công tắc chống bầy đàn bật/tắt tải ảo.
export const ENGINE_ON: AntiHerding = Object.freeze({ logit: true, shuffle: true, cap: true, virtualLoad: true });
export const ENGINE_OFF: AntiHerding = Object.freeze({ logit: true, shuffle: false, cap: true, virtualLoad: false });

export function mix32(a: number, b: number, c: number): number {
  let h = ((a >>> 0) ^ Math.imul(b | 0, 0x9e3779b1) ^ Math.imul(c | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export const appScore = (seed: number, id: number): number => mix32(seed, id, 0x4852) / 4294967296;

export const sameRoute = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
