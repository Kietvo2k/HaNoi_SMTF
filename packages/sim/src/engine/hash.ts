// FNV-1a 32 bit trên byte. Dùng cho hash trạng thái hồi quy (spec mục 10).
export function fnv1a32(bytes: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Băm các byte của Float64Array, trả 8 ký tự hex. -0 và 0 cho hash khác nhau (khác byte). */
export function hashFloat64(values: Float64Array): string {
  return fnv1a32(new Uint8Array(values.buffer, values.byteOffset, values.byteLength)).toString(16).padStart(8, '0');
}
