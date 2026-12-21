// Chụp ảnh duyệt cảnh thành phố 3D (M8) bằng Chromium headless (SwiftShader), có sim chạy để thấy xe và đèn.
// Dùng: node apps/web/scripts/shoot-m8.mjs <baseUrl> <thưMụcRa> [nấc: nhe|can-bang|dep]
// Biến môi trường: PLAN='[["tên","tệp.png","gio-vang",<view|[tên,x,y,dist,polar,azimuth]>],...]' để chụp góc tuỳ ý;
// SIM_S = số giây sim chạy trước khi chụp (mặc định 70); NO_SIM=1 để không chạy sim.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const base = process.argv[2] ?? 'http://127.0.0.1:4311';
const out = process.argv[3] ?? 'docs/screens';
const quality = process.argv[4] ?? 'nhe';
mkdirSync(out, { recursive: true });

const DEFAULT_PLAN = [
  ['toan-canh', 'm8-toan-canh.png', 'gio-vang', 'toan-canh'],
  ['ho-guom', 'm8-ho-guom.png', 'gio-vang', 'ho-guom'],
  ['song-hong', 'm8-song-hong.png', 'gio-vang', 'song-hong'],
  ['cau-long-bien', 'm8-cau-long-bien.png', 'gio-vang', 'cau-long-bien'],
  ['pho-co-xe', 'm8-pho-co-xe.png', 'gio-vang', 'pho-co-xe'],
  ['dem', 'm8-dem.png', 'dem', ['dem', 330, 560, 520, 60, 25]],
];
const plan = process.env.PLAN ? JSON.parse(process.env.PLAN) : DEFAULT_PLAN;
const simSeconds = Number(process.env.SIM_S ?? 70);

const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

const t0 = Date.now();
await page.goto(`${base}/?debug=1&full=1&quality=${quality}&city3d=1`);
await page.locator('[data-map-ready="true"]').waitFor({ timeout: 60_000 });
if (!process.env.NO_SIM) {
  // Trang tự nạp kịch bản mặc định ngay sau 'ready' nên trạng thái có thể đã là 'paused': chờ worker sẵn sàng.
  await page.waitForFunction(() => {
    const st = window.__smtfSim?.state();
    return !!st && st.status !== 'starting' && st.status !== 'crashed';
  }, null, { timeout: 30_000 });
  await page.evaluate(async () => {
    const sim = window.__smtfSim;
    await sim.send({ type: 'setScenario', scenarioId: 'sang-cao-diem', seed: 7 });
    await sim.send({ type: 'setSpeed', speed: 10 });
    await sim.send({ type: 'play' });
  });
  await page.waitForFunction((s) => (window.__smtfSim.state().stats?.simTimeS ?? 0) >= s, simSeconds, { timeout: 240_000 });
  // Dừng sim ở mốc chụp để đèn/xe đứng yên, ảnh các góc cùng một trạng thái giao thông.
  await page.evaluate(async () => { await window.__smtfSim?.send({ type: 'pause' }); });
  await page.waitForTimeout(200);
}
await page.getByTestId('toggle-3d').click();
await page.waitForFunction(() => window.__city3d?.ready === true, null, { timeout: 600_000 });
const loadMs = await page.evaluate(() => window.__city3d.loadMs);
console.log(`Nạp xong sau ${loadMs.toFixed(0)} ms (tổng ${Date.now() - t0} ms)`);

const report = { quality, loadMs, views: {} };
for (const [name, file, time, view] of plan) {
  await page.evaluate((t) => window.__city3d.setTime(t), time);
  await page.evaluate((v) => (Array.isArray(v) ? window.__city3d.lookAt(...v.slice(1)) : window.__city3d.setView(v)), view);
  const f0 = await page.evaluate(() => window.__city3d.frames());
  await page.waitForFunction((n) => window.__city3d.frames() >= n + 6, f0, { timeout: 180_000 });
  const t = Date.now();
  const f1 = await page.evaluate(() => window.__city3d.frames());
  await page.waitForTimeout(3000);
  const f2 = await page.evaluate(() => window.__city3d.frames());
  const fps = ((f2 - f1) * 1000) / (Date.now() - t);
  const hint = page.getByRole('button', { name: 'Đóng' });
  if (await hint.count()) await hint.first().click();
  await page.screenshot({ path: join(out, file) });
  const stats = await page.evaluate(() => ({ ...window.__city3d.stats(), vehicles: window.__smtf3d.vehicles, signals: window.__city3d.signalStates() }));
  const sig = Object.values(stats.signals);
  report.views[name] = {
    fps: Number(fps.toFixed(2)), calls: stats.calls, triangles: stats.triangles, geometries: stats.geometries, textures: stats.textures,
    vehicles: stats.vehicles, signalsRed: sig.filter((s) => s === 0).length, signalsYellow: sig.filter((s) => s === 1).length, signalsGreen: sig.filter((s) => s === 2).length,
  };
  console.log(name, JSON.stringify(report.views[name]));
}
report.meta = await page.evaluate(() => window.__city3d.meta?.counts);
console.log('Lỗi console:', JSON.stringify(errors));
writeFileSync(join(out, '..', 'm8-report.json'), JSON.stringify(report, null, 2));
await browser.close();
