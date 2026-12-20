import { defineConfig, devices } from '@playwright/test';

const chromiumUse = { ...devices['Desktop Chrome'], launchOptions: { args: ['--enable-unsafe-swiftshader'] } };

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    command: 'pnpm preview',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /sim-perf\.spec\.ts$/,
      use: chromiumUse,
    },
    {
      // Thử tải chạy riêng một worker, sau các bài khác (B6): tránh tranh CPU/GPU phần mềm.
      name: 'sim-perf',
      testMatch: /sim-perf\.spec\.ts$/,
      workers: 1,
      dependencies: ['chromium'],
      use: chromiumUse,
    },
  ],
});
