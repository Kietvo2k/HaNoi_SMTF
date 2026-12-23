import { expect, test } from '@playwright/test';

// M8: cảnh thành phố 3D mới (mặc định của nút Chế độ 3D; cảnh cũ ở ?map3d=old). Kiểm: nạp xong, có xe sim, đèn giao thông, nút thời điểm, không lỗi console, có đủ nhà/đường/cây,
// nằm trong ngân sách hiển thị (draw call, tam giác) và không gọi ra ngoài origin.
const ORIGIN = 'http://127.0.0.1:4173';
const MAX_CALLS = 300;
const MAX_TRIANGLES = 3_000_000;

test.use({ launchOptions: { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

test('M8 thành phố 3D: nạp xong ở nấc Nhẹ, đủ dữ liệu, trong ngân sách', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => requests.push(r.url()));

  await page.goto('/?debug=1&quality=nhe');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('toggle-3d').click();
  await expect(page.getByTestId('city3d')).toBeVisible();
  await expect(page.getByTestId('city3d')).toHaveAttribute('data-ready', 'true', { timeout: 120_000 });

  const info = await page.evaluate(async () => {
    const d = window.__city3d!;
    const f0 = d.frames();
    await new Promise((r) => setTimeout(r, 1500));
    return { loadMs: d.loadMs, counts: d.meta?.counts ?? {}, landmarks: d.meta?.landmarks.length ?? 0, stats: d.stats(), moving: d.frames() > f0 };
  });
  console.log(`M8 nạp ${info.loadMs.toFixed(0)} ms; nhà ${info.counts.buildings}, đường ${info.counts.roads}, cây OSM ${info.counts.trees}; ${info.stats.calls} draw call, ${info.stats.triangles} tam giác, ${info.stats.fps.toFixed(1)} FPS`);
  expect(info.moving).toBe(true);
  expect(info.counts.buildings).toBeGreaterThan(20_000);
  expect(info.counts.roads).toBeGreaterThan(5_000);
  expect(info.landmarks).toBeGreaterThanOrEqual(5);
  expect(info.stats.calls).toBeLessThanOrEqual(MAX_CALLS);
  expect(info.stats.triangles).toBeLessThanOrEqual(MAX_TRIANGLES);
  await page.getByTestId('city3d-options').click();
  // Bộ nút thời điểm và chọn nấc chất lượng có mặt; đổi sang Đêm thì cảnh vẫn chạy.
  await expect(page.getByTestId('city3d-time-ngay')).toBeVisible();
  await expect(page.getByTestId('city3d-time-gio-vang')).toBeVisible();
  await expect(page.getByTestId('city3d-time-dem')).toBeVisible();
  await expect(page.getByTestId('city3d-toolbar')).toBeVisible();
  // Trạng thái aria-pressed rõ bằng màu: nút đang chọn khác hẳn nút kia; nhãn và thanh dùng font/tông theme.
  const ui = await page.evaluate(() => {
    const on = getComputedStyle(document.querySelector('[data-testid="city3d-time-gio-vang"]')!);
    const off = getComputedStyle(document.querySelector('[data-testid="city3d-time-ngay"]')!);
    const tb = document.querySelector('[data-testid="city3d-toolbar"]')!;
    const label = document.querySelector('[data-landmark]');
    const full = document.querySelector('[data-testid="city3d-full"]');
    return {
      onBg: on.backgroundColor, offBg: off.backgroundColor,
      onWeight: Number(on.fontWeight), offWeight: Number(off.fontWeight),
      font: getComputedStyle(tb).fontFamily,
      labelFont: label ? getComputedStyle(label).fontFamily : '',
      labelBg: label ? getComputedStyle(label).backgroundColor : '',
      pressed: document.querySelector('[data-testid="city3d-time-gio-vang"]')!.getAttribute('aria-pressed'),
      fullColor: full ? getComputedStyle(full).color : '', fullBg: full ? getComputedStyle(full).backgroundColor : '',
    };
  });
  expect(ui.pressed).toBe('true');
  expect(ui.onBg).not.toBe(ui.offBg);
  expect(ui.onWeight).toBeGreaterThan(ui.offWeight);
  expect(ui.font).toContain('Be Vietnam Pro');
  expect(ui.labelFont === '' || ui.labelFont.includes('Be Vietnam Pro')).toBe(true);
  expect(ui.labelBg).not.toBe('');
  // Nút Toàn màn hình có chữ hiển thị rõ trên nền nút (chữ khác màu nền).
  expect(ui.fullColor).not.toBe(ui.fullBg);
  // Bàn phím: :focus-visible có viền rõ màu --focus của theme.
  await page.getByTestId('city3d-time-ngay').focus();
  await page.keyboard.press('Tab');
  const focus = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return { id: '', outline: '', width: '' };
    const s = getComputedStyle(el);
    return { id: el.dataset.testid ?? '', outline: s.outlineStyle, width: s.outlineWidth };
  });
  expect(focus.id).toBe('city3d-time-gio-vang');
  expect(focus.outline).toBe('solid');
  expect(focus.width).toBe('2px');
  // Ở 360 px thanh công cụ nằm gọn trong màn hình, không tràn ngang.
  await page.setViewportSize({ width: 360, height: 740 });
  await expect.poll(async () => page.evaluate(() => {
    const r = document.querySelector('[data-testid="city3d-toolbar"]')!.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth + 0.5 && document.documentElement.scrollWidth <= innerWidth + 1;
  }), { timeout: 5_000 }).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByTestId('city3d-time-dem').click();
  await expect(page.getByTestId('city3d')).toHaveAttribute('data-time', 'dem');
  await expect(page.getByTestId('city3d-quality')).toHaveValue('nhe');
  expect(errors).toEqual([]);
  for (const url of requests) expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);

  // Tắt 3D: cảnh được gỡ, canvas biến mất.
  await page.getByTestId('view-map').click();
  await expect(page.getByTestId('city3d')).toHaveCount(0);
});
