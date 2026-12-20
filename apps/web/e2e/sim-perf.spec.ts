import { expect, test } from '@playwright/test';

// Đo hiệu năng nhạy CPU: chạy tuần tự trong project Playwright riêng (workers: 1), sau các bài khác.
test.describe.configure({ mode: 'serial' });

// Tiêu chí M2 (spec mục 9): 3.000 xe chạy ≥ 10× thời gian thật trong Worker.
test('thử tải: ≥ 3.000 xe trong Worker, khả năng ≥ 10× và thực chạy ≈ 10× thời gian thật', async ({ page }) => {
  await page.goto('/?debug=1');
  await page.waitForFunction(() => window.__smtfSim?.state().status === 'ready', null, { timeout: 15_000 });
  await page.evaluate(async () => {
    const sim = window.__smtfSim!;
    await sim.send({ type: 'setScenario', scenarioId: 'thu-tai-3000', seed: 1 });
    await sim.send({ type: 'setSpeed', speed: 10 });
    await sim.send({ type: 'play' });
  });
  // Đợi 3 lần thống kê (3 giây đồng hồ) để có số đo ổn định.
  await page.waitForFunction(() => (window.__smtfSim!.state().stats?.simTimeS ?? 0) >= 30, null, { timeout: 20_000 });
  const s = await page.evaluate(() => window.__smtfSim!.state().stats!);
  console.log(`Worker: ${s.active} xe, khả năng ${s.capacityX?.toFixed(1)}×, thực chạy ${s.achievedX?.toFixed(2)}×`);
  expect(s.active).toBeGreaterThanOrEqual(3000);
  expect(s.capacityX).not.toBeNull();
  expect(s.capacityX!).toBeGreaterThanOrEqual(10);
  expect(s.achievedX!).toBeGreaterThanOrEqual(9.5);
  await expect.poll(async () => Number(await page.getByTestId('vehicle-layer').getAttribute('data-vehicles-drawn'))).toBeGreaterThan(1000);
  if (process.env.M2_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m2-thu-tai-3000.png' });
});
