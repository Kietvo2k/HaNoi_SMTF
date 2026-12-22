import { describe, expect, it } from 'vitest';
import { roadWidth } from './roads.ts';

describe('độ rộng đường', () => {
  it('width > lanes × 3,25 > bảng theo lớp', () => {
    expect(roadWidth({ highway: 'primary', width: '14' })).toBe(14);
    expect(roadWidth({ highway: 'primary', lanes: '4' })).toBe(13);
    expect(roadWidth({ highway: 'residential' })).toBe(6);
    expect(roadWidth({ highway: 'footway' })).toBe(2);
    expect(roadWidth({ highway: 'primary_link' })).toBeCloseTo(roadWidth({ highway: 'primary' }) * 0.7);
  });
  it('đường một chiều có lanes dùng đúng số làn', () => {
    expect(roadWidth({ highway: 'secondary', lanes: '2', oneway: 'yes' })).toBe(6.5);
  });
});
