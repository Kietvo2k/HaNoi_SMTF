import { describe, expect, it } from 'vitest';
import { LAYER_COLORS, WATER_COLORS } from './palette.ts';

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const lum = (hex: string): number => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

describe('màu vỉa hè, bó vỉa và đất trong khối nhà', () => {
  it('vỉa hè đá lát xám ấm (không xanh lạnh): đỏ > lam rõ rệt', () => {
    const [r, , b] = rgb(LAYER_COLORS.sidewalk);
    expect(r - b).toBeGreaterThan(0.06);
  });
  it('bó vỉa sáng hơn vỉa hè', () => {
    expect(lum(LAYER_COLORS.curb)).toBeGreaterThan(lum(LAYER_COLORS.sidewalk) + 0.05);
  });
  it('đất/sân trong khối nhà màu be nhạt, khác hẳn vỉa hè (ấm hơn, đậm màu hơn)', () => {
    const [gr, gg, gb] = rgb(LAYER_COLORS.ground);
    const [sr, sg, sb] = rgb(LAYER_COLORS.sidewalk);
    expect(gr - gb).toBeGreaterThan((sr - sb) + 0.08);
    expect(lum(LAYER_COLORS.ground)).toBeGreaterThan(0.6);
    const dist = Math.hypot(gr - sr, gg - sg, gb - sb);
    expect(dist).toBeGreaterThan(0.1);
  });
});

describe('màu nước sông Hồng', () => {
  it('phù sa đỏ nâu sáng (đỏ > lục > lam, kênh sáng nhất cao hơn nâu bùn cũ #7d5c3e), không đen sẫm', () => {
    const [r, g, b] = rgb(WATER_COLORS.river);
    const [or, , ob] = rgb('#7d5c3e');
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(r - b).toBeGreaterThan(r - ob);
    expect(r - b).toBeGreaterThan(0.3);
    expect(lum(WATER_COLORS.river)).toBeGreaterThan(0.38);
    expect(r).toBeGreaterThan(or + 0.06);
  });
  it('hồ Gươm vẫn xanh ngọc (lục > đỏ)', () => {
    const [r, g] = rgb(WATER_COLORS.lake);
    expect(g).toBeGreaterThan(r);
  });
});
