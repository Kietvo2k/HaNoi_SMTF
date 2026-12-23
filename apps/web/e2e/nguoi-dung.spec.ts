import { expect, test, type Page } from '@playwright/test';

// Chế độ người dùng thường (không ?debug): mô phỏng tự chạy, chỉ chọn dòng thời gian; bấm giao lộ thấy AI đang làm gì.
function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}
const time = async (page: Page): Promise<number> => Number(await page.getByTestId('timeline-time').getAttribute('data-value'));

test('mở trang là tự chạy với AI, không có nút Chạy/Dừng/tốc độ; kéo dòng thời gian tới và lùi đều chạy tiếp', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  await expect.poll(() => time(page), { timeout: 20_000 }).toBeGreaterThan(1);
  for (const id of ['sim-play', 'sim-step', 'sim-speed-10', 'sim-load', 'sim-seed']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByTestId('signal-mode-max-pressure')).toHaveAttribute('aria-pressed', 'true');

  const range = page.getByTestId('timeline-range');
  const state = page.getByTestId('timeline-state');
  await range.fill('300');
  await expect.poll(() => time(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(300);
  await expect(state).toHaveAttribute('data-seeking', 'false');
  const t = await time(page);
  await expect.poll(() => time(page), { timeout: 10_000 }).toBeGreaterThan(t); // tự chạy tiếp

  await range.fill('60'); // lùi lại
  await expect(state).toHaveAttribute('data-seeking', 'false', { timeout: 20_000 });
  await expect.poll(() => time(page), { timeout: 10_000 }).toBeLessThan(200);
  await expect(page.getByTestId('signal-mode-max-pressure')).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('slot-trua').click();
  await expect(page.getByTestId('slot-trua')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('timeline-time')).toContainText('11:00', { timeout: 10_000 });
  await expect.poll(() => time(page), { timeout: 10_000 }).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test('bấm giao lộ: camera nhận diện xe, số xe từng hướng, lý do của AI và nhật ký tại nút', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  await expect.poll(() => time(page), { timeout: 20_000 }).toBeGreaterThan(1);
  await page.getByTestId('tab-area').click();
  await page.getByTestId('signal-ring-c:n75618029').click();
  await expect(page.getByTestId('tab-junction')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('signal-controller')).toHaveValue('c:n75618029');
  await expect.poll(async () => Number(await page.getByTestId('junction-camera').getAttribute('data-detected')), { timeout: 20_000 }).toBeGreaterThan(0);
  expect(await page.getByTestId('junction-approach').count()).toBeGreaterThan(1);
  await expect(page.getByTestId('junction-why')).toContainText(/được đi|chuyển đèn|dọn nút/);
  await expect(page.getByTestId('junction-log').locator('li').first()).toContainText(/lượt [A-F] \(.+\): /, { timeout: 45_000 });
  expect(errors).toEqual([]);
});

test('bản đồ 2D luôn phẳng: kéo chuột phải không xoay, không nghiêng, không bật menu; xe nằm đúng mặt đường', async ({ page }) => {
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.__smtfMap?.firstVehicle() ?? null), { timeout: 15_000 }).not.toBeNull();
  await page.mouse.move(500, 350);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(640, 190, { steps: 10 });
  await page.mouse.up({ button: 'right' });
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(800);
  const off = await page.evaluate(() => window.__smtfMap!.maxRoadOffsetPx());
  expect(off.tilt).toBe(0);
  expect(off.bearing).toBe(0);
  await expect(page.getByTestId('edge-menu')).toBeHidden();
  expect(off.vehicles).toBeGreaterThan(100);
  expect(off.px).toBeLessThan(3); // sai số chiếu so với chính MapLibre, trước đây lệch hàng trăm px
});

test('theo dõi xe chạy vào giao lộ: bấm xe trong danh sách, vòng khoanh bám theo xe trên bản đồ', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  await expect.poll(() => time(page), { timeout: 20_000 }).toBeGreaterThan(1);
  const row = page.getByTestId('incoming').locator('button').last();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.click();
  await expect(page.getByTestId('selected-vehicle')).toBeVisible();
  const ring = page.getByTestId('track-ring');
  await expect(ring).toHaveText(/^#\d+$/);
  await expect(page.getByTestId('vehicle-id')).toHaveText((await ring.textContent())!);
  const at = () => ring.evaluate((el) => (el as HTMLElement).style.transform);
  const first = await at();
  await expect.poll(at, { timeout: 15_000 }).not.toBe(first);
  await page.getByTestId('vehicle-clear').click();
  await expect(ring).toBeHidden();
  expect(errors).toEqual([]);
});

test('tình huống chạy ở tốc độ thật, chọn giờ khác thì tự thoát; so sánh mở ra là có kết quả', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watch(page);
  await page.goto('/');
  await expect.poll(() => time(page), { timeout: 20_000 }).toBeGreaterThan(1);
  await page.getByTestId('tab-situation').click();
  await page.getByTestId('scene-cuu-thuong').click();
  await expect(page.getByTestId('situation-state')).toHaveText('đang diễn ra', { timeout: 30_000 });
  await expect(page.getByTestId('selected-vehicle')).toContainText('xe cứu thương', { timeout: 20_000 }); // bản đồ tự bám theo
  await page.getByTestId('slot-trua').click();
  await expect(page.getByTestId('situation-bar')).toBeHidden();
  await expect(page.getByTestId('timeline-time')).toContainText('11:00', { timeout: 10_000 });

  await page.getByTestId('compare-toggle').click();
  await expect(page.getByTestId('compare-summary')).toContainText(/Sau \d+ phút, mỗi xe phải chờ/, { timeout: 60_000 });
  await page.getByTestId('view-map').click();
  await expect.poll(() => time(page), { timeout: 10_000 }).toBeGreaterThan(3); // bản đồ chính chạy tiếp
  expect(errors).toEqual([]);
});
