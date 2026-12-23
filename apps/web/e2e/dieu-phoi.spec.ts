import { expect, test } from '@playwright/test';

test('Quá đông: bấm tình huống thì AI giữ xe ở cửa ngõ thật, có danh sách lối giữ xe; công tắc tắt được', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('tab-area').click();
  await expect(page.getByTestId('mfd-active')).toHaveText('Đang theo dõi', { timeout: 15_000 });
  await page.getByTestId('tab-situation').click();
  await page.getByTestId('scene-gating').click();
  await expect(page.getByTestId('situation-state')).toContainText('đang chuẩn bị');
  await expect(page.getByTestId('situation-state')).toHaveText('đang diễn ra', { timeout: 60_000 }); // tua xong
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
