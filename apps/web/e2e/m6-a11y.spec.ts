import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const summarize = (violations: Array<{ id: string; impact?: string | null; help: string; nodes: Array<{ target: unknown[] }> }>) =>
  violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 4).map((n) => n.target) }));

test('M6 a11y: axe không báo vi phạm ở mọi mức trên trang chính và thuyết trình; tab/ô nhập có vai trò + nhãn', async ({ page }) => {
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-load').click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400', { timeout: 15_000 });

  // Kiểm tay bằng Playwright: tablist 5 tab, mỗi ô nhập/nút có tên đọc được.
  await expect(page.getByRole('tablist')).toHaveCount(1);
  await expect(page.getByRole('tab')).toHaveCount(5);
  for (const name of ['Giao lộ', 'Toàn khu', 'Điều phối', 'Nhật ký', 'Lớp']) {
    await expect(page.getByRole('tab', { name })).toBeVisible();
  }
  for (const name of ['Kịch bản', 'Seed']) {
    await expect(page.getByLabel(name)).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Thuyết trình' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'So sánh' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'AI áp lực' })).toBeVisible();
  await page.getByTestId('tab-kpi').click();
  await expect(page.getByRole('button', { name: 'Gọi cứu thương' })).toBeVisible();

  const main = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(main.violations, JSON.stringify(summarize(main.violations), null, 2)).toEqual([]);

  // Quét lần lượt từng tab để phủ mọi bảng.
  for (const testId of ['tab-junction', 'tab-kpi', 'tab-mfd', 'tab-explain', 'tab-layers']) {
    await page.getByTestId(testId).click();
    await expect(page.getByRole('tabpanel')).toBeVisible();
    const tabScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(tabScan.violations, `${testId}: ${JSON.stringify(summarize(tabScan.violations), null, 2)}`).toEqual([]);
  }

  // Mở một cảnh thuyết trình và quét lại (thanh thuyết trình, nút Tiếp/Thoát).
  await page.getByTestId('present-toggle').click();
  await expect(page.getByTestId('present-bar')).toBeVisible();
  await expect(page.getByTestId('present-count')).toHaveText('Cảnh 1/6');
  const pres = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(pres.violations, JSON.stringify(summarize(pres.violations), null, 2)).toEqual([]);
});
