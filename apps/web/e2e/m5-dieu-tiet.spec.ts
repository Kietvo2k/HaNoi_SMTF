import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';
const MFD = JSON.parse(readFileSync(new URL('../../../data/hoan-kiem/mfd.json', import.meta.url), 'utf8')) as {
  kc: number;
};

function watch(page: Page): { errors: string[]; requests: string[] } {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requests.push(req.url()));
  return { errors, requests };
}

const num = async (page: Page, testId: string): Promise<number> => Number(await page.getByTestId(testId).getAttribute('data-value'));

test('M5: tab MFD (đồ thị + chấm + viền vùng), Vì sao, Vi phạm, cứu thương, bước dt', async ({ page }) => {
  const w = watch(page);
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-seed').fill('7');
  await page.getByTestId('sim-load').click();
  await page.getByTestId('signal-mode-max-pressure').click();
  await page.getByTestId('sim-speed-10').click();
  await page.getByTestId('sim-play').click();
  await expect.poll(() => num(page, 'stat-sim-time'), { timeout: 20_000 }).toBeGreaterThanOrEqual(35);
  await page.getByTestId('sim-play').click();

  // M6: lớp gating mặc định tắt theo spec mục 6; bật trong tab Lớp hiển thị trước khi xem tab MFD.
  await page.getByTestId('tab-layers').click();
  await page.getByTestId('layer-gating').check();
  // Tab MFD: đồ thị trực tiếp, chấm hiện tại, k_c, viền vùng, biểu tượng cửa ngõ
  await page.getByTestId('tab-mfd').click();
  await expect(page.getByTestId('panel-mfd')).toBeVisible();
  await expect(page.getByTestId('mfd-chart')).toBeVisible();
  await expect(page.getByTestId('mfd-current')).toBeVisible();
  expect(Number(await page.getByTestId('mfd-current').getAttribute('data-k'))).toBeGreaterThanOrEqual(0);
  await expect(page.getByTestId('mfd-kc')).toHaveAttribute('data-value', String(MFD.kc));
  await expect(page.getByTestId('gating-layer')).toBeVisible();
  await expect(page.getByTestId('gating-region')).toBeVisible();
  expect(await page.locator('.gating-badge').count()).toBe(3);
  // M8: 12 điểm meter (lối vào không đèn) khác lớp với 3 badge cửa ngõ có đèn
  expect(await page.locator('.gating-meter').count()).toBe(12);
  await expect(page.getByTestId('mfd-meters')).toHaveAttribute('data-value', '12');

  // Tab Vì sao: quyết định đèn max-pressure có lý do bằng số
  await page.getByTestId('tab-explain').click();
  await expect(page.getByTestId('panel-explain')).toBeVisible();
  const decisions = page.getByTestId('explain-item');
  await expect(decisions.first()).toBeVisible({ timeout: 10_000 });
  const codes = await decisions.evaluateAll((els) => els.map((e) => e.getAttribute('data-code') ?? ''));
  expect(codes.some((c) => c.startsWith('maxpressure.'))).toBe(true);
  await expect(page.getByTestId('panel-explain')).toContainText('chọn pha');

  // Tab Vi phạm: chờ hàng thật xuất hiện; biển số là biển giả GIẢ-*
  await page.getByTestId('log-violations').click();
  await expect(page.getByTestId('panel-violations')).toBeVisible();
  const vrows = page.getByTestId('violation-item');
  await expect(vrows.first()).toBeVisible({ timeout: 15_000 });
  const plates = await vrows.evaluateAll((els) => els.map((e) => e.querySelectorAll('td')[3]?.textContent?.trim() ?? ''));
  expect(plates.length).toBeGreaterThan(0);
  for (const plate of plates) expect(plate.startsWith('GIẢ-'), `biển giả bất thường: ${plate}`).toBe(true);
  const vkinds = await vrows.evaluateAll((els) => els.map((e) => e.getAttribute('data-kind') ?? ''));
  expect(vkinds.every((k) => ['red_light', 'wrong_way', 'banned_left_turn'].includes(k))).toBe(true);
  await expect(page.getByTestId('panel-violations')).toContainText('biển giả');

  // Bảng Vi phạm không ngắt mã/loại xe thành nhiều dòng; cuộn ngang trong bảng nếu hẹp.
  const vlayout = await vrows.first().evaluate((row) => {
    const tds = [...row.querySelectorAll('td')];
    const scroll = row.closest('.violation-scroll');
    return {
      heights: tds.map((td) => td.getBoundingClientRect().height),
      cells: tds.map((td) => td.textContent?.trim() ?? ''),
      overflowX: scroll ? getComputedStyle(scroll).overflowX : '',
    };
  });
  expect(vlayout.overflowX).toBe('auto');
  expect(vlayout.cells[4]).toMatch(/^(Xe máy|Ô tô|Buýt)$/);
  for (const h of vlayout.heights) expect(h, `ô bị ngắt dòng: ${vlayout.cells.join(' | ')}`).toBeLessThanOrEqual(22);

  // Nút bước: đang tạm dừng thì step đúng 0,5 s
  const tBefore = await num(page, 'stat-sim-time');
  await page.getByTestId('sim-step').click();
  await expect.poll(() => num(page, 'stat-sim-time')).toBe(tBefore + 0.5);

  // Gọi cứu thương: hiện dự kiến có/không ưu tiên; chạy tiếp tới khi tới nơi
  await page.getByTestId('tab-kpi').click();
  await page.getByTestId('emergency-call').click();
  await expect(page.getByTestId('emergency-latest')).toBeVisible({ timeout: 10_000 });
  expect(Number(await page.getByTestId('emergency-normal-est').getAttribute('data-value'))).toBeGreaterThan(0);
  await expect(page.getByTestId('emergency-arrival')).toBeVisible();
  await page.getByTestId('sim-play').click();
  await expect.poll(async () => page.getByTestId('emergency-arrival').getAttribute('data-value'), { timeout: 30_000 })
    .not.toBe('');
  await page.getByTestId('sim-play').click();
  expect(Number(await page.getByTestId('emergency-arrival').getAttribute('data-value'))).toBeGreaterThan(0);

  if (process.env.M5_SCREENSHOT) {
    await page.getByTestId('tab-mfd').click();
    await page.screenshot({ path: '../../docs/screens/m5-mfd.png' });
    await page.getByTestId('tab-explain').click();
    await page.screenshot({ path: '../../docs/screens/m5-vi-sao.png' });
    await page.getByTestId('log-violations').click();
    await page.screenshot({ path: '../../docs/screens/m5-vi-pham.png' });
    await page.getByTestId('tab-mfd').click();
    await page.screenshot({ path: '../../docs/screens/m5-cuu-thuong.png' });
  }

  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});

test('M5 cứu thương: Từ = Đến thì nút Gọi vô hiệu kèm gợi ý và aria-describedby', async ({ page }) => {
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('tab-kpi').click();
  const from = page.getByTestId('emergency-from');
  const to = page.getByTestId('emergency-to');
  const values = await from.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  expect(values.length).toBeGreaterThan(1);
  const same = values[2] ?? values[0]!;
  await from.selectOption(same);
  await to.selectOption(same);
  const call = page.getByTestId('emergency-call');
  await expect(call).toBeDisabled();
  const hint = page.getByTestId('emergency-same-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Điểm đi và điểm đến phải khác nhau');
  await expect(call).toHaveAttribute('aria-describedby', 'emergency-same-hint');
  await expect(hint).toHaveAttribute('id', 'emergency-same-hint');

  const diff = values.find((v) => v !== same)!;
  await to.selectOption(diff);
  await expect(call).toBeEnabled();
  await expect(hint).toBeHidden();
  expect(await call.getAttribute('aria-describedby')).toBeNull();
});
