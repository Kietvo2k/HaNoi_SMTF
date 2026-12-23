import { expect, test } from '@playwright/test';

test('trang gốc mở được, có tiêu đề, không lỗi console', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('SMTF Hà Nội');
  await page.getByTestId('tab-area').click();
  await page.getByTestId('more-numbers').locator('summary').click();
  await expect(page.getByText('một xe máy tính 0,3 PCU')).toBeVisible();
  expect(errors).toEqual([]);
});
