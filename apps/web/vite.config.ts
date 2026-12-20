import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Cho phép đọc data/ ở gốc repo (M1 import network.json).
  server: { fs: { allow: ['../..'] } },
  // sim.worker import nhiều module: đóng gói dạng ES module.
  worker: { format: 'es' },
});
