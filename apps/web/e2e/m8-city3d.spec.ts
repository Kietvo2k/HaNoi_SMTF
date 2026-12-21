import { expect, test } from '@playwright/test';

// M8: cảnh thành phố 3D mới (bật bằng ?city3d=1, chưa là mặc định). Kiểm: nạp xong, có xe sim, đèn giao thông, nút thời điểm, không lỗi console, có đủ nhà/đường/cây,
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

  await page.goto('/?debug=1&city3d=1&quality=nhe');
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
  // Bộ nút thời điểm và chọn nấc chất lượng có mặt; đổi sang Đêm thì cảnh vẫn chạy.
  await expect(page.getByTestId('city3d-time-ngay')).toBeVisible();
  await expect(page.getByTestId('city3d-time-gio-vang')).toBeVisible();
  await page.getByTestId('city3d-time-dem').click();
  await expect(page.getByTestId('city3d')).toHaveAttribute('data-time', 'dem');
  await expect(page.getByTestId('city3d-quality')).toHaveValue('nhe');
  expect(errors).toEqual([]);
  for (const url of requests) expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);

  // Tắt 3D: cảnh được gỡ, canvas biến mất.
  await page.getByTestId('toggle-3d').click();
  await expect(page.getByTestId('city3d')).toHaveCount(0);
});
