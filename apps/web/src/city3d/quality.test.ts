import { describe, expect, it } from 'vitest';
import { FpsGovernor, lowerQuality, QUALITY } from './quality.ts';

describe('nấc chất lượng', () => {
  it('ba nấc, tăng dần về tải: Nhẹ < Cân bằng < Đẹp', () => {
    expect(QUALITY.nhe.ratio).toBeLessThanOrEqual(QUALITY['can-bang'].ratio);
    expect(QUALITY['can-bang'].ratio).toBeLessThanOrEqual(QUALITY.dep.ratio);
    expect(QUALITY.nhe.shadow).toBe(0);
    expect(QUALITY['can-bang'].shadow).toBeGreaterThan(0);
    expect(QUALITY.dep.shadow).toBeGreaterThanOrEqual(QUALITY['can-bang'].shadow);
    expect(QUALITY.nhe.trees).toBeLessThan(QUALITY.dep.trees);
    expect(QUALITY.nhe.detail).toBeLessThan(QUALITY.dep.detail);
    expect(QUALITY.nhe.treeNear).toBeLessThan(QUALITY.dep.treeNear);
  });
  it('hạ nấc: Đẹp → Cân bằng → Nhẹ → không còn', () => {
    expect(lowerQuality('dep')).toBe('can-bang');
    expect(lowerQuality('can-bang')).toBe('nhe');
    expect(lowerQuality('nhe')).toBeNull();
  });
});

describe('gợi ý hạ nấc khi FPS thấp kéo dài', () => {
  const run = (g: FpsGovernor, fps: number, seconds: number, step = 0.5): string[] => {
    const out: string[] = [];
    for (let t = 0; t < seconds; t += step) out.push(g.feed(fps, step * 1000));
    return out;
  };
  it('FPS tốt thì không bao giờ gợi ý', () => {
    expect(run(new FpsGovernor(), 45, 60)).not.toContain('suggest');
  });
  it('FPS thấp liên tục đủ lâu thì gợi ý đúng một lần', () => {
    const r = run(new FpsGovernor(), 9, 40);
    expect(r.filter((x) => x === 'suggest').length).toBe(1);
  });
  it('không gợi ý trong thời gian khởi động', () => {
    expect(run(new FpsGovernor({ warmupS: 6, lowFps: 15, lowS: 8 }), 5, 5.9)).not.toContain('suggest');
  });
  it('FPS hồi phục giữa chừng thì đếm lại từ đầu', () => {
    const g = new FpsGovernor({ warmupS: 0, lowFps: 15, lowS: 8 });
    const r = [...run(g, 8, 6), ...run(g, 40, 2), ...run(g, 8, 6)];
    expect(r).not.toContain('suggest');
  });
  it('sau khi người dùng bỏ qua gợi ý thì im lặng', () => {
    const g = new FpsGovernor({ warmupS: 0, lowFps: 15, lowS: 4 });
    expect(run(g, 5, 10)).toContain('suggest');
    g.dismiss();
    expect(run(g, 5, 60)).not.toContain('suggest');
  });
});
