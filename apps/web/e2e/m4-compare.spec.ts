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

test('So sánh: chia đôi bản đồ, hai Worker cùng seed, KPI cạnh nhau kèm chênh lệch %', async ({ page }) => {
  const w = watch(page);
  await page.goto('/?debug=1');
  await page.getByTestId('compare-toggle').click();
  await expect(page.getByTestId('compare-view')).toBeVisible();
  await expect(page.locator('[data-map-ready="true"]')).toHaveCount(2, { timeout: 30_000 });
  // Trước khi nạp, cột "Chênh lệch %" ghi "đang đồng bộ…" không được cắt chữ.
  const syncingCell = page.getByTestId('compare-kpi-active-diff');
  await expect(syncingCell).toHaveText('đang đồng bộ…');
  const syncingFit = await syncingCell.evaluate((td) => {
    const r = td.getBoundingClientRect();
    const table = td.closest('table')!.getBoundingClientRect();
    return { scrollW: td.scrollWidth, clientW: td.clientWidth, right: r.right, tableRight: table.right, vw: innerWidth };
  });
  expect(syncingFit.scrollW).toBeLessThanOrEqual(syncingFit.clientW + 1);
  expect(syncingFit.right).toBeLessThanOrEqual(syncingFit.tableRight + 0.5);
  expect(syncingFit.right).toBeLessThanOrEqual(syncingFit.vw);
  const load = page.getByTestId('compare-load');
  await expect(load).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('compare-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('compare-seed').fill('9');
  await page.getByTestId('compare-mode-left').selectOption('fixed');
  await page.getByTestId('compare-mode-right').selectOption('max-pressure');
  await load.click();

  const timeLeft = page.getByTestId('compare-time-left');
  const timeRight = page.getByTestId('compare-time-right');
  await expect.poll(async () => Number(await timeLeft.getAttribute('data-value')), { timeout: 20_000 }).toBeGreaterThanOrEqual(10);
  await expect.poll(async () => Number(await timeRight.getAttribute('data-value')), { timeout: 20_000 }).toBeGreaterThanOrEqual(10);
  // Hai bên phải nạp từ cùng seed (đọc từ DOM) để so công bằng từ cùng điểm xuất phát.
  await expect(page.getByTestId('compare-pane-left')).toHaveAttribute('data-seed', '9');
  await expect(page.getByTestId('compare-pane-right')).toHaveAttribute('data-seed', '9');
  // Tiêu đề dùng tên kịch bản như ô chọn, không hiện slug.
  await expect(page.locator('.compare-kpis h2')).toContainText('Sáng cao điểm');
  await expect(page.locator('.compare-kpis h2')).not.toContainText('sang-cao-diem');
  for (const key of ['active', 'arrived', 'trip', 'wait', 'queue', 'throughput', 'avoided']) {
    await expect.poll(async () => await page.getByTestId(`compare-kpi-${key}-left`).getAttribute('data-value'), { timeout: 10_000 }).not.toBe('');
    await expect.poll(async () => await page.getByTestId(`compare-kpi-${key}-right`).getAttribute('data-value'), { timeout: 10_000 }).not.toBe('');
  }
  // Hai bên chạy nhịp riêng và thống kê gửi mỗi 1 s thực (10 s mô phỏng ở 10×), nên chờ tới khi hai bên
  // cùng thời điểm (|Δt| ≤ 2 s) thì mới có chênh lệch % — cùng ngữ nghĩa "đang đồng bộ…" của M4.
  await expect.poll(async () => (await page.getByTestId('compare-kpi-wait-diff').innerText()).trim(), { timeout: 10_000 })
    .toMatch(/^[+-]?[\d.,]+%$/);
  const diff = (await page.getByTestId('compare-kpi-wait-diff').innerText()).trim();
  expect(diff).toMatch(/^[+-]?[\d.,]+%$/);

  const layers = page.locator('.vehicle-layer');
  await expect(layers).toHaveCount(2);
  await expect.poll(async () => Number(await layers.nth(0).getAttribute('data-vehicles-drawn')), { timeout: 10_000 }).toBeGreaterThan(20);
  await expect.poll(async () => Number(await layers.nth(1).getAttribute('data-vehicles-drawn')), { timeout: 10_000 }).toBeGreaterThan(20);

  await page.getByTestId('compare-play').click();
  if (process.env.M4_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m4-so-sanh.png' });
  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});
