import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';

test('M6 phát hành tĩnh: vercel.json trỏ đúng dist, bản build mở được và không request ra ngoài origin', async ({ page }) => {
  const cfg = JSON.parse(readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8')) as {
    buildCommand: string; outputDirectory: string; rewrites: Array<{ source: string; destination: string }>;
  };
  expect(cfg.buildCommand).toContain('@smtf/web build');
  expect(cfg.outputDirectory).toBe('apps/web/dist');
  expect(cfg.rewrites).toContainEqual({ source: '/(.*)', destination: '/index.html' });

  const errors: string[] = [];
  const requests: string[] = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requests.push(req.url()));

  // Mở thẳng một route con để kiểm SPA fallback như Vercel rewrite.
  await page.goto('/trung-tam?debug=1');
  await expect(page.locator('[data-map-ready="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sim-scenario')).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByTestId('topbar-controls')).toBeVisible();
  await expect(page.getByTestId('timeline')).toBeVisible();

  // Có ít nhất một tệp JS/CSS tĩnh được tải từ cùng origin.
  expect(requests.some((u) => u.startsWith(`${ORIGIN}/assets/`) && u.endsWith('.js'))).toBe(true);
  for (const url of requests) {
    expect(url.startsWith(ORIGIN) || url.startsWith('data:') || url.startsWith('blob:'), `request ra ngoài origin: ${url}`).toBe(true);
  }
  expect(errors).toEqual([]);
});
