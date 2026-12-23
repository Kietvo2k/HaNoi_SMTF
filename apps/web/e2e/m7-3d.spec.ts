import { expect, test, type Page } from '@playwright/test';
import { MAP_THEME } from '../src/map/map-theme.ts';

// Cảnh bản đồ nghiêng M7 không còn là mặc định (người dùng duyệt 21/12), mở bằng ?map3d=old. Ngưỡng giữ nguyên.
const ORIGIN = 'http://127.0.0.1:4173';
// Ngưỡng chốt TRƯỚC khi đo (ghi số thật vào log; không nới nếu trượt).
const OPEN_3D_LIMIT_MS = 3_000;
const MIN_3D_FPS = 20;
const BG_RGB = [1, 3, 5].map((i) => parseInt(MAP_THEME.background.slice(i, i + 2), 16));

test.describe.configure({ mode: 'serial' });

function watch(page: Page): { errors: string[]; requests: string[] } {
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requests.push(req.url()));
  return { errors, requests };
}

function expectSameOrigin(requests: string[]): void {
  for (const url of requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
}

/** Đếm điểm ảnh của canvas WebGL khác màu nền bản đồ tối trong map-theme.ts (chụp màn hình rồi đọc bằng canvas 2D trong trang). */
async function nonBackgroundPixels(page: Page): Promise<number> {
  const bg = BG_RGB;
  const b64 = (await page.locator('canvas.maplibregl-canvas').screenshot()).toString('base64');
  return page.evaluate(async ({ data, bg }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    if (!ctx) return 0;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let diff = 0;
    for (let i = 0; i < px.length; i += 4) {
      const d = Math.abs(px[i]! - bg[0]!) + Math.abs(px[i + 1]! - bg[1]!) + Math.abs(px[i + 2]! - bg[2]!);
      if (d > 30) diff++;
    }
    return diff;
  }, { data: b64, bg });
}

test('M7 3D: bật từ nút 3D, đo thời gian khung đầu có xe, instance ≈ xe đang chạy, tắt về 2D', async ({ page }) => {
  const w = watch(page);
  await page.goto('/?debug=1&map3d=old');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });

  await page.getByTestId('sim-scenario').selectOption('sang-cao-diem');
  await page.getByTestId('sim-seed').fill('7');
  await page.getByTestId('sim-load').click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400', { timeout: 15_000 });
  await page.getByTestId('sim-speed-10').click();
  await page.getByTestId('sim-play').click();
  await expect.poll(async () => Number(await page.getByTestId('vehicle-layer').getAttribute('data-vehicles-drawn')), { timeout: 10_000 })
    .toBeGreaterThan(100);

  // Mặc định là 2D; chunk three.js (nạp lười) chưa được tải.
  const toggle = page.getByTestId('toggle-3d');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toBeVisible();
  expect(w.requests.some((u) => /three-layer-.*\.js$/.test(u))).toBe(false);

  // Ghi mốc bấm trong trang (capture trước handler React) để đo cùng đồng hồ với khung vẽ.
  await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="toggle-3d"]');
    if (!btn) throw new Error('Thiếu nút 3D');
    btn.addEventListener('click', () => {
      (window as unknown as { __m7ClickAt?: number }).__m7ClickAt = performance.now();
    }, { capture: true, once: true });
  });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => window.__smtf3d?.firstVehiclesFrameAt != null, null, { timeout: 10_000 });
  expect(w.requests.some((u) => /three-layer-.*\.js$/.test(u))).toBe(true);
  const opened = await page.evaluate(() => {
    const d = window.__smtf3d!;
    const clickAt = (window as unknown as { __m7ClickAt?: number }).__m7ClickAt ?? 0;
    return { openMs: d.firstVehiclesFrameAt! - clickAt, pitch: d.pitch(), vehicles: d.vehicles, active: d.layerActive };
  });
  console.log(`M7 mở 3D tới khung đầu có xe: ${opened.openMs.toFixed(0)} ms (ngưỡng ${OPEN_3D_LIMIT_MS} ms), pitch ${opened.pitch.toFixed(1)}°`);
  expect(opened.openMs).toBeLessThanOrEqual(OPEN_3D_LIMIT_MS);
  expect(opened.pitch).toBeGreaterThanOrEqual(55);
  expect(opened.pitch).toBeLessThanOrEqual(60);
  expect(opened.active).toBe(true);

  // Dừng mô phỏng để so số instance 3D với số xe đang chạy ở cùng thời điểm.
  await page.evaluate(async () => { await window.__smtfSim!.send({ type: 'pause' }); });
  await expect.poll(async () => page.evaluate(() => window.__smtfSim!.state().status), { timeout: 5_000 }).toBe('paused');
  await page.waitForTimeout(300);
  const counts = await page.evaluate(() => {
    const d = window.__smtf3d!;
    const s = window.__smtfSim!.state().stats!;
    return { vehicles: d.vehicles, byClass: d.byClass, active: s.active };
  });
  console.log(`M7 3D instance: ${counts.vehicles} xe (${counts.byClass.join('/')}), đang chạy: ${counts.active}`);
  expect(counts.vehicles).toBeGreaterThan(0);
  expect(counts.byClass[0] + counts.byClass[1] + counts.byClass[2]).toBe(counts.vehicles);
  expect(Math.abs(counts.vehicles - counts.active)).toBeLessThanOrEqual(Math.max(15, Math.round(counts.active * 0.03)));

  const diffPixels = await nonBackgroundPixels(page);
  console.log(`M7 3D điểm ảnh khác nền: ${diffPixels}`);
  expect(diffPixels).toBeGreaterThan(500);
  if (process.env.M7_SCREENSHOT) await page.screenshot({ path: '../../docs/screens/m7-3d.png' });

  // Tắt 3D: về 2D, camera phẳng lại, lớp 2D vẽ lại.
  await page.getByTestId('view-map').click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => page.evaluate(() => window.__smtf3d?.layerActive), { timeout: 5_000 }).toBe(false);
  expect(await page.evaluate(() => window.__smtf3d!.pitch())).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('vehicle-layer')).toBeVisible();
  await expect.poll(async () => Number(await page.getByTestId('vehicle-layer').getAttribute('data-vehicles-drawn')), { timeout: 10_000 })
    .toBeGreaterThan(0);
  await expect.poll(async () => Number(await page.locator('[data-map-ready="true"]').getAttribute('data-rendered-duong')), { timeout: 10_000 })
    .toBeGreaterThan(100);

  expectSameOrigin(w.requests);
  expect(w.errors).toEqual([]);
});

test('M7 3D hiệu năng: ≥ 3.000 xe, đo FPS khung 3D trên headless', async ({ page }) => {
  const w = watch(page);
  await page.goto('/?debug=1&map3d=old');
  await page.waitForFunction(() => window.__smtfSim?.state().status === 'ready', null, { timeout: 15_000 });
  await page.evaluate(async () => {
    const sim = window.__smtfSim!;
    await sim.send({ type: 'setScenario', scenarioId: 'thu-tai-3000', seed: 1 });
    await sim.send({ type: 'setSpeed', speed: 10 });
    await sim.send({ type: 'play' });
  });
  await page.waitForFunction(() => (window.__smtfSim!.state().stats?.simTimeS ?? 0) >= 20, null, { timeout: 25_000 });
  await expect.poll(async () => Number(await page.getByTestId('vehicle-layer').getAttribute('data-vehicles-drawn')), { timeout: 10_000 })
    .toBeGreaterThan(1000);

  await page.getByTestId('toggle-3d').click();
  await page.waitForFunction(() => (window.__smtf3d?.vehicles ?? 0) >= 3000, null, { timeout: 10_000 });
  await page.evaluate(() => { window.__smtf3d!.resetFps(); });
  await page.waitForTimeout(3_000);
  const measured = await page.evaluate(() => {
    const d = window.__smtf3d!;
    const s = window.__smtfSim!.state().stats!;
    return { fps: d.fps, frames: d.frames, vehicles: d.vehicles, byClass: d.byClass, active: s.active };
  });
  console.log(`M7 3D 3.000 xe: ${measured.fps.toFixed(1)} FPS (ngưỡng ${MIN_3D_FPS}), ${measured.frames} khung/3 s, instance ${measured.vehicles} (${measured.byClass.join('/')}), đang chạy ${measured.active}`);
  expect(measured.frames).toBeGreaterThan(0);
  expect(measured.vehicles).toBeGreaterThanOrEqual(3000);
  expect(measured.fps).toBeGreaterThanOrEqual(MIN_3D_FPS);
  expectSameOrigin(w.requests);
  expect(w.errors).toEqual([]);
});
