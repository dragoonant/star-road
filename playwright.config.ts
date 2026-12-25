import { defineConfig } from '@playwright/test';

const port = Number(process.env['PW_PORT'] ?? 5292);
export default defineConfig({
  testDir: 'tests/e2e', fullyParallel: true, workers: 4, reporter: 'line', timeout: 30000,
  use: { baseURL: `http://localhost:${port}`, trace: 'off' },
  webServer: { command: `npx vite --port ${port} --strictPort`, port, reuseExistingServer: true },
});
