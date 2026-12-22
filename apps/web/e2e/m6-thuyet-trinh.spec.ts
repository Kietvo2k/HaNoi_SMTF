import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { SCENES } from '../src/present/scenes.ts';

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

type DbgState = {
  scenarioId: string; seed: number; running: boolean; simTimeS: number; mode: string;
  gating: boolean | null; emergencyId: number | null;
};

async function readState(page: Page): Promise<DbgState | null> {
  return page.evaluate(() => {
    const s = window.__smtfSim?.state();
    if (!s) return null;
    return {
      scenarioId: s.scenario?.id ?? '',
      seed: s.scenario?.seed ?? -1,
      running: s.stats?.running ?? false,
      simTimeS: s.stats?.simTimeS ?? -1,
      mode: s.signals?.mode ?? '',
      gating: s.mfd?.enabled ?? null,
      emergencyId: s.emergency?.latest?.vehicleId ?? null,
    };
  });
}

async function waitSceneReady(page: Page, i: number): Promise<void> {
  const scene = SCENES[i]!;
  await expect(page.getByTestId('present-count')).toHaveText(`Cảnh ${i + 1}/${SCENES.length}`);
  await expect(page.getByTestId('present-title')).toHaveText(scene.title);
  await expect(page.getByTestId('present-caption')).not.toBeEmpty();
  const ws = page.locator('.workspace');
  await expect(ws).toHaveAttribute('data-scene-id', scene.id);
  // Cảnh gating tua trước 3.600 bước trong Worker nên cần thêm thời gian so với cảnh thường.
  await expect(ws).toHaveAttribute('data-scene-ready', 'true', { timeout: scene.id === 'gating' ? 45_000 : 20_000 });
  await expect(page.getByTestId(`tab-${scene.focusTab}`)).toHaveAttribute('aria-selected', 'true');
  // Tab trọng tâm của cảnh phải nằm trọn trong khung nhìn 1280×720 (không bị đẩy xuống dưới đáy sidebar).
  const tabBox = await page.getByTestId(`tab-${scene.focusTab}`).boundingBox();
  expect(tabBox, `tab ${scene.focusTab} phải hiển thị`).not.toBeNull();
  const viewportHeight = page.viewportSize()?.height ?? 0;
  expect(viewportHeight).toBe(720);
  expect(tabBox!.y, `tab ${scene.focusTab} bị khuất phía trên`).toBeGreaterThanOrEqual(0);
  expect(tabBox!.y + tabBox!.height, `tab ${scene.focusTab} bị khuất phía dưới`).toBeLessThanOrEqual(viewportHeight);
  await expect.poll(async () => {
    const st = await readState(page);
    return Boolean(
      st && st.scenarioId === scene.scenarioId && st.seed === scene.seed && st.running &&
      st.mode === scene.signalMode && st.gating === scene.gating && st.simTimeS >= 2,
    );
  }, { timeout: 20_000 }).toBe(true);
  await expect(page.getByTestId('sim-error')).toBeHidden();
}

test('M6 thuyết trình: chạy hết 6 cảnh tất định, không lỗi console, không request ra ngoài origin', async ({ page }) => {
  test.setTimeout(90_000); // gồm thời gian tua trước 1.800 s của cảnh gating
  const w = watch(page);
  await page.goto('/?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('present-toggle').click();

  for (let i = 0; i < SCENES.length; i++) {
    await waitSceneReady(page, i);

    if (SCENES[i]!.id === 'tai-nan') {
      // Cảnh tai nạn: cạnh Phố Tràng Tiền thực sự bị chặn (Worker đã ack lệnh closeEdge).
      await expect.poll(async () => page.evaluate(() => window.__smtfSim?.closedEdges() ?? []), { timeout: 10_000 })
        .toContain('9965723:0:f');
    }
    if (SCENES[i]!.id === 'ne-ket') {
      // Cảnh né kẹt: cạnh Phố Tràng Tiền đóng, có quyết định đổi đường, tỉ lệ app 60% và bộ đếm né kẹt tăng.
      await expect(page.getByTestId('routing-decision')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('routing-reason')).toContainText('bị đóng');
      await expect(page.getByTestId('routing-guidance')).toHaveAttribute('data-value', '0.6');
      await expect.poll(async () => Number(await page.getByTestId('stat-avoided').getAttribute('data-value')), { timeout: 20_000 })
        .toBeGreaterThanOrEqual(1);
    }
    if (SCENES[i]!.id === 'gating') {
      await expect(page.getByTestId('panel-mfd')).toBeVisible();
      await expect(page.getByTestId('mfd-kc')).toHaveAttribute('data-value', String(MFD.kc));
      await expect(page.getByTestId('gating-layer')).toBeVisible();
      await expect(page.locator('.gating-badge')).toHaveCount(3);
      // Cảnh dùng kịch bản cao điểm tăng dần, tua sẵn 1.800 s nên PI đã bật thật (không chỉ "chờ ngưỡng").
      await expect(page.getByTestId('mfd-active')).toHaveAttribute('data-value', 'true', { timeout: 15_000 });
      await expect(page.getByTestId('mfd-active')).toContainText('Đang điều phối');
      await expect(page.getByTestId('gating-layer')).toHaveAttribute('data-active', 'true');
      await expect(page.locator('.gating-badge[data-active="true"]')).toHaveCount(3);
    }
    if (SCENES[i]!.id === 'cuu-thuong') {
      await expect(page.getByTestId('emergency-latest')).toBeVisible({ timeout: 10_000 });
      await expect.poll(async () => (await readState(page))?.emergencyId ?? null, { timeout: 10_000 }).not.toBeNull();
      await expect.poll(async () => page.getByTestId('emergency-arrival').getAttribute('data-value'), { timeout: 25_000 })
        .toMatch(/^\d/);
    }

    // Đợi xe hiện rõ trên bản đồ rồi mới chụp ảnh cảnh.
    await expect.poll(async () => (await readState(page))?.simTimeS ?? -1, { timeout: 15_000 }).toBeGreaterThanOrEqual(8);
    if (process.env.M6_SCREENSHOT) {
      await page.screenshot({ path: `../../docs/screens/m6-canh-${i + 1}.png` });
    }
    if (i < SCENES.length - 1) {
      await page.getByTestId('present-next').click();
      await expect(page.getByTestId('present-title')).toHaveText(SCENES[i + 1]!.title);
    }
  }

  await page.getByTestId('present-exit').click();
  await expect(page.getByTestId('present-bar')).toBeHidden();
  await expect(page.getByTestId('sim-play')).toHaveText('Chạy', { timeout: 10_000 });

  for (const url of w.requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(w.errors).toEqual([]);
});
