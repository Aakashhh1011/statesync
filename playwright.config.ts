import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:5175',
    headless: true,
    channel: 'chrome',
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command: 'PORT=4005 CLIENT_ORIGIN=http://localhost:5175 npm run dev --workspace=server',
      url: 'http://localhost:4005/api/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command:
        'VITE_PORT=5175 VITE_API_TARGET=http://localhost:4005 npm run dev --workspace=client',
      url: 'http://localhost:5175',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
