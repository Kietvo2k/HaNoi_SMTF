import { expect, test } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';

function parseViNumber(text: string): number {
  return Number(text.replaceAll('.', ''));
}

test('bản đồ mạng đường Hồ Gươm hiện ra kèm thống kê', async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requests.push(req.url()));
  await page.goto('/');
  const mapEl = page.locator('[data-map-ready="true"]');
  await expect(mapEl).toBeVisible({ timeout: 30_000 });
  await expect(mapEl).toHaveAttribute('data-rendered-duong', /^\d+$/, { timeout: 30_000 });
  await expect(mapEl).toHaveAttribute('data-rendered-den', /^\d+$/, { timeout: 30_000 });
  await expect(mapEl).toHaveAttribute('data-rendered-nuoc', /^\d+$/, { timeout: 30_000 });
  await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
  expect(Number(await mapEl.getAttribute('data-rendered-duong'))).toBeGreaterThan(100);
  expect(Number(await mapEl.getAttribute('data-rendered-den'))).toBeGreaterThanOrEqual(8);
  expect(Number(await mapEl.getAttribute('data-rendered-nuoc'))).toBeGreaterThanOrEqual(1);
  await page.getByTestId('tab-area').click();
  await page.getByTestId('more-numbers').locator('summary').click();
  expect(Number(await page.getByTestId('stat-signals').innerText())).toBeGreaterThanOrEqual(8);
  expect(parseViNumber(await page.getByTestId('stat-nodes').innerText())).toBeGreaterThanOrEqual(60);
  expect(parseViNumber(await page.getByTestId('stat-edges').innerText())).toBeGreaterThanOrEqual(60);
  await expect(page.getByText('© OpenStreetMap contributors')).toBeVisible();
  for (const url of requests) {
    const ok = url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:');
    expect(ok, `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(errors).toEqual([]);
  if (process.env.M1_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m1-mang-duong.png' });
});
