import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';

function watch(page: Page): { errors: string[]; requests: string[] } {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requests.push(req.url()));
  return { errors, requests };
}

const num = async (page: Page, testId: string): Promise<number> => Number(await page.getByTestId(testId).getAttribute('data-value'));

test('nạp kịch bản sáng cao điểm, chạy 10×: xe được vẽ trên bản đồ, thời gian sim tăng', async ({ page }) => {
  const w = watch(page);
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  // Mở trang là tự nạp sẵn kịch bản mặc định: dropdown phản ánh đúng kịch bản đã nạp, bấm Chạy được ngay.
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByTestId('sim-scenario').locator('option')).toHaveCount(5); // gồm kịch bản cao điểm tăng dần
  await expect(page.getByTestId('sim-scenario').locator('option', { hasText: 'Cao điểm tăng dần' })).toHaveCount(1);
  await expect(page.getByTestId('sim-scenario')).toHaveValue('sang-cao-diem');
  await expect(page.getByTestId('sim-play')).toBeEnabled();
  await expect(page.getByTestId('sim-load-hint')).toBeHidden();
  await expect(page.getByTestId('sim-load')).toBeEnabled();
  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-seed').fill('7');
  await page.getByTestId('sim-load').click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400'); // khởi động nóng
  await page.getByTestId('sim-speed-10').click();
  await page.getByTestId('sim-play').click();
  await expect(page.getByTestId('sim-play')).toHaveText('Tạm dừng');
  await expect.poll(() => num(page, 'stat-sim-time'), { timeout: 15_000 }).toBeGreaterThanOrEqual(20);
  await expect.poll(async () => Number(await page.getByTestId('vehicle-layer').getAttribute('data-vehicles-drawn')), { timeout: 10_000 })
    .toBeGreaterThan(100);
  expect(await num(page, 'stat-capacity')).toBeGreaterThanOrEqual(10);
  if (process.env.M2_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m2-mo-phong.png' });
  await page.getByTestId('sim-play').click();
  await expect(page.getByTestId('sim-play')).toHaveText('Chạy');
  const t = await num(page, 'stat-sim-time');
  await page.getByTestId('sim-step').click();
  await expect.poll(() => num(page, 'stat-sim-time')).toBe(t + 0.5);
  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});

test('tốc độ 1× mặc định: nạp kịch bản, bấm Chạy, thời gian mô phỏng tăng khỏi 0', async ({ page }) => {
  const w = watch(page);
  await page.goto('/?debug=1');
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByTestId('sim-scenario')).toHaveValue('sang-cao-diem');
  await expect(page.getByTestId('sim-play')).toBeEnabled();
  await expect(page.getByTestId('sim-load')).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByTestId('sim-speed-1')).toHaveAttribute('aria-pressed', 'true'); // 1× mặc định, không bấm đổi tốc độ
  await page.getByTestId('sim-load').click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400');
  await page.getByTestId('sim-play').click();
  await expect(page.getByTestId('sim-play')).toHaveText('Tạm dừng');
  await expect.poll(() => num(page, 'stat-sim-time'), { timeout: 15_000 }).toBeGreaterThan(0);
  expect(w.errors).toEqual([]);
});
