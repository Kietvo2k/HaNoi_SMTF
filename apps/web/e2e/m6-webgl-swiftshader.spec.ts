import { expect, test } from '@playwright/test';

// Cùng tham số Chromium như test thực tế (SwiftShader legacy): bắt lỗi biên dịch shader nếu app để lọt pageerror.
test.use({
  launchOptions: {
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  },
});

test('WebGL SwiftShader: tải trang không ném pageerror hay console error, bản đồ vẫn dựng xong các lớp', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  const mapEl = page.locator('[data-map-ready="true"]');
  await expect(mapEl).toBeVisible({ timeout: 30_000 });
  await expect(mapEl).toHaveAttribute('data-rendered-duong', /^\d+$/, { timeout: 30_000 });
  await expect(mapEl).toHaveAttribute('data-rendered-den', /^\d+$/, { timeout: 30_000 });
  expect(errors).toEqual([]);
});
