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

test('đèn thông minh: vòng pha, hover áp lực, đổi chế độ, ép pha tay, biểu đồ làn sóng xanh', async ({ page }) => {
  const w = watch(page);
  await page.goto('/');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-seed').fill('7');
  await page.getByTestId('sim-load').click();
  const layer = page.getByTestId('signal-layer');
  await expect(layer).toHaveAttribute('data-controllers', '24', { timeout: 15_000 });

  // M6: lớp làn sóng xanh mặc định tắt theo spec mục 6; bật trong tab Lớp hiển thị.
  await page.getByTestId('tab-layers').click();
  await page.getByTestId('layer-green-wave').check();
  const chart = page.getByTestId('green-wave-chart');
  await expect(chart).toBeVisible();
  await expect(chart.locator('rect[fill="#22c55e"]').first()).toBeVisible();
  await expect(chart).toContainText('c:n75617751');
  await expect(chart).toContainText('c:n75618029');

  const ring = page.getByTestId('signal-ring-c:n75618029');
  await expect(ring).toBeVisible();
  await ring.hover();
  const tip = page.getByTestId('signal-tooltip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('áp lực');
  await expect(tip).toContainText('chờ');

  await page.getByTestId('signal-mode-max-pressure').click();
  await expect(page.getByTestId('signal-mode-max-pressure')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('sim-speed-10').click();
  await page.getByTestId('sim-play').click();
  await expect.poll(async () => Number(await page.getByTestId('stat-sim-time').getAttribute('data-value')), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(10);
  await page.getByTestId('sim-play').click();

  await ring.click();
  await expect(page.getByTestId('signal-controller')).toHaveValue('c:n75618029');
  await expect(page.getByTestId('signal-pressure-0')).toHaveAttribute('data-value', /^-?\d+\.\d+$/);
  await page.getByTestId('signal-duration').fill('20');
  await page.getByTestId('signal-force-0').click();
  const remaining = page.getByTestId('signal-manual-remaining');
  await expect(remaining).toBeVisible({ timeout: 10_000 });
  expect(Number.parseFloat((await remaining.innerText()).replace(',', '.'))).toBeGreaterThan(0);

  if (process.env.M4_SCREENSHOT) {
    await ring.hover();
    await page.screenshot({ path: '../../docs/screens/m4-den-thong-minh.png' });
  }
  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});
