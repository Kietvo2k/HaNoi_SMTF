import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';

const numAttr = async (page: Page, testId: string, attr: string): Promise<number> =>
  Number(await page.getByTestId(testId).getAttribute(attr));

test('M3: đổi đường khi đóng phố, lớp A* và đường ứng viên, đổi tỉ lệ app và công tắc chống bầy đàn', async ({ page }) => {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requests.push(req.url()));

  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-seed').fill('7');
  await page.getByTestId('sim-load').click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400', { timeout: 15_000 });
  // Đóng Phố Tràng Tiền (một cạnh thật) để chu kỳ 30 s buộc xe đổi đường và có dữ liệu cho lớp vẽ.
  await page.evaluate(async () => {
    await window.__smtfSim!.send({ type: 'closeEdge', edgeId: '9965723:0:f' });
  });
  await page.getByTestId('tab-area').click();
  await page.getByTestId('more-routing').locator('summary').click();
  await expect(page.getByTestId('layer-astar')).not.toBeChecked();
  await expect(page.getByTestId('layer-candidates')).not.toBeChecked();
  await page.getByTestId('layer-astar').check();
  await page.getByTestId('layer-candidates').check();
  await page.getByTestId('sim-speed-10').click();
  await page.getByTestId('sim-play').click();

  await expect(page.getByTestId('routing-decision')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => numAttr(page, 'stat-avoided', 'data-value'), { timeout: 10_000 }).toBeGreaterThan(0);
  await expect.poll(() => numAttr(page, 'routing-layer', 'data-candidates'), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(() => numAttr(page, 'routing-layer', 'data-astar-edges'), { timeout: 10_000 }).toBeGreaterThan(0);
  expect(await numAttr(page, 'routing-layer', 'data-old-edges')).toBeGreaterThan(0);
  expect(await numAttr(page, 'routing-layer', 'data-new-edges')).toBeGreaterThan(0);
  expect(await page.getByTestId('routing-candidates').locator('li').count()).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId('routing-candidate-0')).toContainText('s · P');
  expect(await numAttr(page, 'routing-astar-count', 'data-value')).toBeGreaterThan(0);
  await expect(page.getByTestId('routing-reason')).toContainText('bị đóng');
  await expect(page.getByTestId('stat-avoided')).toBeVisible();
  if (process.env.M3_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m3-do-duong.png' });

  // Đổi công tắc chống bầy đàn và tỉ lệ xe có app: báo cáo chu kỳ kế tiếp phản ánh giá trị mới.
  await page.getByTestId('sim-anti-herding').uncheck();
  await page.getByTestId('sim-guidance-share').evaluate((el) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, '60');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(async () => page.getByTestId('routing-antiherding').getAttribute('data-value'), { timeout: 20_000 }).toBe('false');
  await expect.poll(async () => page.getByTestId('routing-guidance').getAttribute('data-value'), { timeout: 20_000 }).toBe('0.6');
  await page.getByTestId('sim-play').click();

  for (const url of requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(errors).toEqual([]);
});
