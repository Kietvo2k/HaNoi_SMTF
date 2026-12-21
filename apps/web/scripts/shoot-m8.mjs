// Chụp ảnh duyệt cảnh thành phố 3D (M8) bằng Chromium headless (SwiftShader).
// Dùng: node apps/web/scripts/shoot-m8.mjs <baseUrl> <thưMụcRa> [nấc: nhe|can-bang|dep]
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(new URL('../package.json', import.meta.url));
const { chromium } = require('@playwright/test');

const base = process.argv[2] ?? 'http://127.0.0.1:4311';
const out = process.argv[3] ?? 'docs/screens';
const quality = process.argv[4] ?? 'nhe';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));

const t0 = Date.now();
await page.goto(`${base}/?debug=1&city3d=1&full=1&quality=${quality}`);
await page.locator('[data-map-ready="true"]').waitFor({ timeout: 60_000 });
await page.getByTestId('toggle-3d').click();
await page.waitForFunction(() => window.__city3d?.ready === true, null, { timeout: 600_000 });
const loadMs = await page.evaluate(() => window.__city3d.loadMs);
console.log(`Nạp xong sau ${loadMs.toFixed(0)} ms (tổng ${Date.now() - t0} ms)`);

// CUSTOM='[["ten",x,y,dist,polar,azimuth],...]' để chụp góc gỡ lỗi (đặt ra thư mục ngoài docs).
const custom = process.env.CUSTOM ? JSON.parse(process.env.CUSTOM) : null;
const shots = custom ? custom.map((c) => [c, `dev-${c[0]}.png`]) : [['toan-canh', 'm8-toan-canh.png'], ['ho-guom', 'm8-ho-guom.png'], ['song-hong', 'm8-song-hong.png']];
const report = { quality, loadMs, views: {} };
for (const [view, file] of shots) {
  await page.evaluate((v) => (Array.isArray(v) ? window.__city3d.lookAt(...v.slice(1)) : window.__city3d.setView(v)), view);
  const f0 = await page.evaluate(() => window.__city3d.frames());
  await page.waitForFunction((n) => window.__city3d.frames() >= n + 4, f0, { timeout: 120_000 });
  const t = Date.now();
  const f1 = await page.evaluate(() => window.__city3d.frames());
  await page.waitForTimeout(3000);
  const f2 = await page.evaluate(() => window.__city3d.frames());
  const fps = ((f2 - f1) * 1000) / (Date.now() - t);
  await page.screenshot({ path: join(out, file) });
  const stats = await page.evaluate(() => window.__city3d.stats());
  report.views[Array.isArray(view) ? view[0] : view] = { fps: Number(fps.toFixed(2)), calls: stats.calls, triangles: stats.triangles, geometries: stats.geometries, textures: stats.textures };
  console.log(Array.isArray(view) ? view[0] : view, JSON.stringify(Object.values(report.views).at(-1)));
}
report.meta = await page.evaluate(() => window.__city3d.meta?.counts);
console.log('Lỗi console:', JSON.stringify(errors));
writeFileSync(join(out, '..', 'm8-report.json'), JSON.stringify(report, null, 2));
await browser.close();
