import { defineConfig, devices } from '@playwright/test';

const chromiumUse = { ...devices['Desktop Chrome'], launchOptions: { args: ['--enable-unsafe-swiftshader'] } };
// Bài nặng CPU/GPU phần mềm (sim-perf, FPS 3D M7, cảnh thành phố 3D M8) chạy riêng một worker, sau các bài khác:
// M8 dựng 1,6 triệu tam giác bằng SwiftShader, chạy song song làm e2e So sánh (hai Worker 10×) lệch nhịp.
const heavyPerf = /(sim-perf|dieu-phoi|m7-3d|m8-city3d)\.spec\.ts$/;

// dieu-phoi tua nhanh 1.800 s mô phỏng nên cũng chiếm trọn một nhân.

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Giới hạn 4 tiến trình: e2e So sánh (hai Worker 10×) lệch nhịp khi 6 trình duyệt tranh CPU;
  // vẫn chạy đủ mọi test, không nới lỏng assert nào.
  workers: 4,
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
      testIgnore: heavyPerf,
      use: chromiumUse,
    },
    {
      // Thử tải chạy riêng một worker, sau các bài khác (B6): tránh tranh CPU/GPU phần mềm.
      name: 'sim-perf',
      testMatch: heavyPerf,
      workers: 1,
      dependencies: ['chromium'],
      use: chromiumUse,
    },
  ],
});
