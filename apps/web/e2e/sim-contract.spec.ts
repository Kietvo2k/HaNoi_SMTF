import { expect, test, type Page } from '@playwright/test';
import type { SimCommand } from '@smtf/shared';

// Kiểm xuyên lớp UI → Worker → sim host qua cửa kiểm thử ?debug (spec mục 2: lỗi COMMAND_UNSUPPORTED của bản cũ).
async function open(page: Page): Promise<void> {
  await page.goto('/?debug=1');
  await page.waitForFunction(() => window.__smtfSim !== undefined && window.__smtfSim.state().status === 'ready', null, { timeout: 15_000 });
}

async function sendAll(page: Page, cmds: SimCommand[]): Promise<string[]> {
  return page.evaluate(async (list) => {
    const out: string[] = [];
    for (const c of list) {
      try {
        await window.__smtfSim!.send(c);
        out.push('ack');
      } catch (e) {
        out.push((e as { code?: string }).code ?? 'không mã');
      }
    }
    return out;
  }, cmds);
}

test('mọi lệnh của hợp đồng có ack hoặc error có mã qua Worker thật', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await open(page);
  const result = await sendAll(page, [
    { type: 'play' },
    { type: 'setScenario', scenarioId: 'khong-co', seed: 1 },
    { type: 'setScenario', scenarioId: 'trua', seed: 3 },
    { type: 'setSignalMode', mode: 'actuated' },
    { type: 'setPhase', node: 'x', phaseId: 'x:A', durationS: 10 },
    { type: 'closeEdge', edgeId: 'x' },
    { type: 'openEdge', edgeId: 'x' },
    { type: 'spawnEmergency', fromNode: 'a', toNode: 'b' },
    { type: 'setGuidanceShare', share: 0.3 },
    { type: 'setAntiHerding', enabled: false },
    { type: 'setGating', enabled: true },
    { type: 'setSpeed', speed: 5 },
    { type: 'play' },
    { type: 'pause' },
    { type: 'step', count: 3 },
  ]);
  // App tự nạp kịch bản mặc định khi mở trang nên lệnh play đầu tiên được chấp nhận;
  // nhánh chưa có kịch bản (NO_SCENARIO) được kiểm ở test host của packages/sim.
  expect(result).toEqual([
    'ack', 'UNKNOWN_SCENARIO', 'ack',
    'ack', 'BAD_ARGUMENT', 'BAD_ARGUMENT', 'BAD_ARGUMENT', 'BAD_ARGUMENT',
    'ack', 'ack', 'ack',
    'ack', 'ack', 'ack', 'ack',
  ]);
  expect(errors).toEqual([]);
});

test('cùng kịch bản, cùng seed, cùng số bước → cùng hash sau khi tải lại trang', async ({ page }) => {
  const hashAfter = async (): Promise<string> => {
    await open(page);
    await sendAll(page, [{ type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 42 }, { type: 'step', count: 200 }]);
    await page.waitForFunction(() => window.__smtfSim!.state().stats?.steps === 200);
    return page.evaluate(() => window.__smtfSim!.state().stats!.hash);
  };
  const a = await hashAfter();
  const b = await hashAfter();
  expect(a).toMatch(/^[0-9a-f]{8}$/);
  expect(b).toBe(a);
});

test('Worker treo im lặng: watchdog báo lỗi, "Chạy lại từ seed" nạp lại đúng seed và hash', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await open(page);
  expect(await sendAll(page, [{ type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 5 }])).toEqual(['ack']);
  await page.waitForFunction(() => window.__smtfSim!.state().stats !== null);
  const hashBefore = await page.evaluate(() => window.__smtfSim!.state().stats!.hash);
  await page.getByTestId('sim-play').click();
  await page.waitForFunction(() => window.__smtfSim!.state().status === 'running');
  // Giết Worker không phát sự kiện error (như treo/hết bộ nhớ): chỉ watchdog phát hiện được.
  await page.evaluate(() => window.__smtfSim!.crashWorker());
  const alert = page.getByTestId('sim-crash');
  await expect(alert).toBeVisible({ timeout: 10_000 });
  await expect(alert).toContainText('Worker không phản hồi');
  await page.getByRole('button', { name: 'Chạy lại từ seed' }).click();
  await expect(page.getByTestId('stat-active')).toHaveAttribute('data-value', '400', { timeout: 15_000 });
  await expect.poll(async () => (await page.getByTestId('stat-hash').innerText()).trim(), { timeout: 15_000 }).toBe(hashBefore);
  await expect(alert).toBeHidden();
  expect(await page.evaluate(() => window.__smtfSim!.state().scenario?.seed)).toBe(5);
  expect(errors).toEqual([]);
});
