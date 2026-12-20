import { expect, test } from '@playwright/test';

test('bản đồ mạng đường Hồ Gươm hiện ra kèm thống kê', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
  expect(Number(await page.getByTestId('stat-signals').innerText())).toBeGreaterThanOrEqual(8);
  expect(Number(await page.getByTestId('stat-nodes').innerText())).toBeGreaterThanOrEqual(60);
  await expect(page.getByText('© OpenStreetMap contributors')).toBeVisible();
  expect(errors).toEqual([]);
  if (process.env.M1_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m1-mang-duong.png' });
});
