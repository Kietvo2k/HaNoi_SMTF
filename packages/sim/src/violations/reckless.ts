// Xe "liều" (spec mục 5.5, ref mục 4.1): quyết định tất định theo (seed, vehicleId), không dùng chung
// luồng RNG sinh xe. p1 ≤ p2 ⇒ tập xe liều của p1 là tập con của p2. Không áp cho buýt.
export const RECKLESS_NONE = 0;
export const RECKLESS_RED = 1;
export const RECKLESS_WRONG_WAY = 2;
export const RECKLESS_BANNED_LEFT = 3;

export const DEFAULT_RECKLESS_SHARE = 0.02;
export const MAX_RECKLESS_SHARE = 0.2;
export const RED_LIGHT_SHARE = 0.6;
export const WRONG_WAY_SHARE = 0.2;

function mix32(seed: number, id: number, salt: number): number {
  let h = ((seed >>> 0) ^ Math.imul(id | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Số tất định trong [0, 1) theo (seed, vehicleId, muối). */
export function hash01(seed: number, id: number, salt = 0): number {
  if (!Number.isFinite(seed) || !Number.isInteger(id)) throw new Error(`hash01: seed/id không hợp lệ: ${seed}/${id}`);
  return mix32(seed, id, salt) / 4294967296;
}

/** Xe liều khi hash01(seed, id) < p; p = 0 ⇒ không bao giờ, p = 1 ⇒ luôn. */
export function isReckless(seed: number, vehicleId: number, p: number): boolean {
  if (!Number.isFinite(p) || p < 0 || p > 1) throw new Error(`Tỷ lệ xe liều phải trong 0..1, nhận ${p}`);
  if (!Number.isInteger(vehicleId) || vehicleId < 0) throw new Error(`vehicleId không hợp lệ: ${vehicleId}`);
  return hash01(seed, vehicleId, 0x5eed) < p;
}

/** Kiểu liều: 60% vượt đỏ, 20% đi sai chiều, 20% rẽ trái cấm. */
export function recklessKind(seed: number, vehicleId: number): number {
  const u = hash01(seed, vehicleId, 0xbada55);
  if (u < RED_LIGHT_SHARE) return RECKLESS_RED;
  if (u < RED_LIGHT_SHARE + WRONG_WAY_SHARE) return RECKLESS_WRONG_WAY;
  return RECKLESS_BANNED_LEFT;
}
