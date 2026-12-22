import { describe, expect, it } from 'vitest';
import { assembleRings } from './rings.ts';

describe('ghép vòng đa giác từ các way', () => {
  it('nối các đoạn rời thành một vòng kín, kể cả đảo chiều', () => {
    const rings = assembleRings([
      [[0, 0], [1, 0]],
      [[1, 1], [1, 0]],
      [[1, 1], [0, 1]],
      [[0, 1], [0, 0]],
    ]);
    expect(rings.length).toBe(1);
    expect(rings[0]!.length).toBe(4);
  });
  it('way đã kín giữ nguyên, đoạn hở bị bỏ', () => {
    const rings = assembleRings([[[0, 0], [2, 0], [2, 2], [0, 0]], [[5, 5], [6, 6]]]);
    expect(rings.length).toBe(1);
  });
});
