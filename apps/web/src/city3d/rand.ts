// Số giả ngẫu nhiên tất định (băm số nguyên) dùng cho màu nhà, rải cây, cột đèn.
export function hash32(a: number, b = 0): number {
  let x = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/** Số trong [0,1) tất định theo (a, b). */
export const rand01 = (a: number, b = 0): number => hash32(a, b) / 4294967296;
