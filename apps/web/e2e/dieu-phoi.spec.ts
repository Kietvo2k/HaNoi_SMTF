import { expect, test } from '@playwright/test';

test('Điều phối: chạy thử giờ cao điểm thì bật thật, có danh sách lối giữ xe; công tắc tắt được', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('tab-mfd').click();
  await expect(page.getByTestId('mfd-active')).toHaveText('Đang theo dõi', { timeout: 15_000 });
  await page.getByTestId('dispatch-demo').click();
  await expect(page.getByTestId('dispatch-demo')).toContainText('Đang tua tới giờ cao điểm');
  await expect(page.getByTestId('dispatch-demo')).toHaveCount(0, { timeout: 60_000 }); // tua xong
  await expect(page.getByTestId('mfd-active')).toHaveAttribute('data-value', 'true');
  await expect(page.getByTestId('mfd-active')).toContainText('Đang điều phối');
  await expect(page.getByTestId('gate-list').locator('li')).toHaveCount(15); // 3 cửa ngõ có đèn + 12 đèn lắp thêm
  await expect(page.getByTestId('dispatch-zone')).toBeChecked();
  await expect(page.locator('.gating-meter:not(.off)[data-testid]')).toHaveCount(12);
  await page.getByTestId('dispatch-toggle').click(); // trạng thái do Worker trả về nên không dùng uncheck()
  await expect(page.getByTestId('mfd-active')).toHaveText('Đã tắt');
  await expect(page.getByTestId('dispatch-toggle')).not.toBeChecked();
  await expect(page.getByTestId('gate-list')).toHaveCount(0);
});
