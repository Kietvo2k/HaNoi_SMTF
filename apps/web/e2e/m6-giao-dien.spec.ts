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

test('M6 giao diện: lớp hiển thị mặc định, nhiệt kẹt, chuột phải chặn/mở đường, bấm xe xem đường', async ({ page }) => {
  const w = watch(page);
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });

  // Tab mặc định là Giao lộ; điều hướng bàn phím mũi tên/Home/End giữa 5 tab.
  await expect(page.getByTestId('tab-junction')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('panel-junction')).toBeVisible();
  await expect(page.getByTestId('timeline')).toBeVisible();
  await page.getByTestId('tab-junction').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab-kpi')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('tab-kpi')).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByTestId('tab-layers')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.getByTestId('tab-junction')).toHaveAttribute('aria-selected', 'true');

  // Tab Lớp hiển thị: mặc định chỉ bật xe và mức kẹt cho bản đồ đỡ rối.
  await page.getByTestId('tab-layers').click();
  await expect(page.getByTestId('layer-vehicles')).toBeChecked();
  await expect(page.getByTestId('layer-heat')).toBeChecked();
  await expect(page.getByTestId('layer-violations')).not.toBeChecked();
  await expect(page.getByTestId('layer-astar')).not.toBeChecked();
  await expect(page.getByTestId('layer-candidates')).not.toBeChecked();
  await expect(page.getByTestId('layer-gating')).not.toBeChecked();
  await expect(page.getByTestId('layer-green-wave')).not.toBeChecked();
  // Nhãn Gating thống nhất với layers-store.
  await expect(page.getByLabel('Vùng điều phối')).toBeVisible();

  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-seed').fill('7');
  await page.getByTestId('sim-load').click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400', { timeout: 15_000 });
  await expect(page.getByTestId('heat-legend')).toBeVisible();
  const mapEl = page.locator('[data-map-ready="true"]');
  await expect(mapEl).toHaveAttribute('data-heat-visible', 'true');
  await expect.poll(async () => Number(await mapEl.getAttribute('data-heat-edges')), { timeout: 5_000 }).toBeGreaterThan(20);
  await page.getByTestId('layer-heat').uncheck();
  await expect(page.getByTestId('heat-legend')).toBeHidden();
  await expect(mapEl).toHaveAttribute('data-heat-visible', 'false');
  await page.getByTestId('layer-heat').check();
  await expect(page.getByTestId('heat-legend')).toBeVisible();

  // Chuột phải vào cạnh Phố Tràng Tiền: menu chặn/mở đường.
  const canvas = page.locator('.maplibregl-canvas');
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  const pt = await page.evaluate(() => window.__smtfMap!.edgePoint('9965723:0:f'));
  expect(pt).not.toBeNull();
  await page.mouse.click(box!.x + pt!.x, box!.y + pt!.y, { button: 'right' });
  await expect(page.getByTestId('edge-menu')).toBeVisible();
  await expect(page.getByTestId('edge-toggle')).toHaveText('Chặn đường');
  await page.getByTestId('edge-toggle').click();
  await expect(page.getByTestId('selected-edge-state')).toHaveText('Đang chặn');
  await expect(page.getByTestId('edge-toggle-panel')).toHaveText('Mở đường');
  // Hook gỡ lỗi phản ánh đúng cạnh vừa chặn qua chuột phải (cặp cạnh hai chiều chồng nhau nên lấy id thật từ DOM/store).
  let closedViaClick: string[] = [];
  await expect.poll(async () => {
    closedViaClick = await page.evaluate(() => window.__smtfSim?.closedEdges() ?? []);
    return closedViaClick;
  }).toHaveLength(1);
  expect(closedViaClick[0]).toMatch(/^9965723:0:[fb]$/);
  await page.mouse.click(box!.x + pt!.x, box!.y + pt!.y, { button: 'right' });
  await expect(page.getByTestId('edge-toggle')).toHaveText('Mở đường');
  await page.getByTestId('edge-toggle').click();
  await expect(page.getByTestId('selected-edge-state')).toHaveText('Đang mở');
  await expect.poll(async () => page.evaluate(() => window.__smtfSim?.closedEdges() ?? [])).not.toContain(closedViaClick[0]);
  await expect.poll(async () => page.evaluate(() => window.__smtfSim?.closedEdges() ?? [])).toEqual([]);

  // Bấm xe: chọn xe gần nhất, hiện loại, tốc độ, đoạn đường.
  const veh = await page.evaluate(() => window.__smtfMap!.firstVehicle());
  expect(veh).not.toBeNull();
  await page.mouse.click(box!.x + veh!.x, box!.y + veh!.y);
  await expect(page.getByTestId('selected-vehicle')).toBeVisible();
  await expect(page.getByTestId('vehicle-id')).toHaveText(`#${veh!.id}`);
  await expect(page.getByTestId('vehicle-road')).not.toBeEmpty();
  await page.getByTestId('vehicle-clear').click();
  await expect(page.getByTestId('selected-vehicle')).toBeHidden();

  // Bấm vòng pha để chọn bộ điều khiển (đổi pha tay đã kiểm ở M4).
  const ring = page.locator('[data-testid^="signal-ring-"]').first();
  await expect(ring).toBeVisible();
  await ring.click();
  await expect(ring).toHaveAttribute('aria-pressed', 'true');

  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});

test('M6 mobile 390×844: bản đồ cao ít nhất 50% màn hình, không cuộn ngang', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('timeline-range')).toBeEnabled({ timeout: 15_000 });
  const m = await page.evaluate(() => {
    const wrap = document.querySelector('.map-wrap')!.getBoundingClientRect();
    return {
      mapH: wrap.height,
      viewportH: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    };
  });
  expect(m.mapH).toBeGreaterThanOrEqual(m.viewportH * 0.5);
  expect(m.scrollW).toBeLessThanOrEqual(m.clientW);
  expect(errors).toEqual([]);
});

test('M9 mobile 360×780: thanh trên ≤ 120 px, bản đồ ≥ 50%, đệm đáy bằng dòng thời gian, cuộn hết không bị che', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('timeline-range')).toBeEnabled({ timeout: 15_000 });
  const m = await page.evaluate(() => {
    const rect = (sel: string): DOMRect => document.querySelector(sel)!.getBoundingClientRect();
    const body = document.querySelector('.body') as HTMLElement;
    return {
      vh: innerHeight,
      headerH: rect('.app-header').height,
      mapH: rect('.map-wrap').height,
      timelineH: rect('.timeline').height,
      bodyPadBottom: parseFloat(getComputedStyle(body).paddingBottom),
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    };
  });
  expect(m.headerH).toBeLessThanOrEqual(120);
  expect(m.mapH).toBeGreaterThanOrEqual(m.vh * 0.5);
  expect(m.bodyPadBottom).toBeCloseTo(m.timelineH, 0);
  expect(m.scrollW).toBeLessThanOrEqual(m.clientW);
  await page.evaluate(() => {
    const ws = document.querySelector('.workspace') as HTMLElement;
    ws.scrollTo(0, ws.scrollHeight);
  });
  await expect.poll(async () => page.evaluate(() => {
    const ws = document.querySelector('.workspace') as HTMLElement;
    return ws.scrollTop > 0 && Math.abs(ws.scrollTop + ws.clientHeight - ws.scrollHeight) < 2;
  }), { timeout: 5_000 }).toBe(true);
  const end = await page.evaluate(() => ({
    panelBottom: document.querySelector('.side-panel')!.getBoundingClientRect().bottom,
    timelineTop: document.querySelector('.timeline')!.getBoundingClientRect().top,
  }));
  expect(end.panelBottom).toBeLessThanOrEqual(end.timelineTop + 0.5);
  expect(errors).toEqual([]);
});

test('M6 mobile 390×844: cuộn chuột trên dải Dòng thời gian cuộn nội dung', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('timeline-range')).toBeEnabled({ timeout: 15_000 });
  const timeline = page.getByTestId('timeline');
  await expect(timeline).toBeVisible();
  const box = await timeline.boundingBox();
  expect(box).not.toBeNull();
  const scrolled = () => page.evaluate(() => {
    const ws = document.querySelector('.workspace');
    const se = document.scrollingElement;
    return Math.max(ws ? ws.scrollTop : 0, se ? se.scrollTop : 0);
  });
  expect(await scrolled()).toBe(0);
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.wheel(0, 1200);
  await expect.poll(scrolled, { timeout: 5_000 }).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
